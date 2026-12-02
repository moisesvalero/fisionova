import { demoContext } from "./demo-context";
import { buildAppointmentEmail } from "./email";
import type { Appointment, EmailEventType, EmailLogItem } from "./types";

type DemoEmailAppointment = Pick<
  Appointment,
  | "id"
  | "patientName"
  | "patientEmail"
  | "date"
  | "time"
  | "therapistId"
  | "treatmentId"
  | "status"
>;

export type DemoEmailEvent = {
  id: string;
  type: EmailEventType;
  appointment: DemoEmailAppointment;
  createdAt: string;
};

export function recordDemoEmail(
  type: EmailEventType,
  appointment: Appointment,
) {
  const session = demoContext.getStore();
  if (!session) throw new Error("Missing demo session");

  const {
    id,
    patientName,
    patientEmail,
    date,
    time,
    therapistId,
    treatmentId,
    status,
  } = appointment;
  const eventId = [type, id, date, time, therapistId, treatmentId, status].join(
    ":",
  );
  const existing = session.emailEvents.find((event) => event.id === eventId);
  if (existing) return existing;

  const event: DemoEmailEvent = {
    id: eventId,
    type,
    appointment: {
      id,
      patientName,
      patientEmail,
      date,
      time,
      therapistId,
      treatmentId,
      status,
    },
    createdAt: new Date().toISOString(),
  };
  session.emailEvents = [event, ...session.emailEvents].slice(0, 8);
  return event;
}

export function demoEmailPreview(event: DemoEmailEvent) {
  const email = buildAppointmentEmail(event.type, event.appointment, {
    preview: true,
  });
  return {
    id: event.id,
    type: event.type,
    appointmentId: event.appointment.id,
    status: "simulated",
    recipient: event.appointment.patientEmail,
    subject: email.subject,
    body: email.body,
    html: email.html,
    createdAt: event.createdAt,
  } satisfies EmailLogItem & { appointmentId: string; html: string };
}

export function listDemoEmailPreviews() {
  return (demoContext.getStore()?.emailEvents ?? []).map(demoEmailPreview);
}
