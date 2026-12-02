import { NextResponse } from "next/server";
import { z } from "zod";

import { env } from "@/lib/env";
import { checkRateLimit, getClientKey } from "@/lib/rate-limit";
import {
  clearDemoEmailQueue,
  isDemoSession,
} from "@/lib/receptionist/demo-context";
import { recordDemoEmail } from "@/lib/receptionist/demo-email-queue";
import {
  withDemoSession,
  withPublicAgenda,
} from "@/lib/receptionist/demo-session";
import {
  hasPersistentAgenda,
  isDoctorAuthorized,
  requestsDemoReception,
} from "@/lib/receptionist/doctor-access";
import {
  isBookableSlot,
  isFutureAppointment,
} from "@/lib/receptionist/calendar";
import { findAvailableSlots } from "@/lib/receptionist/agenda";
import {
  cancelAppointmentRequest,
  confirmAppointmentRequest,
  createBlockedSlotRequest,
  createConfirmedAppointmentRequest,
  createAppointmentRequest,
  listAppointments,
  moveAppointmentRequest,
  resetAppointments,
  updateAppointmentStatusRequest,
} from "@/lib/receptionist/appointment-repository";
import { buildAppointmentEmail } from "@/lib/receptionist/email";
import type { Appointment, EmailEventType } from "@/lib/receptionist/types";

const slotSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  therapistId: z.string().min(1).max(80),
  treatmentId: z.string().min(1).max(80),
});

const bookingSchema = z.object({
  slot: slotSchema,
  patientName: z.string().min(1).max(120).default("Visitante Portfolio"),
  patientEmail: z.email().default("visitante@example.com"),
  patientPhone: z.string().min(1).max(40).default("600 000 000"),
  notes: z.string().max(500).default("Cita creada desde recepcion online."),
  wantsEarlier: z.boolean().default(false),
  source: z.enum(["ai", "direct"]).default("ai"),
});

const manualAppointmentSchema = z.object({
  patientName: z.string().min(1).max(120),
  patientEmail: z.email(),
  patientPhone: z.string().min(1).max(40),
  treatmentId: z.string().min(1).max(80),
  therapistId: z.string().min(1).max(80),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  notes: z.string().max(500).default("Cita creada manualmente desde el panel."),
  wantsEarlier: z.boolean().default(false),
});

const appointmentStatusSchema = z.enum([
  "pending",
  "awaiting_response",
  "confirmed",
  "patient_confirmed",
  "reschedule_proposed",
  "cancelled",
  "no_show",
  "blocked",
]);

const blockSlotSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  therapistId: z.string().min(1).max(80),
  notes: z.string().min(1).max(120).default("Bloqueo manual"),
});

const privateActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("confirm"),
    appointmentId: z.string().min(1),
  }),
  z.object({
    action: z.literal("cancel"),
    appointmentId: z.string().min(1),
  }),
  z.object({
    action: z.literal("move"),
    appointmentId: z.string().min(1),
    slot: slotSchema.omit({ treatmentId: true }).extend({
      treatmentId: z.string().min(1).optional(),
      notes: z.string().max(500).optional(),
      wantsEarlier: z.boolean().optional(),
    }),
  }),
  z.object({
    action: z.literal("create_manual"),
    appointment: manualAppointmentSchema,
  }),
  z.object({
    action: z.literal("create_block"),
    slot: blockSlotSchema,
  }),
  z.object({
    action: z.literal("set_status"),
    appointmentId: z.string().min(1),
    status: appointmentStatusSchema.exclude(["blocked"]),
  }),
  z.object({
    action: z.literal("reset"),
  }),
]);

const patientContactSchema = z.object({
  patientEmail: z.email().max(254),
  patientPhone: z.string().min(1).max(40),
});

const patientActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("patient_slots"),
      appointmentId: z.string().min(1),
      requestedDate: z.iso.date().nullable().optional(),
    })
    .extend(patientContactSchema.shape),
  z
    .object({
      action: z.literal("patient_lookup"),
    })
    .extend(patientContactSchema.shape),
  z
    .object({
      action: z.literal("patient_cancel"),
      appointmentId: z.string().min(1),
    })
    .extend(patientContactSchema.shape),
  z
    .object({
      action: z.literal("patient_move"),
      appointmentId: z.string().min(1),
      slot: slotSchema,
    })
    .extend(patientContactSchema.shape),
]);

const patchActionSchema = z.discriminatedUnion("action", [
  ...privateActionSchema.options,
  ...patientActionSchema.options,
]);

function unauthorized() {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

function sortAppointments(appointments: Appointment[]) {
  return [...appointments].sort((a, b) =>
    `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`),
  );
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function normalizePhone(phone: string) {
  return phone.replace(/\D/g, "");
}

function findVerifiedAppointments(
  appointments: Appointment[],
  contact: z.infer<typeof patientContactSchema>,
  appointmentId?: string,
) {
  const patientEmail = normalizeEmail(contact.patientEmail);
  const patientPhone = normalizePhone(contact.patientPhone);

  return sortAppointments(appointments).filter(
    (appointment) =>
      !["cancelled", "no_show", "blocked"].includes(appointment.status) &&
      isFutureAppointment(appointment) &&
      (!appointmentId || appointment.id === appointmentId) &&
      normalizeEmail(appointment.patientEmail) === patientEmail &&
      normalizePhone(appointment.patientPhone) === patientPhone,
  );
}

async function sendAppointmentEmail(
  type: EmailEventType,
  appointment: Appointment,
) {
  if (isDemoSession()) {
    recordDemoEmail(type, appointment);
    return "simulated" as const;
  }
  const email = buildAppointmentEmail(type, appointment);
  const recipient = env.RESEND_TEST_RECIPIENT ?? appointment.patientEmail;
  const emailBody = env.RESEND_TEST_RECIPIENT
    ? `${email.body}\n\n[Demo] Destinatario original: ${appointment.patientEmail}`
    : email.body;
  const emailHtml = env.RESEND_TEST_RECIPIENT
    ? email.html.replace(
        "</body>",
        `<p style="font-family:Verdana,sans-serif;color:#69756f;font-size:12px;text-align:center;">Destinatario original: ${appointment.patientEmail}</p></body>`,
      )
    : email.html;

  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) {
    return "simulated" as const;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `patient-${type}-${appointment.id}-${appointment.date}-${appointment.time}-${appointment.status}`,
      "User-Agent": "FisioNova-Appointment-Emails/1.0",
    },
    body: JSON.stringify({
      from: `FisioNova <${env.RESEND_FROM_EMAIL}>`,
      to: recipient,
      reply_to: env.RESEND_REPLY_TO_EMAIL ?? env.RESEND_FROM_EMAIL,
      subject: email.subject,
      text: emailBody,
      html: emailHtml,
      headers: {
        "X-Entity-Ref-ID": `patient-${type}-${appointment.id}-${appointment.date}-${appointment.time}`,
        "X-Auto-Response-Suppress": "All",
      },
      tags: [
        { name: "category", value: "appointment" },
        { name: "event", value: type },
      ],
    }),
  });

  if (!response.ok) {
    return "failed" as const;
  }

  return "sent" as const;
}

function publicAppointment(appointment: Appointment) {
  const { id, status, date, time, therapistId, treatmentId } = appointment;
  return { id, status, date, time, therapistId, treatmentId };
}

function demoPatient() {
  return {
    patientName: "Alba Demo",
    patientEmail: "alba@example.test",
    patientPhone: "600000001",
  };
}

function unavailable() {
  return NextResponse.json(
    { error: "No se puede usar la agenda en este momento." },
    { status: 503 },
  );
}

export async function GET(request: Request) {
  const list = async () =>
    NextResponse.json({
      appointments: sortAppointments(await listAppointments()),
    });
  if (requestsDemoReception(request)) return withDemoSession(request, list);
  if (!isDoctorAuthorized(request)) return unauthorized();
  return list();
}

export async function POST(request: Request) {
  return withPublicAgenda(request, () => requestBooking(request));
}

async function requestBooking(request: Request) {
  try {
    const rateLimit = checkRateLimit(getClientKey(request, "appointments"), {
      limit: 12,
      windowMs: 60_000,
    });

    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many requests" },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfter) },
        },
      );
    }

    const body = bookingSchema.parse(await request.json());
    const demo = isDemoSession();
    const patient = demo
      ? demoPatient()
      : {
          patientName: body.patientName,
          patientEmail: body.patientEmail,
          patientPhone: body.patientPhone,
        };
    if (!isBookableSlot(body.slot)) return bookingConflict(body.slot);
    let appointment: Appointment;
    try {
      appointment = await createAppointmentRequest({
        ...patient,
        treatmentId: body.slot.treatmentId,
        therapistId: body.slot.therapistId,
        date: body.slot.date,
        time: body.slot.time,
        notes: demo ? undefined : body.notes,
        wantsEarlier: body.wantsEarlier,
        source: body.source,
      });
    } catch (error) {
      if (isSlotConflict(error)) return bookingConflict(body.slot);
      throw error;
    }
    return NextResponse.json({
      appointment: publicAppointment(appointment),
      demo,
    });
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      return NextResponse.json(
        { error: "Revisa los datos de la solicitud." },
        { status: 400 },
      );
    }
    return unavailable();
  }
}

function isSlotConflict(error: unknown) {
  return (
    error instanceof Error &&
    /slot is not available|appointments_active_slot_idx/i.test(error.message)
  );
}

async function bookingConflict(slot: z.infer<typeof slotSchema>) {
  return NextResponse.json(
    {
      error: "Ese hueco ya no está disponible.",
      slots: findAvailableSlots(await listAppointments(), {
        treatmentId: slot.treatmentId,
      }),
    },
    { status: 409 },
  );
}

export async function PATCH(request: Request) {
  try {
    const body = patchActionSchema.parse(await request.json());
    if (
      body.action === "patient_lookup" ||
      body.action === "patient_slots" ||
      body.action === "patient_cancel" ||
      body.action === "patient_move"
    ) {
      return withPublicAgenda(request, () => managePatient(request, body));
    }
    if (requestsDemoReception(request))
      return withDemoSession(request, () => manageAgenda(body));
    if (!isDoctorAuthorized(request)) return unauthorized();
    return await manageAgenda(body);
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      return NextResponse.json(
        { error: "Revisa los datos de la solicitud." },
        { status: 400 },
      );
    }
    if (isSlotConflict(error))
      return NextResponse.json(
        { error: "El hueco ya no está disponible." },
        { status: 409 },
      );
    return unavailable();
  }
}

async function managePatient(
  request: Request,
  body: z.infer<typeof patientActionSchema>,
) {
  const rateLimit = checkRateLimit(getClientKey(request, "patient-manage"), {
    limit: 8,
    windowMs: 60_000,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many requests" },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfter) },
      },
    );
  }

  const appointments = await listAppointments();
  const verified = findVerifiedAppointments(
    appointments,
    body,
    "appointmentId" in body ? body.appointmentId : undefined,
  );
  if (body.action === "patient_lookup") {
    return NextResponse.json({ appointments: verified.map(publicAppointment) });
  }
  const appointment = verified[0];
  if (!appointment) {
    return NextResponse.json(
      { error: "No se encontró una cita activa con esos datos." },
      { status: 404 },
    );
  }
  if (body.action === "patient_slots") {
    return NextResponse.json({
      slots: findAvailableSlots(appointments, {
        treatmentId: appointment.treatmentId,
        date: body.requestedDate ?? undefined,
      }),
    });
  }

  const slot =
    body.action === "patient_move"
      ? { ...body.slot, treatmentId: appointment.treatmentId }
      : null;
  if (slot && !isBookableSlot(slot)) return bookingConflict(slot);
  let updated: Appointment | undefined;
  try {
    const result = slot
      ? await moveAppointmentRequest(appointment.id, slot, appointment)
      : await cancelAppointmentRequest(appointment.id, appointment);
    updated = result.find((item) => item.id === appointment.id);
  } catch (error) {
    if (slot && isSlotConflict(error)) return bookingConflict(slot);
    if (error instanceof Error && error.message === "Appointment changed") {
      return NextResponse.json(
        { error: "La cita ha cambiado. Vuelve a consultarla." },
        { status: 409 },
      );
    }
    return unavailable();
  }

  if (!updated) return unavailable();
  const notification = await sendAppointmentEmail(
    slot ? "modification" : "cancellation",
    updated,
  ).catch(() => "failed" as const);
  return NextResponse.json({
    appointment: publicAppointment(updated),
    notification,
  });
}

async function manageAgenda(body: z.infer<typeof privateActionSchema>) {
  if (body.action === "reset") {
    if (!isDemoSession() && hasPersistentAgenda())
      return NextResponse.json(
        { error: "El reinicio se reserva para la demo." },
        { status: 403 },
      );
    const appointments = await resetAppointments();
    clearDemoEmailQueue();
    return NextResponse.json({ appointments: sortAppointments(appointments) });
  }

  if (body.action === "cancel") {
    return NextResponse.json({
      appointments: sortAppointments(
        await cancelAppointmentRequest(body.appointmentId),
      ),
    });
  }

  if (body.action === "confirm") {
    const result = await confirmAppointmentRequest(body.appointmentId);

    return NextResponse.json({
      appointment: result.appointment,
      appointments: sortAppointments(result.appointments),
    });
  }

  if (body.action === "create_manual") {
    if (!isBookableSlot(body.appointment))
      return bookingConflict(body.appointment);
    const appointment = await createConfirmedAppointmentRequest({
      ...body.appointment,
      ...(isDemoSession() ? { ...demoPatient(), notes: undefined } : {}),
      source: "manual",
    });

    return NextResponse.json({
      appointment,
      appointments: sortAppointments(await listAppointments()),
    });
  }

  if (body.action === "create_block") {
    if (!isBookableSlot({ ...body.slot, treatmentId: "general" }))
      return bookingConflict({ ...body.slot, treatmentId: "general" });
    const appointment = await createBlockedSlotRequest(body.slot);

    return NextResponse.json({
      appointment,
      appointments: sortAppointments(await listAppointments()),
    });
  }

  if (body.action === "set_status") {
    return NextResponse.json({
      appointments: sortAppointments(
        await updateAppointmentStatusRequest(body.appointmentId, body.status),
      ),
    });
  }

  if (body.action === "move") {
    const current = (await listAppointments()).find(
      (item) => item.id === body.appointmentId,
    );
    if (!current)
      return NextResponse.json(
        { error: "No se encontró la cita." },
        { status: 404 },
      );
    const moved = {
      ...current,
      ...body.slot,
      treatmentId: body.slot.treatmentId ?? current.treatmentId,
    };
    if (
      (moved.date !== current.date ||
        moved.time !== current.time ||
        moved.therapistId !== current.therapistId ||
        moved.treatmentId !== current.treatmentId) &&
      !isBookableSlot(moved)
    )
      return bookingConflict(moved);
    if (isDemoSession()) delete body.slot.notes;
    return NextResponse.json({
      appointments: sortAppointments(
        await moveAppointmentRequest(body.appointmentId, body.slot),
      ),
    });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
