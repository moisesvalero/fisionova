import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

import type { Appointment } from "./types";

type AppointmentEmailAction = "confirm" | "cancel";
export type AppointmentActionPayload = {
  appointmentId: string;
  action: AppointmentEmailAction;
  slotVersion?: string;
  exp: number;
};

const developmentSecret = randomBytes(32);

function sign(value: string) {
  const secret = process.env.APPOINTMENT_ACTION_SECRET;
  if (!secret && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }

  return createHmac("sha256", secret || developmentSecret)
    .update(value)
    .digest("base64url");
}

export function getAppointmentSlotVersion(
  appointment: Pick<
    Appointment,
    "date" | "time" | "therapistId" | "treatmentId"
  >,
) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        appointment.date,
        appointment.time,
        appointment.therapistId,
        appointment.treatmentId,
      ]),
    )
    .digest("base64url");
}

export function createAppointmentActionToken(
  appointment: Pick<
    Appointment,
    "id" | "date" | "time" | "therapistId" | "treatmentId"
  >,
  action: AppointmentEmailAction,
  ttlMs = 1000 * 60 * 60 * 24 * 7,
) {
  const payload = Buffer.from(
    JSON.stringify({
      appointmentId: appointment.id,
      action,
      slotVersion: getAppointmentSlotVersion(appointment),
      exp: Date.now() + ttlMs,
    } satisfies AppointmentActionPayload),
  ).toString("base64url");

  const signature = sign(payload);
  return signature ? `${payload}.${signature}` : null;
}

export function verifyAppointmentActionToken(
  token: string,
): AppointmentActionPayload | null {
  if (token.length > 2048) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  if (!/^[\w-]+$/.test(payload) || !/^[\w-]+$/.test(signature)) return null;

  const expected = sign(payload);
  if (!expected) return null;

  const receivedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);

  if (
    receivedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(receivedBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const parsed: Partial<AppointmentActionPayload> | null = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    );
    if (
      !parsed ||
      typeof parsed.appointmentId !== "string" ||
      !parsed.appointmentId ||
      (parsed.action !== "confirm" && parsed.action !== "cancel") ||
      typeof parsed.exp !== "number" ||
      !Number.isSafeInteger(parsed.exp) ||
      parsed.exp <= Date.now() ||
      (parsed.slotVersion !== undefined &&
        typeof parsed.slotVersion !== "string")
    ) {
      return null;
    }
    return {
      appointmentId: parsed.appointmentId,
      action: parsed.action,
      exp: parsed.exp,
      slotVersion: parsed.slotVersion,
    };
  } catch {
    return null;
  }
}
