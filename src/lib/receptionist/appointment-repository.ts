import { createSupabaseAdminClient } from "@/lib/supabase/admin";

import { isSlotAvailable } from "./agenda";
import {
  blockDemoSlot,
  bookDemoAppointment,
  cancelDemoAppointment,
  confirmDemoAppointment,
  getDemoAppointments,
  moveDemoAppointment,
  requestDemoAppointment,
  resetDemoAppointmentStore,
  updateDemoAppointmentStatus,
} from "./appointment-store";
import { isDemoSession } from "./demo-context";
import type { Appointment } from "./types";

type AppointmentInput = Omit<Appointment, "id" | "status">;
type BlockInput = Pick<Appointment, "date" | "time" | "therapistId" | "notes">;

type AppointmentRow = {
  id: string;
  patient_name: string;
  patient_email: string;
  patient_phone: string;
  treatment_id: string;
  therapist_id: string;
  date: string;
  time: string;
  status: Appointment["status"];
  notes: string | null;
  wants_earlier?: boolean | null;
  source?: Appointment["source"] | null;
};

function getSupabase() {
  return isDemoSession() ? null : createSupabaseAdminClient();
}

function toAppointment(row: AppointmentRow): Appointment {
  return {
    id: row.id,
    patientName: row.patient_name,
    patientEmail: row.patient_email,
    patientPhone: row.patient_phone,
    treatmentId: row.treatment_id,
    therapistId: row.therapist_id,
    date: row.date,
    time: row.time,
    status: row.status,
    source: row.source ?? undefined,
    notes: row.notes ?? undefined,
    wantsEarlier: row.wants_earlier ?? false,
  };
}

function toRow(appointment: Appointment): AppointmentRow {
  return {
    id: appointment.id,
    patient_name: appointment.patientName,
    patient_email: appointment.patientEmail,
    patient_phone: appointment.patientPhone,
    treatment_id: appointment.treatmentId,
    therapist_id: appointment.therapistId,
    date: appointment.date,
    time: appointment.time,
    status: appointment.status,
    source: appointment.source ?? null,
    notes: appointment.notes ?? null,
    wants_earlier: appointment.wantsEarlier ?? false,
  };
}

async function listSupabaseAppointments() {
  const supabase = getSupabase();

  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from("appointments")
    .select("*")
    .order("date", { ascending: true })
    .order("time", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (data as AppointmentRow[]).map(toAppointment);
}

async function ensureSupabaseSlotAvailable(
  input: Pick<Appointment, "date" | "time" | "therapistId">,
  options: { ignoreAppointmentId?: string } = {},
) {
  const appointments = await listSupabaseAppointments();

  if (!appointments) {
    return;
  }

  const candidates = options.ignoreAppointmentId
    ? appointments.filter(
        (appointment) => appointment.id !== options.ignoreAppointmentId,
      )
    : appointments;

  if (!isSlotAvailable(candidates, input)) {
    throw new Error("Slot is not available");
  }
}

export async function listAppointments() {
  return (await listSupabaseAppointments()) ?? getDemoAppointments();
}

export async function createAppointmentRequest(input: AppointmentInput) {
  const supabase = getSupabase();

  if (!supabase) {
    return requestDemoAppointment(input);
  }

  const appointment: Appointment = {
    id: `apt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ...input,
    status: "pending",
  };

  await ensureSupabaseSlotAvailable(appointment);

  const { data, error } = await supabase
    .from("appointments")
    .insert(toRow(appointment))
    .select("*")
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return toAppointment(data as AppointmentRow);
}

export async function createConfirmedAppointmentRequest(
  input: AppointmentInput,
) {
  const supabase = getSupabase();

  if (!supabase) {
    return bookDemoAppointment(input);
  }

  const appointment: Appointment = {
    id: `apt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ...input,
    status: "confirmed",
  };

  await ensureSupabaseSlotAvailable(appointment);

  const { data, error } = await supabase
    .from("appointments")
    .insert(toRow(appointment))
    .select("*")
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return toAppointment(data as AppointmentRow);
}

export async function createBlockedSlotRequest(input: BlockInput) {
  const supabase = getSupabase();

  if (!supabase) {
    return blockDemoSlot(input);
  }

  const appointment: Appointment = {
    id: `block-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    patientName: `Bloqueo: ${input.notes || "Agenda"}`,
    patientEmail: "recepcion@fisionova.demo",
    patientPhone: "-",
    treatmentId: "general",
    therapistId: input.therapistId,
    date: input.date,
    time: input.time,
    status: "blocked",
    source: "system",
    notes: input.notes || "Bloqueo manual de recepcion.",
    wantsEarlier: false,
  };

  await ensureSupabaseSlotAvailable(appointment);

  const { data, error } = await supabase
    .from("appointments")
    .insert(toRow(appointment))
    .select("*")
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return toAppointment(data as AppointmentRow);
}

export async function confirmAppointmentRequest(appointmentId: string) {
  const supabase = getSupabase();

  if (!supabase) {
    return confirmDemoAppointment(appointmentId);
  }

  const { data, error } = await supabase
    .from("appointments")
    .select("*")
    .eq("id", appointmentId)
    .single();

  if (error) {
    throw new Error(error.message);
  }

  const appointment = toAppointment(data as AppointmentRow);
  await ensureSupabaseSlotAvailable(appointment, {
    ignoreAppointmentId: appointmentId,
  });

  const { data: updated, error: updateError } = await supabase
    .from("appointments")
    .update({ status: "confirmed" })
    .eq("id", appointmentId)
    .neq("status", "cancelled")
    .select("*")
    .single();

  if (updateError) {
    throw new Error(updateError.message);
  }

  return {
    appointment: toAppointment(updated as AppointmentRow),
    appointments: await listAppointments(),
  };
}

export async function cancelAppointmentRequest(
  appointmentId: string,
  expected?: Appointment,
) {
  const supabase = getSupabase();

  if (!supabase) {
    return cancelDemoAppointment(appointmentId);
  }

  let query = supabase
    .from("appointments")
    .update({ status: "cancelled" })
    .eq("id", appointmentId);
  if (expected) {
    query = query
      .eq("date", expected.date)
      .eq("time", expected.time)
      .eq("therapist_id", expected.therapistId)
      .eq("status", expected.status)
      .eq("treatment_id", expected.treatmentId)
      .eq("patient_email", expected.patientEmail)
      .eq("patient_phone", expected.patientPhone);
  }
  const { data, error } = await query.select("id").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Appointment changed");

  return listAppointments();
}

export async function updateAppointmentStatusRequest(
  appointmentId: string,
  status: Appointment["status"],
) {
  const supabase = getSupabase();

  if (!supabase) {
    return updateDemoAppointmentStatus(appointmentId, status);
  }

  const { error } = await supabase
    .from("appointments")
    .update({ status })
    .eq("id", appointmentId)
    .neq("status", "blocked");

  if (error) {
    throw new Error(error.message);
  }

  return listAppointments();
}

export async function moveAppointmentRequest(
  appointmentId: string,
  changes: Partial<
    Pick<
      Appointment,
      "date" | "time" | "therapistId" | "treatmentId" | "notes" | "wantsEarlier"
    >
  >,
  expected?: Appointment,
) {
  const supabase = getSupabase();

  if (!supabase) {
    return moveDemoAppointment(appointmentId, changes);
  }

  const appointments = await listSupabaseAppointments();
  const current = appointments?.find(
    (appointment) => appointment.id === appointmentId,
  );
  const next = current
    ? { ...current, ...changes, status: "confirmed" as const }
    : null;

  if (next) {
    await ensureSupabaseSlotAvailable(next, {
      ignoreAppointmentId: appointmentId,
    });
  }

  let query = supabase
    .from("appointments")
    .update({
      date: changes.date,
      time: changes.time,
      therapist_id: changes.therapistId,
      treatment_id: changes.treatmentId,
      notes: changes.notes,
      wants_earlier: changes.wantsEarlier,
      status: "confirmed",
    })
    .eq("id", appointmentId);

  if (expected) {
    query = query
      .eq("date", expected.date)
      .eq("time", expected.time)
      .eq("therapist_id", expected.therapistId)
      .eq("status", expected.status)
      .eq("treatment_id", expected.treatmentId)
      .eq("patient_email", expected.patientEmail)
      .eq("patient_phone", expected.patientPhone);
  }
  const { data, error } = await query.select("id").maybeSingle();
  if (!data && !error) throw new Error("Appointment changed");
  if (error) {
    throw new Error(error.message);
  }

  return listAppointments();
}

export async function resetAppointments() {
  if (getSupabase()) {
    throw new Error(
      "El reinicio solo está disponible en la agenda de demostración.",
    );
  }
  return resetDemoAppointmentStore();
}
