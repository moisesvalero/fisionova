import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { seedAppointments } from "./demo-data";
import { buildAppointmentEmail } from "./email";
import { getFallbackReceptionAction } from "./fallback";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T07:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("fallback receptionist", () => {
  it("offers alternatives when a patient requests a date outside of opening days", () => {
    const action = getFallbackReceptionAction(
      "Quiero cita de fisioterapia deportiva el sábado",
      [],
    );
    expect(action.type).toBe("propose_slots");
    if (action.type !== "propose_slots") return;
    expect(action.message).toContain("No quedan huecos para el sábado");
    expect(action.slots.length).toBeGreaterThan(0);
    expect(action.slots.every((slot) => slot.date !== "2026-06-06")).toBe(true);
  });

  it("answers treatment prices", () => {
    const action = getFallbackReceptionAction(
      "cuanto cuesta la fisioterapia deportiva?",
      seedAppointments,
    );

    expect(action.type).toBe("reply");
    expect(action.message).toContain("50");
  });

  it("asks for the pain or treatment goal before proposing slots", () => {
    const action = getFallbackReceptionAction(
      "quiero cita el viernes por la tarde",
      seedAppointments,
    );

    expect(action.type).toBe("reply");
    expect(action.message).toContain("molesta");
  });

  it("proposes slots when the appointment request includes pain context", () => {
    const action = getFallbackReceptionAction(
      "quiero cita porque me duele la rodilla despues de correr",
      seedAppointments,
    );

    expect(action.type).toBe("propose_slots");
    if (action.type === "propose_slots") {
      expect(action.slots.length).toBeGreaterThan(0);
      expect(action.slots.every((slot) => slot.treatmentId === "sports")).toBe(
        true,
      );
    }
  });

  it("respects the weekday requested in the appointment request", () => {
    const action = getFallbackReceptionAction(
      "quiero cita el proximo jueves porque me duele la rodilla",
      seedAppointments,
    );

    expect(action.type).toBe("propose_slots");
    if (action.type === "propose_slots") {
      expect(action.requestedDate).toBe("2026-06-04");
      expect(action.slots.length).toBeGreaterThan(0);
      expect(action.slots.every((slot) => slot.date === "2026-06-04")).toBe(
        true,
      );
    }
  });

  it("uses a short follow-up answer as appointment context", () => {
    const action = getFallbackReceptionAction("rodilla", seedAppointments, {
      pendingAppointmentTriage: true,
    });

    expect(action.type).toBe("propose_slots");
    if (action.type === "propose_slots") {
      expect(action.slots.every((slot) => slot.treatmentId === "sports")).toBe(
        true,
      );
    }
  });

  it("asks for verification before cancelling an appointment from chat", () => {
    const action = getFallbackReceptionAction(
      "quiero anular mi cita",
      seedAppointments,
    );

    expect(action).toMatchObject({
      type: "request_manage_booking",
      operation: "cancel",
    });
    expect(action.message).toContain("email");
    expect(action.message).toContain("tel");
  });

  it("asks for verification before changing an appointment from chat", () => {
    const action = getFallbackReceptionAction(
      "quiero cambiar mi cita al jueves",
      seedAppointments,
    );

    expect(action).toMatchObject({
      type: "request_manage_booking",
      operation: "modify",
      requestedDate: "2026-06-04",
    });
  });

  it("keeps the requested weekday after asking one treatment question", () => {
    const action = getFallbackReceptionAction("rodilla", seedAppointments, {
      pendingAppointmentTriage: true,
      requestedDate: "2026-06-04",
    });

    expect(action.type).toBe("propose_slots");
    if (action.type === "propose_slots") {
      expect(action.requestedDate).toBe("2026-06-04");
      expect(action.slots.every((slot) => slot.date === "2026-06-04")).toBe(
        true,
      );
    }
  });

  it("reuses the active proposed treatment when the patient asks for another day", () => {
    const action = getFallbackReceptionAction(
      "mejor el viernes",
      seedAppointments,
      {
        hasPendingSlotProposal: true,
        pendingTreatmentId: "sports",
        requestedDate: "2026-06-04",
      },
    );

    expect(action.type).toBe("propose_slots");
    if (action.type === "propose_slots") {
      expect(action.requestedDate).toBe("2026-06-05");
      expect(action.slots.every((slot) => slot.treatmentId === "sports")).toBe(
        true,
      );
    }
  });

  it("answers thanks as a closing message after a booking", () => {
    const action = getFallbackReceptionAction("gracias", seedAppointments, {
      completedBooking: true,
    });

    expect(action.type).toBe("reply");
    expect(action.message).toContain("A ti");
    expect(action.message).toContain("confirmaci");
  });

  it("discloses the portfolio demo and redirects urgent medical questions", () => {
    const action = getFallbackReceptionAction(
      "tengo dolor fuerte en el pecho y me cuesta respirar, que hago?",
      seedAppointments,
    );

    expect(action.type).toBe("reply");
    expect(action.message).toContain("demo ficticia");
    expect(action.message).toContain("urgencias");
  });

  it("builds a confirmation email", () => {
    const email = buildAppointmentEmail("confirmation", seedAppointments[0]!);

    expect(email.subject).toContain("confirmada");
    expect(email.body).toContain("moisesvalero.es");
    expect(email.html).not.toContain("Ver portfolio");
    expect(email.html).not.toContain("contratarme");
    expect(email.html).toContain("https://moisesvalero.es/");
    expect(email.body).toContain("Laura Gómez");
  });

  it("builds a modification email with a phone fallback", () => {
    const email = buildAppointmentEmail("modification", seedAppointments[0]!);

    expect(email.subject).toContain("modificada");
    expect(email.body).toContain("Si este cambio no te encaja");
    expect(email.body).toContain("llamanos");
    expect(email.html).toContain("Si este cambio no te encaja");
    expect(email.html).toContain("tel:");
  });
});
