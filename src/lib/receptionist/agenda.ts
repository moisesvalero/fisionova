import { seedAppointments, therapists } from "./demo-data";
import {
  formatRequestedDate,
  getBookingDates,
  getBookableTimes,
} from "./calendar";
import type { Appointment, AppointmentSlot } from "./types";

type BookingInput = Omit<Appointment, "id" | "status">;

const blockingStatuses: Appointment["status"][] = [
  "pending",
  "awaiting_response",
  "confirmed",
  "patient_confirmed",
  "reschedule_proposed",
  "blocked",
];

export function isBlockingAppointment(appointment: Appointment) {
  return blockingStatuses.includes(appointment.status);
}

export function resetAgenda(now = new Date()): Appointment[] {
  const dates = getBookingDates(now);
  return seedAppointments.map((appointment, index) => ({
    ...appointment,
    date: dates[Number(appointment.date.slice(-2)) - 1]!,
    source:
      appointment.source ??
      (appointment.status === "blocked"
        ? "system"
        : index % 3 === 0
          ? "manual"
          : "ai"),
  }));
}

export function isSlotAvailable(
  appointments: Appointment[],
  slot: Pick<AppointmentSlot, "date" | "time" | "therapistId">,
) {
  return !appointments.some(
    (appointment) =>
      isBlockingAppointment(appointment) &&
      appointment.date === slot.date &&
      appointment.time === slot.time &&
      appointment.therapistId === slot.therapistId,
  );
}

export function findAvailableSlots(
  appointments: Appointment[],
  filters: { date?: string; treatmentId?: string; now?: Date } = {},
): AppointmentSlot[] {
  const now = filters.now ?? new Date();
  const treatmentId = filters.treatmentId ?? "general";
  return getBookingDates(now)
    .filter((date) => !filters.date || date === filters.date)
    .flatMap((date) =>
      getBookableTimes(date, treatmentId, now).flatMap((time) =>
        therapists.map((therapist) => ({
          id: `${date}-${time}-${therapist.id}`,
          date,
          time,
          therapistId: therapist.id,
          treatmentId,
        })),
      ),
    )
    .filter((slot) => isSlotAvailable(appointments, slot))
    .slice(0, 6);
}

export function proposeAppointmentSlots(
  appointments: Appointment[],
  treatmentId: string,
  requestedDate: string | null,
  now = new Date(),
) {
  const slots = findAvailableSlots(appointments, {
    treatmentId,
    date: requestedDate ?? undefined,
    now,
  });
  if (slots.length > 0) return { slots, alternativeMessage: null };

  const alternativeSlots = requestedDate
    ? findAvailableSlots(appointments, { treatmentId, now })
    : [];
  const requestedLabel = formatRequestedDate(requestedDate);
  const unavailable = requestedLabel
    ? `No quedan huecos para el ${requestedLabel}.`
    : "No quedan huecos en la agenda de estos días.";
  return {
    slots: alternativeSlots,
    alternativeMessage: alternativeSlots.length
      ? `${unavailable} Estas son las próximas opciones disponibles.`
      : unavailable,
  };
}

export function bookAppointment(
  appointments: Appointment[],
  input: BookingInput,
): Appointment {
  if (!isSlotAvailable(appointments, input)) {
    throw new Error("Slot is not available");
  }

  return {
    id: `apt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ...input,
    status: "confirmed",
  };
}

export function requestAppointment(
  appointments: Appointment[],
  input: BookingInput,
): Appointment {
  if (!isSlotAvailable(appointments, input)) {
    throw new Error("Slot is not available");
  }

  return {
    id: `apt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ...input,
    status: "pending",
  };
}

export function confirmAppointment(
  appointments: Appointment[],
  appointmentId: string,
): Appointment[] {
  const current = appointments.find(
    (appointment) => appointment.id === appointmentId,
  );

  if (!current) {
    throw new Error("Appointment not found");
  }

  if (current.status === "cancelled") {
    throw new Error("Cancelled appointments cannot be confirmed");
  }

  const others = appointments.filter(
    (appointment) => appointment.id !== appointmentId,
  );

  if (!isSlotAvailable(others, current)) {
    throw new Error("Slot is not available");
  }

  return appointments.map((appointment) =>
    appointment.id === appointmentId
      ? { ...appointment, status: "confirmed" }
      : appointment,
  );
}

export function cancelAppointment(
  appointments: Appointment[],
  appointmentId: string,
): Appointment[] {
  return appointments.map((appointment) =>
    appointment.id === appointmentId
      ? { ...appointment, status: "cancelled" }
      : appointment,
  );
}

export function updateAppointment(
  appointments: Appointment[],
  appointmentId: string,
  changes: Partial<
    Pick<
      Appointment,
      "date" | "time" | "therapistId" | "treatmentId" | "notes" | "wantsEarlier"
    >
  >,
): Appointment[] {
  const current = appointments.find(
    (appointment) => appointment.id === appointmentId,
  );

  if (!current) {
    throw new Error("Appointment not found");
  }

  const next = { ...current, ...changes, status: "confirmed" as const };
  const others = appointments.filter(
    (appointment) => appointment.id !== appointmentId,
  );

  if (!isSlotAvailable(others, next)) {
    throw new Error("Slot is not available");
  }

  return appointments.map((appointment) =>
    appointment.id === appointmentId ? next : appointment,
  );
}

export function updateAppointmentStatus(
  appointments: Appointment[],
  appointmentId: string,
  status: Appointment["status"],
): Appointment[] {
  const current = appointments.find(
    (appointment) => appointment.id === appointmentId,
  );

  if (!current) {
    throw new Error("Appointment not found");
  }

  if (status === "blocked") {
    throw new Error("Use a block action to create blocked slots");
  }

  return appointments.map((appointment) =>
    appointment.id === appointmentId ? { ...appointment, status } : appointment,
  );
}
