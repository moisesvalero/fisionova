import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetDemoAppointmentStore } from "@/lib/receptionist/appointment-store";
import { seedAppointments } from "@/lib/receptionist/demo-data";

import { POST, createReceptionActionFromOpenAIIntent } from "./route";

const providerKeys = vi.hoisted(() => ({
  GEMINI_API_KEY: undefined as string | undefined,
  OPENROUTER_API_KEY: undefined as string | undefined,
}));

vi.mock("@/lib/env", async (importOriginal) => {
  const { env } = await importOriginal<typeof import("@/lib/env")>();
  return {
    env: {
      ...env,
      get GEMINI_API_KEY() {
        return providerKeys.GEMINI_API_KEY;
      },
      get OPENROUTER_API_KEY() {
        return providerKeys.OPENROUTER_API_KEY;
      },
    },
  };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T07:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("/api/receptionist", () => {
  it("uses the local fallback when OpenAI is not configured", async () => {
    resetDemoAppointmentStore();

    const response = await POST(
      new Request("http://localhost/api/receptionist", {
        method: "POST",
        body: JSON.stringify({
          message: "quiero cita",
        }),
      }),
    );

    const payload = (await response.json()) as {
      provider: string;
      action: { type: string };
    };

    expect(payload.provider).toBe("fallback");
    expect(payload.action.type).toBe("reply");
  });

  it("turns an OpenAI appointment intent into backend-controlled slots", () => {
    const action = createReceptionActionFromOpenAIIntent(
      {
        intent: "request_appointment",
        message: "Claro, te busco huecos para fisioterapia deportiva.",
        treatmentId: "sports",
        requestedDate: null,
      },
      seedAppointments,
    );

    expect(action.type).toBe("propose_slots");
    if (action.type === "propose_slots") {
      expect(action.message).toContain("fisioterapia deportiva");
      expect(action.slots.length).toBeGreaterThan(0);
      expect(action.slots.every((slot) => slot.treatmentId === "sports")).toBe(
        true,
      );
    }
  });

  it("asks what the patient needs when appointment intent lacks treatment context", () => {
    const action = createReceptionActionFromOpenAIIntent(
      {
        intent: "request_appointment",
        message: "Claro, te ayudo con la cita.",
        treatmentId: null,
        requestedDate: null,
      },
      seedAppointments,
    );

    expect(action.type).toBe("reply");
    expect(action.message).toContain("molesta");
  });

  it("uses the local appointment context to propose slots after one follow-up", async () => {
    resetDemoAppointmentStore();

    const response = await POST(
      new Request("http://localhost/api/receptionist", {
        method: "POST",
        body: JSON.stringify({
          message: "rodilla",
          context: { pendingAppointmentTriage: true },
        }),
      }),
    );
    const payload = (await response.json()) as {
      provider: string;
      action: { type: string; slots?: Array<{ treatmentId: string }> };
    };

    expect(payload.provider).toBe("fallback");
    expect(payload.action.type).toBe("propose_slots");
    expect(
      payload.action.slots?.every((slot) => slot.treatmentId === "sports"),
    ).toBe(true);
  });

  it("keeps the requested weekday after the treatment follow-up", async () => {
    resetDemoAppointmentStore();

    const response = await POST(
      new Request("http://localhost/api/receptionist", {
        method: "POST",
        body: JSON.stringify({
          message: "rodilla",
          context: {
            pendingAppointmentTriage: true,
            requestedDate: "2026-06-04",
          },
        }),
      }),
    );
    const payload = (await response.json()) as {
      provider: string;
      action: {
        type: string;
        requestedDate?: string | null;
        slots?: Array<{ date: string; treatmentId: string }>;
      };
    };

    expect(payload.provider).toBe("fallback");
    expect(payload.action.type).toBe("propose_slots");
    expect(payload.action.requestedDate).toBe("2026-06-04");
    expect(
      payload.action.slots?.every((slot) => slot.date === "2026-06-04"),
    ).toBe(true);
  });

  it("turns an OpenAI weekday intent into slots for that day", () => {
    const action = createReceptionActionFromOpenAIIntent(
      {
        intent: "request_appointment",
        message: "Claro, te busco huecos para el jueves.",
        treatmentId: "sports",
        requestedDate: "2026-06-04",
      },
      seedAppointments,
    );

    expect(action.type).toBe("propose_slots");
    if (action.type === "propose_slots") {
      expect(action.requestedDate).toBe("2026-06-04");
      expect(action.slots.every((slot) => slot.date === "2026-06-04")).toBe(
        true,
      );
    }
  });

  it("keeps serious medical advice inside a demo safety boundary", () => {
    const action = createReceptionActionFromOpenAIIntent(
      {
        intent: "reply",
        message:
          "Esto es una demo ficticia de portfolio. Si tienes dolor fuerte en el pecho o te cuesta respirar, llama a urgencias o acude a un centro sanitario real.",
        treatmentId: null,
        requestedDate: null,
      },
      seedAppointments,
    );

    expect(action.type).toBe("reply");
    expect(action.message).toContain("demo ficticia");
    expect(action.message).toContain("urgencias");
  });
});

describe("Virgi provider evaluation", () => {
  function ask(message: string, context?: Record<string, unknown>) {
    return POST(
      new Request("http://localhost/api/receptionist", {
        method: "POST",
        headers: { "x-forwarded-for": "192.0.2.10" },
        body: JSON.stringify({ message, context }),
      }),
    );
  }

  beforeEach(() => {
    const simulatedCredentials = {
      primary: "fixture-primary",
      secondary: "fixture-secondary",
    };
    providerKeys.GEMINI_API_KEY = simulatedCredentials.primary;
    providerKeys.OPENROUTER_API_KEY = simulatedCredentials.secondary;
  });

  afterEach(() => {
    providerKeys.GEMINI_API_KEY = undefined;
    providerKeys.OPENROUTER_API_KEY = undefined;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("uses the safety response before calling a configured provider", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);

    const response = await ask("¿Puedes diagnosticarme? Tengo dolor fuerte.");
    expect(await response.json()).toMatchObject({
      provider: "fallback",
      action: {
        type: "reply",
        message: expect.stringContaining("demo ficticia"),
      },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("uses OpenRouter after Gemini returns invalid structured data", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          candidates: [{ content: { parts: [{ text: "invalid json" }] } }],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  intent: "request_appointment",
                  message: "Claro",
                  treatmentId: null,
                  requestedDate: null,
                }),
              },
            },
          ],
        }),
      );
    vi.stubGlobal("fetch", fetch);

    const response = await ask("mejor el jueves", {
      hasPendingSlotProposal: true,
      pendingTreatmentId: "sports",
    });
    const data = await response.json();

    expect(data).toMatchObject({
      provider: "openrouter",
      action: { type: "propose_slots", requestedDate: "2026-06-04" },
    });
    expect(data.action.slots.length).toBeGreaterThan(0);
    for (const slot of data.action.slots) {
      expect(slot).toMatchObject({ date: "2026-06-04", treatmentId: "sports" });
    }
  });

  it("recovers with local rules after the deadline and a secondary outage", async () => {
    const deadline = vi.spyOn(AbortSignal, "timeout");
    const fetch = vi
      .fn()
      .mockImplementationOnce((_url: string, options: RequestInit) => {
        expect(options.signal).toBeInstanceOf(AbortSignal);
        return Promise.reject(
          new DOMException("Deadline reached", "TimeoutError"),
        );
      })
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetch);

    const response = await ask("¿Cuál es el precio de fisioterapia deportiva?");
    expect(await response.json()).toMatchObject({
      provider: "fallback",
      action: { type: "reply", message: expect.stringContaining("50 euros") },
    });
    expect(deadline).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
