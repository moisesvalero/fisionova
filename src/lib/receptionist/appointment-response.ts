import { createSupabaseAdminClient } from "@/lib/supabase/admin";

import {
  getAppointmentSlotVersion,
  type AppointmentActionPayload,
} from "./action-token";
import {
  getDemoAppointments,
  updateDemoAppointmentStatus,
} from "./appointment-store";
import type { Appointment } from "./types";

type ResponseAppointment = Pick<
  Appointment,
  "id" | "date" | "time" | "therapistId" | "treatmentId" | "status"
>;
type ResponseRow = {
  id: string;
  date: string;
  time: string;
  therapist_id: string;
  treatment_id: string;
  status: Appointment["status"];
};
type ResponseResult =
  | { kind: "ready"; appointment: ResponseAppointment }
  | {
      kind:
        "missing" | "stale" | "inactive" | "already" | "updated" | "conflict";
    };

const actionableStatuses: readonly Appointment["status"][] = [
  "pending",
  "awaiting_response",
  "confirmed",
  "patient_confirmed",
  "reschedule_proposed",
];

export async function respondToAppointment(
  payload: AppointmentActionPayload,
  save = false,
): Promise<ResponseResult> {
  const supabase = createSupabaseAdminClient();
  let appointment: ResponseAppointment | undefined;

  if (supabase) {
    const { data, error } = await supabase
      .from("appointments")
      .select("id,date,time,therapist_id,treatment_id,status")
      .eq("id", payload.appointmentId)
      .maybeSingle<ResponseRow>();

    if (error) throw new Error("Unable to read appointment response");
    if (data) {
      appointment = {
        id: data.id,
        date: data.date,
        time: data.time,
        therapistId: data.therapist_id,
        treatmentId: data.treatment_id,
        status: data.status,
      };
    }
  } else {
    appointment = getDemoAppointments().find(
      (item) => item.id === payload.appointmentId,
    );
  }

  if (!appointment) return { kind: "missing" };
  if (payload.slotVersion !== getAppointmentSlotVersion(appointment)) {
    return { kind: "stale" };
  }

  const nextStatus =
    payload.action === "cancel" ? "cancelled" : "patient_confirmed";
  if (nextStatus === appointment.status) return { kind: "already" };
  if (!actionableStatuses.includes(appointment.status))
    return { kind: "inactive" };
  if (!save) return { kind: "ready", appointment };

  if (supabase) {
    const { data, error } = await supabase
      .from("appointments")
      .update({ status: nextStatus })
      .eq("id", appointment.id)
      .eq("status", appointment.status)
      .eq("date", appointment.date)
      .eq("time", appointment.time)
      .eq("therapist_id", appointment.therapistId)
      .eq("treatment_id", appointment.treatmentId)
      .select("id")
      .maybeSingle();

    if (error) throw new Error("Unable to save appointment response");
    if (!data) return { kind: "conflict" };
  } else {
    updateDemoAppointmentStatus(appointment.id, nextStatus);
  }

  return { kind: "updated" };
}
