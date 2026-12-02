import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as sendEmail } from "../email/route";
import { GET, PATCH, POST } from "./route";

const url = "https://fisionova.example/api/appointments";
const slot = {
  date: "2026-06-01",
  time: "10:00",
  therapistId: "marta",
  treatmentId: "general",
};

function headers(cookie?: string) {
  return {
    "Content-Type": "application/json",
    "x-demo-reception": "1",
    ...(cookie && { cookie }),
  };
}

async function startSession() {
  const response = await GET(new Request(url, { headers: headers() }));
  expect(response.status).toBe(200);
  const cookie = response.headers.get("set-cookie");
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/Secure/i);
  return cookie!.split(";")[0]!;
}

function book(cookie: string) {
  return POST(
    new Request(url, {
      method: "POST",
      headers: headers(cookie),
      body: JSON.stringify({
        slot,
        source: "direct",
        patientName: "Visitor",
        patientEmail: "visitor@example.org",
      }),
    }),
  );
}

function patch(cookie: string, action: object) {
  return PATCH(
    new Request(url, {
      method: "PATCH",
      headers: headers(cookie),
      body: JSON.stringify(action),
    }),
  );
}

describe("isolated demonstration agenda", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T07:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("isolates visits, accepts one reservation per session, and simulates delivery", async () => {
    const [sessionA, sessionB] = await Promise.all([
      startSession(),
      startSession(),
    ]);
    const [a, b] = await Promise.all([book(sessionA), book(sessionB)]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    const { appointment } = await a.json();
    expect((await book(sessionA)).status).toBe(409);

    await patch(sessionB, { action: "reset" });
    const read = await GET(new Request(url, { headers: headers(sessionA) }));
    expect((await read.json()).appointments).toContainEqual(
      expect.objectContaining({
        id: appointment.id,
        patientEmail: "alba@example.test",
        source: "direct",
      }),
    );
    const confirm = await patch(sessionA, {
      action: "confirm",
      appointmentId: appointment.id,
    });
    const confirmed = (await confirm.json()).appointment;
    expect(confirmed.status).toBe("confirmed");

    const email = await sendEmail(
      new Request(url.replace("appointments", "email"), {
        headers: headers(sessionA),
        method: "POST",
        body: JSON.stringify({ type: "confirmation", appointment: confirmed }),
      }),
    );
    expect(await email.json()).toMatchObject({
      status: "simulated",
      recipient: "alba@example.test",
    });
  });

  it("rotates an expired session", async () => {
    const session = await startSession();
    vi.setSystemTime(new Date("2026-06-03T07:00:00Z"));
    const response = await GET(new Request(url, { headers: headers(session) }));
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).not.toContain(session);
  });
});
