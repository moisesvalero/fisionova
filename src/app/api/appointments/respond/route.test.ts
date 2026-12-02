import { ok } from "node:assert/strict";

import { beforeEach, describe, expect, it } from "vitest";

import {
  getDemoAppointments,
  resetDemoAppointmentStore,
  updateDemoAppointmentStatus,
} from "@/lib/receptionist/appointment-store";
import { createAppointmentActionToken } from "@/lib/receptionist/action-token";
import { buildAppointmentEmail } from "@/lib/receptionist/email";

import { GET, POST } from "./route";

const url = "http://localhost/api/appointments/respond";

function get(token: string | null) {
  ok(token);
  return GET(new Request(`${url}?token=${encodeURIComponent(token)}`));
}

function post(token: string | null) {
  ok(token);
  return POST(
    new Request(url, {
      method: "POST",
      body: new URLSearchParams({ token }),
    }),
  );
}

function appointment() {
  return getDemoAppointments().find((item) => item.id === "apt-demo-1")!;
}

describe("/api/appointments/respond", () => {
  beforeEach(() => {
    resetDemoAppointmentStore();
    updateDemoAppointmentStatus("apt-demo-1", "confirmed");
  });

  it("only updates the appointment after the patient submits the form", async () => {
    const token = createAppointmentActionToken(appointment(), "confirm");
    for (let visit = 0; visit < 2; visit += 1) {
      const response = await get(token);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain("Confirmar cita");
      expect(appointment().status).toBe("confirmed");
    }

    expect((await post(token)).status).toBe(200);
    expect(appointment().status).toBe("patient_confirmed");
    expect(await (await post(token)).text()).toContain("ya estaba confirmada");
  });

  it("lets a patient confirm a cancellation without mutating on GET", async () => {
    const token = createAppointmentActionToken(appointment(), "cancel");
    expect((await get(token)).status).toBe(200);
    expect(appointment().status).toBe("confirmed");
    expect((await post(token)).status).toBe(200);
    expect(appointment().status).toBe("cancelled");
    expect(await (await post(token)).text()).toContain("ya estaba cancelada");
  });

  it("returns an explicit missing appointment result", async () => {
    const token = createAppointmentActionToken(
      { ...appointment(), id: "apt-missing-from-memory" },
      "cancel",
    );

    const response = await get(token);
    expect(response.status).toBe(404);
    expect(await response.text()).toContain("Cita no encontrada");
  });

  it("does not apply an action issued for an earlier slot", async () => {
    const token = createAppointmentActionToken(
      { ...appointment(), time: "07:59" },
      "cancel",
    );

    expect((await get(token)).status).toBe(409);
    expect((await post(token)).status).toBe(409);
    expect(appointment().status).toBe("confirmed");
  });

  it("keeps appointment action links out of the demo preview", () => {
    const email = buildAppointmentEmail("confirmation", appointment(), {
      preview: true,
    });
    expect(email.subject).toContain("confirmada");
    expect(email.body).not.toContain("/api/appointments/respond");
    expect(email.html).not.toContain("/api/appointments/respond");
  });

  it("rejects expired links", async () => {
    const token = createAppointmentActionToken(appointment(), "cancel", -1000);
    expect((await get(token)).status).toBe(400);
    expect((await post(token)).status).toBe(400);
  });
});
