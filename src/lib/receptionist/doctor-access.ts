import { timingSafeEqual } from "node:crypto";

import { env } from "@/lib/env";

export function hasPersistentAgenda() {
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

export function canUseDoctorAgenda() {
  if (!hasPersistentAgenda()) return process.env.NODE_ENV !== "production";

  const pin = process.env.DOCTOR_DASHBOARD_PIN;
  const secret = env.APPOINTMENT_ACTION_SECRET;
  return Boolean(
    pin && pin.length >= 8 && pin !== secret && secret && secret.length >= 32,
  );
}

export function isDoctorAuthorized(request: Request) {
  if (!canUseDoctorAgenda()) return false;
  const supplied = Buffer.from(request.headers.get("x-doctor-pin") ?? "");
  const expected = Buffer.from(env.DOCTOR_DASHBOARD_PIN);
  return (
    supplied.length === expected.length && timingSafeEqual(supplied, expected)
  );
}

export function requestsDemoReception(request: Request) {
  return request.headers.get("x-demo-reception") === "1";
}
