"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  BadgeCheck,
  Bot,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  GripVertical,
  Hourglass,
  LockKeyhole,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  UserCheck,
  UserRound,
  X,
  XCircle,
} from "lucide-react";
import Link from "next/link";

import { EmailLog } from "@/components/receptionist/email-log";
import { Button } from "@/components/ui/button";
import { isBlockingAppointment } from "@/lib/receptionist/agenda";
import { cn } from "@/lib/utils";
import {
  availableTimes,
  therapists,
  treatments,
} from "@/lib/receptionist/demo-data";
import {
  getBookingDates,
  isFutureAppointment,
} from "@/lib/receptionist/calendar";
import type {
  Appointment,
  AppointmentStatus,
  AppointmentSlot,
  EmailEventType,
  EmailLogItem,
} from "@/lib/receptionist/types";

type AppointmentsPayload = {
  appointments: Appointment[];
};

type EmailPayload = {
  status: EmailLogItem["status"];
  recipient?: string;
  id?: string;
  createdAt?: string;
  email?: {
    subject: string;
    body: string;
    html?: string;
  };
  error?: string;
};

type AgendaEmail = EmailLogItem & { appointmentId: string; html?: string };

function agendaHeaders(demo: boolean, pin: string): Record<string, string> {
  return demo ? { "x-demo-reception": "1" } : { "x-doctor-pin": pin };
}

type StatusFilter = AppointmentStatus | "all" | "waitlist";
type TherapistFilter = "all" | string;
type CalendarView = "day" | "week" | "month";
type MobileWorkspacePanel = "agenda" | "filters" | "inbox";
type FreeSlot = Pick<AppointmentSlot, "date" | "time"> & {
  therapistId?: string;
};
type FreedSlot = Pick<AppointmentSlot, "date" | "time" | "therapistId"> & {
  sourceAppointmentId: string;
  sourcePatient: string;
};
type AppointmentFormValues = Omit<Appointment, "id" | "status">;
type AppointmentEditPreset = Partial<
  Pick<Appointment, "date" | "time" | "therapistId" | "notes" | "wantsEarlier">
> & {
  reason?: string;
};

const statusOptions: Array<{ label: string; value: StatusFilter }> = [
  { label: "Todas", value: "all" },
  { label: "Pendientes", value: "pending" },
  { label: "Respuesta pendiente", value: "awaiting_response" },
  { label: "Confirmadas", value: "confirmed" },
  { label: "Lista de espera", value: "waitlist" },
  { label: "Paciente OK", value: "patient_confirmed" },
  { label: "Cambio propuesto", value: "reschedule_proposed" },
  { label: "No vino", value: "no_show" },
  { label: "Canceladas", value: "cancelled" },
  { label: "Bloqueos", value: "blocked" },
];

function sortAppointments(appointments: Appointment[]) {
  return [...appointments].sort((a, b) =>
    `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`),
  );
}

function formatAppointmentDate(date: string) {
  const value = new Date(`${date}T00:00:00`);

  if (Number.isNaN(value.getTime())) {
    return date;
  }

  return new Intl.DateTimeFormat("es-ES", {
    weekday: "short",
    day: "2-digit",
    month: "short",
  }).format(value);
}

function countByStatus(appointments: Appointment[], status: AppointmentStatus) {
  return appointments.filter((appointment) => appointment.status === status)
    .length;
}

function resolveTreatment(id: string) {
  return treatments.find((treatment) => treatment.id === id)?.name ?? id;
}

function resolveTreatmentDuration(id: string) {
  return (
    treatments.find((treatment) => treatment.id === id)?.durationMinutes ?? 50
  );
}

function resolveTherapist(id: string) {
  return therapists.find((therapist) => therapist.id === id)?.name ?? id;
}

function formatStatus(status: Appointment["status"]) {
  return (
    statusOptions.find((option) => option.value === status)?.label ?? status
  );
}

function normalizeSearchText(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

function formatMonthLabel(date: string) {
  const value = new Date(`${date}T00:00:00`);

  if (Number.isNaN(value.getTime())) {
    return date;
  }

  return new Intl.DateTimeFormat("es-ES", {
    month: "long",
    year: "numeric",
  }).format(value);
}

function getStatusTone(status: Appointment["status"]) {
  if (status === "cancelled" || status === "no_show") {
    return "border-red-700/55 bg-red-600/15 text-red-800";
  }

  if (status === "pending") {
    return "border-clinical/30 bg-clinical/10 text-clinical";
  }

  if (status === "confirmed" || status === "patient_confirmed") {
    return "border-sage/30 bg-sage/10 text-sage";
  }

  if (
    status === "awaiting_response" ||
    status === "reschedule_proposed" ||
    status === "blocked"
  ) {
    return "border-amber-500/30 bg-amber-500/10 text-amber-700";
  }

  return "border-clay/30 bg-clay/10 text-clay";
}

function canDragAppointment(appointment: Appointment) {
  return !["blocked", "cancelled", "no_show"].includes(appointment.status);
}

function getAppointmentCardTone(status: Appointment["status"]) {
  if (status === "cancelled" || status === "no_show") {
    return "border-red-700/50 bg-red-600/15 opacity-95";
  }

  if (status === "pending") {
    return "border-clinical/30 bg-clinical/10";
  }

  if (status === "confirmed" || status === "patient_confirmed") {
    return "border-sage/30 bg-sage/15";
  }

  if (
    status === "awaiting_response" ||
    status === "reschedule_proposed" ||
    status === "blocked"
  ) {
    return "border-amber-500/30 bg-amber-500/10";
  }

  return "border-clay/30 bg-clay/10 opacity-75";
}

function getStatusDotTone(status: Appointment["status"]) {
  if (status === "cancelled" || status === "no_show") {
    return "bg-red-700";
  }

  if (status === "pending") {
    return "bg-clinical";
  }

  if (status === "confirmed" || status === "patient_confirmed") {
    return "bg-sage";
  }

  if (
    status === "awaiting_response" ||
    status === "reschedule_proposed" ||
    status === "blocked"
  ) {
    return "bg-amber-500";
  }

  return "bg-clay";
}

function getAppointmentSource(appointment: Appointment) {
  if (appointment.status === "blocked") {
    return "system";
  }

  if (appointment.source) {
    return appointment.source;
  }

  if (appointment.notes?.toLowerCase().includes("manual")) {
    return "manual";
  }

  return "ai";
}

function AppointmentSourceBadge({
  appointment,
  compact = false,
}: {
  appointment: Appointment;
  compact?: boolean;
}) {
  const source = getAppointmentSource(appointment);

  if (source === "system") {
    return null;
  }

  const isAi = source === "ai";
  const Icon = isAi ? Bot : UserCheck;
  const label = isAi ? "Reservada por IA" : "Creada manualmente";

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border font-medium",
        isAi
          ? "border-clinical/25 bg-clinical/10 text-clinical"
          : "border-sage/25 bg-sage/10 text-sage",
        compact
          ? "gap-0.5 px-1 py-0.5 text-[9px]"
          : "gap-1 px-2 py-0.5 text-[11px]",
      )}
      title={label}
      aria-label={label}
    >
      <Icon className={compact ? "size-2.5" : "size-3"} aria-hidden="true" />
      <span>{isAi ? "IA" : "Manual"}</span>
    </span>
  );
}

export function getResponsePendingToggleStatus(status: AppointmentStatus) {
  return status === "awaiting_response" ? "confirmed" : "awaiting_response";
}

export function didAppointmentFreeSlot(
  previous: Pick<Appointment, "date" | "time" | "therapistId">,
  next: Pick<Appointment, "date" | "time" | "therapistId">,
) {
  return (
    previous.date !== next.date ||
    previous.time !== next.time ||
    previous.therapistId !== next.therapistId
  );
}

function AppointmentBadges({ appointment }: { appointment: Appointment }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <AppointmentSourceBadge appointment={appointment} />
      {appointment.status === "patient_confirmed" ? (
        <span className="border-sage/25 bg-sage/10 text-sage inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium">
          <BadgeCheck className="size-3" aria-hidden="true" />
          Paciente OK
        </span>
      ) : null}
      {appointment.status === "awaiting_response" ||
      appointment.status === "reschedule_proposed" ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700">
          <Hourglass className="size-3" aria-hidden="true" />
          Respuesta
        </span>
      ) : null}
      {appointment.status === "blocked" ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700">
          <XCircle className="size-3" aria-hidden="true" />
          Bloqueo
        </span>
      ) : null}
      {appointment.wantsEarlier ? (
        <span className="border-clinical/25 bg-clinical/10 text-clinical inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium">
          <Sparkles className="size-3" aria-hidden="true" />
          Antes
        </span>
      ) : null}
      {canDragAppointment(appointment) ? (
        <span
          className="text-muted-foreground border-border/60 bg-background/50 hidden items-center rounded-full border px-1.5 py-0.5 md:inline-flex"
          title="Arrastrar para cambiar de hueco"
        >
          <GripVertical className="size-3" aria-hidden="true" />
          <span className="sr-only">Arrastrar para cambiar de hueco</span>
        </span>
      ) : null}
    </div>
  );
}

function isAfterSlot(appointment: Appointment, slot: FreedSlot) {
  return (
    `${appointment.date} ${appointment.time}` > `${slot.date} ${slot.time}`
  );
}

function useAgendaDialog(onClose: () => void) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);

  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = panel.current;
    if (!dialog) return;
    const previousFocus = document.activeElement;
    dialog.querySelector<HTMLElement>("button")?.focus();

    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), [tabindex="0"]',
        ),
      ).filter((element) => element.getClientRects().length > 0);
      const first = focusable[0];
      const last = focusable.at(-1);
      const active = document.activeElement;

      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last?.focus();
      } else if (
        !event.shiftKey &&
        (active === last || !dialog.contains(active))
      ) {
        event.preventDefault();
        first?.focus();
      }
    }

    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, []);

  return panel;
}

function AppointmentDetailModal({
  appointment,
  loading,
  onCancel,
  onClose,
  onConfirm,
  onEdit,
  onSendReminder,
  onStatusChange,
  onShowEmail,
  statusMessage,
}: {
  appointment: Appointment;
  loading: boolean;
  onCancel: (appointment: Appointment) => void;
  onClose: () => void;
  onConfirm: (appointment: Appointment) => void;
  onEdit: (appointment: Appointment) => void;
  onSendReminder: (appointment: Appointment) => void;
  onStatusChange: (appointment: Appointment, status: AppointmentStatus) => void;
  onShowEmail?: () => void;
  statusMessage: string;
}) {
  const isBlock = appointment.status === "blocked";
  const dialog = useAgendaDialog(onClose);

  return (
    <div
      className="modal-backdrop bg-charcoal/70 fixed inset-0 z-50 flex items-end justify-center px-3 py-3 backdrop-blur-sm sm:items-center sm:px-4 sm:py-6"
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-labelledby="appointment-detail-title"
    >
      <article className="modal-panel glass shadow-elegant border-border/60 relative max-h-[calc(100dvh-1.5rem)] w-full max-w-3xl overflow-y-auto rounded-2xl border">
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground hover:bg-background/70 absolute top-4 right-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors"
          onClick={onClose}
        >
          <X className="size-5" aria-hidden="true" />
          <span className="sr-only">Cerrar ficha de cita</span>
        </button>

        <header className="border-border/60 bg-background/85 border-b px-5 py-5 pr-16 sm:px-7">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-medium",
                getStatusTone(appointment.status),
              )}
            >
              {formatStatus(appointment.status)}
            </span>
            <AppointmentSourceBadge appointment={appointment} />
            <span className="text-muted-foreground text-xs tabular-nums">
              {formatAppointmentDate(appointment.date)} · {appointment.time}
            </span>
          </div>
          <h2
            id="appointment-detail-title"
            className="font-display mt-3 text-2xl leading-tight sm:text-3xl"
          >
            {appointment.patientName}
          </h2>
          <p className="text-muted-foreground mt-2 text-sm">
            {resolveTreatment(appointment.treatmentId)} con{" "}
            {resolveTherapist(appointment.therapistId)}
          </p>
          <p className="text-muted-foreground mt-1 text-sm">
            Tiempo de sesion:{" "}
            {resolveTreatmentDuration(appointment.treatmentId)} min
            {appointment.wantsEarlier ? " · quiere venir antes" : ""}
          </p>
        </header>

        <div className="grid gap-5 px-5 py-5 sm:px-7 lg:grid-cols-[1fr_0.85fr]">
          <section className="border-border/60 bg-background/65 rounded-xl border p-4">
            <h3 className="text-sm font-semibold">Ficha del paciente</h3>
            <div className="mt-4 grid gap-3 text-sm">
              <p className="text-muted-foreground flex items-center gap-2">
                <UserRound className="size-4" aria-hidden="true" />
                {appointment.patientName}
              </p>
              <p className="text-muted-foreground flex min-w-0 items-center gap-2">
                <Mail className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{appointment.patientEmail}</span>
              </p>
              <p className="text-muted-foreground flex items-center gap-2">
                <Phone className="size-4" aria-hidden="true" />
                {appointment.patientPhone}
              </p>
            </div>
            {appointment.notes ? (
              <p className="text-muted-foreground mt-4 text-sm leading-relaxed">
                {appointment.notes}
              </p>
            ) : null}
          </section>

          <section className="border-border/60 bg-background/65 rounded-xl border p-4">
            <h3 className="text-sm font-semibold">Acciones</h3>
            {statusMessage ? (
              <p
                className="border-sage/25 bg-sage/10 text-sage mt-3 rounded-lg border px-3 py-2 text-sm font-medium"
                role="status"
              >
                {statusMessage}
              </p>
            ) : null}
            <div className="mt-4 flex flex-col gap-2">
              {onShowEmail ? (
                <Button type="button" onClick={onShowEmail}>
                  <Mail className="size-4" aria-hidden="true" />
                  Ver correo de ejemplo
                </Button>
              ) : null}

              {appointment.status === "pending" ? (
                <Button
                  type="button"
                  disabled={loading}
                  onClick={() => onConfirm(appointment)}
                >
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  Confirmar cita
                </Button>
              ) : null}
              {appointment.status !== "cancelled" &&
              appointment.status !== "no_show" ? (
                <>
                  {!isBlock ? (
                    <>
                      <Button
                        type="button"
                        disabled={loading}
                        onClick={() => onEdit(appointment)}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                        Modificar cita
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={loading}
                        onClick={() => onSendReminder(appointment)}
                      >
                        <Mail className="size-4" aria-hidden="true" />
                        Enviar recordatorio
                      </Button>
                      <Button
                        type="button"
                        variant={
                          appointment.status === "awaiting_response"
                            ? "default"
                            : "ghost"
                        }
                        disabled={loading}
                        onClick={() =>
                          onStatusChange(
                            appointment,
                            getResponsePendingToggleStatus(appointment.status),
                          )
                        }
                      >
                        {appointment.status === "awaiting_response"
                          ? "Marcar respondida"
                          : "Respuesta pendiente"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={loading}
                        onClick={() => onStatusChange(appointment, "no_show")}
                      >
                        No se presento
                      </Button>
                    </>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={loading}
                    onClick={() => onCancel(appointment)}
                  >
                    <XCircle className="size-4" aria-hidden="true" />
                    {isBlock ? "Liberar bloqueo" : "Cancelar cita"}
                  </Button>
                </>
              ) : (
                <p className="text-muted-foreground text-sm">
                  Esta cita queda como histórico cancelado.
                </p>
              )}
            </div>
          </section>
        </div>
      </article>
    </div>
  );
}

function AppointmentEditModal({
  appointment,
  preset,
  loading,
  onClose,
  onSave,
}: {
  appointment: Appointment;
  preset?: AppointmentEditPreset | null;
  loading: boolean;
  onClose: () => void;
  onSave: (
    appointment: Appointment,
    changes: Pick<
      Appointment,
      "date" | "time" | "therapistId" | "treatmentId" | "notes" | "wantsEarlier"
    >,
  ) => void;
}) {
  const [date, setDate] = useState(preset?.date ?? appointment.date);
  const [time, setTime] = useState(preset?.time ?? appointment.time);
  const [therapistId, setTherapistId] = useState(
    preset?.therapistId ?? appointment.therapistId,
  );
  const [treatmentId, setTreatmentId] = useState(appointment.treatmentId);
  const [notes, setNotes] = useState(preset?.notes ?? appointment.notes ?? "");
  const [wantsEarlier, setWantsEarlier] = useState(
    preset?.wantsEarlier ?? appointment.wantsEarlier ?? false,
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave(appointment, {
      date,
      time,
      therapistId,
      treatmentId,
      notes: notes.trim(),
      wantsEarlier,
    });
  }

  return (
    <div
      className="modal-backdrop bg-charcoal/70 fixed inset-0 z-50 flex items-end justify-center px-3 py-3 backdrop-blur-sm sm:items-center sm:px-4 sm:py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="appointment-edit-title"
    >
      <article className="modal-panel glass shadow-elegant border-border/60 relative max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl overflow-y-auto rounded-2xl border">
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground hover:bg-background/70 absolute top-4 right-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors"
          onClick={onClose}
        >
          <X className="size-5" aria-hidden="true" />
          <span className="sr-only">Cerrar modificacion de cita</span>
        </button>

        <header className="border-border/60 bg-background/85 border-b px-5 py-5 pr-16 sm:px-7">
          <span className="text-sage text-xs font-medium tracking-[0.16em] uppercase">
            Modificar cita
          </span>
          <h2
            id="appointment-edit-title"
            className="font-display mt-3 text-2xl leading-tight sm:text-3xl"
          >
            {appointment.patientName}
          </h2>
          <p className="text-muted-foreground mt-2 text-sm">
            Al guardar, se envia un email al paciente con el nuevo horario.
          </p>
          {preset?.reason ? (
            <p className="border-sage/25 bg-sage/10 text-sage mt-3 rounded-lg border px-3 py-2 text-sm font-medium">
              {preset.reason}
            </p>
          ) : null}
        </header>

        <form className="grid gap-4 px-5 py-5 sm:px-7" onSubmit={handleSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-2 text-sm font-medium">
              Dia
              <select
                className="border-input bg-background focus:ring-ring/40 h-11 rounded-md border px-3 text-base outline-none focus:ring-2 sm:text-sm"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              >
                {Array.from(new Set([appointment.date, ...getBookingDates()]))
                  .sort()
                  .map((day) => (
                    <option key={day} value={day}>
                      {formatAppointmentDate(day)}
                    </option>
                  ))}
              </select>
            </label>

            <label className="grid gap-2 text-sm font-medium">
              Hora
              <select
                className="border-input bg-background focus:ring-ring/40 h-11 rounded-md border px-3 text-base outline-none focus:ring-2 sm:text-sm"
                value={time}
                onChange={(event) => setTime(event.target.value)}
              >
                {availableTimes.map((availableTime) => (
                  <option key={availableTime} value={availableTime}>
                    {availableTime}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-2 text-sm font-medium">
              Profesional
              <select
                className="border-input bg-background focus:ring-ring/40 h-11 rounded-md border px-3 text-base outline-none focus:ring-2 sm:text-sm"
                value={therapistId}
                onChange={(event) => setTherapistId(event.target.value)}
              >
                {therapists.map((therapist) => (
                  <option key={therapist.id} value={therapist.id}>
                    {therapist.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-2 text-sm font-medium">
              Tratamiento
              <select
                className="border-input bg-background focus:ring-ring/40 h-11 rounded-md border px-3 text-base outline-none focus:ring-2 sm:text-sm"
                value={treatmentId}
                onChange={(event) => setTreatmentId(event.target.value)}
              >
                {treatments.map((treatment) => (
                  <option key={treatment.id} value={treatment.id}>
                    {treatment.name}
                  </option>
                ))}
              </select>
              <span className="text-muted-foreground text-xs">
                Tiempo de sesion: {resolveTreatmentDuration(treatmentId)} min
              </span>
            </label>
          </div>

          <label className="border-border/60 bg-background/55 flex items-start gap-3 rounded-lg border px-4 py-3 text-sm">
            <input
              type="checkbox"
              className="border-input text-primary focus:ring-ring/40 mt-0.5 size-4 rounded"
              checked={wantsEarlier}
              onChange={(event) => setWantsEarlier(event.target.checked)}
            />
            <span>
              <span className="block font-medium">Quiere venir antes</span>
              <span className="text-muted-foreground">
                Si se libera un hueco, aparecera en la lista de espera.
              </span>
            </span>
          </label>

          <label className="grid gap-2 text-sm font-medium">
            Notas internas
            <textarea
              className="border-input bg-background focus:ring-ring/40 min-h-20 rounded-md border px-3 py-3 text-base outline-none focus:ring-2 sm:min-h-28 sm:text-sm"
              value={notes}
              maxLength={500}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Ej: pendiente de pagar, prefiere tardes, llamar antes de confirmar."
            />
          </label>

          <div className="border-border/60 bg-background/55 rounded-lg border px-4 py-3 text-sm leading-relaxed">
            El paciente recibira un email con la cita modificada y el telefono
            de la clinica por si el cambio no le encaja.
          </div>

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              disabled={loading}
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Guardando..." : "Guardar y avisar"}
            </Button>
          </div>
        </form>
      </article>
    </div>
  );
}

function FreeSlotModal({
  loading,
  slot,
  onClose,
  onCreate,
  onCreateBlock,
}: {
  loading: boolean;
  slot: FreeSlot;
  onClose: () => void;
  onCreate: (values: AppointmentFormValues) => void;
  onCreateBlock: (
    slot: Pick<Appointment, "date" | "time" | "therapistId" | "notes">,
  ) => void;
}) {
  const [patientName, setPatientName] = useState("");
  const [patientEmail, setPatientEmail] = useState("");
  const [patientPhone, setPatientPhone] = useState("");
  const [date, setDate] = useState(slot.date);
  const [time, setTime] = useState(slot.time);
  const [therapistId, setTherapistId] = useState(
    slot.therapistId ?? therapists[0]?.id ?? "marta",
  );
  const [treatmentId, setTreatmentId] = useState(
    treatments[0]?.id ?? "general",
  );
  const [notes, setNotes] = useState("");
  const [wantsEarlier, setWantsEarlier] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onCreate({
      patientName: patientName.trim(),
      patientEmail: patientEmail.trim(),
      patientPhone: patientPhone.trim(),
      date,
      time,
      therapistId,
      treatmentId,
      notes: notes.trim() || "Cita creada manualmente desde el panel.",
      wantsEarlier,
    });
  }

  return (
    <div
      className="modal-backdrop bg-charcoal/70 fixed inset-0 z-50 flex items-end justify-center px-3 py-3 backdrop-blur-sm sm:items-center sm:px-4 sm:py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="free-slot-title"
    >
      <article className="modal-panel glass shadow-elegant border-border/60 relative max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl overflow-y-auto rounded-2xl border">
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground hover:bg-background/70 absolute top-4 right-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors"
          onClick={onClose}
        >
          <X className="size-5" aria-hidden="true" />
          <span className="sr-only">Cerrar nueva cita manual</span>
        </button>

        <header className="border-border/60 bg-background/85 border-b px-5 py-5 pr-16 sm:px-7">
          <span className="text-sage text-xs font-medium tracking-[0.16em] uppercase">
            Nueva cita manual
          </span>
          <h2
            id="free-slot-title"
            className="font-display mt-3 text-2xl leading-tight sm:text-3xl"
          >
            {formatAppointmentDate(date)} · {time}
          </h2>
          <p className="text-muted-foreground mt-3 text-sm leading-relaxed">
            Crea una cita desde recepcion sin depender de la IA. Al guardar se
            envia el email de confirmacion al paciente.
          </p>
        </header>

        <form className="grid gap-4 px-5 py-5 sm:px-7" onSubmit={handleSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-2 text-sm font-medium">
              Paciente
              <input
                required
                className="border-input bg-background focus:ring-ring/40 h-11 rounded-md border px-3 text-base outline-none focus:ring-2 sm:text-sm"
                value={patientName}
                onChange={(event) => setPatientName(event.target.value)}
                placeholder="Nombre y apellidos"
              />
            </label>

            <label className="grid gap-2 text-sm font-medium">
              Email
              <input
                required
                type="email"
                className="border-input bg-background focus:ring-ring/40 h-11 rounded-md border px-3 text-base outline-none focus:ring-2 sm:text-sm"
                value={patientEmail}
                onChange={(event) => setPatientEmail(event.target.value)}
                placeholder="paciente@email.com"
              />
            </label>

            <label className="grid gap-2 text-sm font-medium">
              Telefono
              <input
                required
                className="border-input bg-background focus:ring-ring/40 h-11 rounded-md border px-3 text-base outline-none focus:ring-2 sm:text-sm"
                value={patientPhone}
                onChange={(event) => setPatientPhone(event.target.value)}
                placeholder="600 000 000"
              />
            </label>

            <label className="grid gap-2 text-sm font-medium">
              Profesional
              <select
                className="border-input bg-background focus:ring-ring/40 h-11 rounded-md border px-3 text-base outline-none focus:ring-2 sm:text-sm"
                value={therapistId}
                onChange={(event) => setTherapistId(event.target.value)}
              >
                {therapists.map((therapist) => (
                  <option key={therapist.id} value={therapist.id}>
                    {therapist.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-2 text-sm font-medium">
              Dia
              <select
                className="border-input bg-background focus:ring-ring/40 h-11 rounded-md border px-3 text-base outline-none focus:ring-2 sm:text-sm"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              >
                {getBookingDates().map((day) => (
                  <option key={day} value={day}>
                    {formatAppointmentDate(day)}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-2 text-sm font-medium">
              Hora
              <select
                className="border-input bg-background focus:ring-ring/40 h-11 rounded-md border px-3 text-base outline-none focus:ring-2 sm:text-sm"
                value={time}
                onChange={(event) => setTime(event.target.value)}
              >
                {availableTimes.map((availableTime) => (
                  <option key={availableTime} value={availableTime}>
                    {availableTime}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-2 text-sm font-medium sm:col-span-2">
              Tratamiento
              <select
                className="border-input bg-background focus:ring-ring/40 h-11 rounded-md border px-3 text-base outline-none focus:ring-2 sm:text-sm"
                value={treatmentId}
                onChange={(event) => setTreatmentId(event.target.value)}
              >
                {treatments.map((treatment) => (
                  <option key={treatment.id} value={treatment.id}>
                    {treatment.name} · {treatment.durationMinutes} min ·{" "}
                    {treatment.price} €
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="border-border/60 bg-background/55 flex items-start gap-3 rounded-lg border px-4 py-3 text-sm">
            <input
              type="checkbox"
              className="border-input text-primary focus:ring-ring/40 mt-0.5 size-4 rounded"
              checked={wantsEarlier}
              onChange={(event) => setWantsEarlier(event.target.checked)}
            />
            <span>
              <span className="block font-medium">Marcar lista de espera</span>
              <span className="text-muted-foreground">
                El paciente aparecera para recolocarlo si se libera un hueco
                anterior.
              </span>
            </span>
          </label>

          <label className="grid gap-2 text-sm font-medium">
            Notas internas
            <textarea
              className="border-input bg-background focus:ring-ring/40 min-h-20 rounded-md border px-3 py-3 text-base outline-none focus:ring-2 sm:text-sm"
              value={notes}
              maxLength={500}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Ej: pendiente de pagar, prefiere tardes, viene por dolor lumbar."
            />
          </label>

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              disabled={loading}
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={loading}
              onClick={() =>
                onCreateBlock({
                  date,
                  time,
                  therapistId,
                  notes: notes.trim() || "Bloqueo manual",
                })
              }
            >
              Bloquear hueco
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Creando..." : "Crear y enviar email"}
            </Button>
          </div>
        </form>
      </article>
    </div>
  );
}

function AppointmentCalendar({
  appointments,
  view,
  selectedDay,
  selectedTherapist,
  onSelectedDayChange,
  onViewChange,
  onMoveToSlot,
  onSelectAppointment,
  onSelectSlot,
}: {
  appointments: Appointment[];
  view: CalendarView;
  selectedDay: string;
  selectedTherapist: TherapistFilter;
  onSelectedDayChange: (day: string) => void;
  onViewChange: (view: CalendarView) => void;
  onMoveToSlot: (appointment: Appointment, slot: FreeSlot) => void;
  onSelectAppointment: (appointment: Appointment) => void;
  onSelectSlot: (slot: FreeSlot) => void;
}) {
  const [selectedMonthDate, setSelectedMonthDate] = useState<string | null>(
    null,
  );
  const now = new Date();
  const bookingDates = getBookingDates(now);
  const canBookAt = (date: string, time: string) =>
    bookingDates.includes(date) && isFutureAppointment({ date, time }, now);
  const selectedDateForView =
    selectedDay === "all" ? bookingDates[0]! : selectedDay;
  const days =
    view === "day"
      ? [selectedDateForView]
      : selectedDay === "all"
        ? bookingDates
        : [selectedDay];
  const mobileDays = selectedDay === "all" ? [selectedDateForView] : days;
  const appointmentsBySlot = useMemo(() => {
    const grouped = new Map<string, Appointment[]>();

    for (const appointment of appointments) {
      const key = `${appointment.date}-${appointment.time}`;
      grouped.set(key, [...(grouped.get(key) ?? []), appointment]);
    }

    return grouped;
  }, [appointments]);
  const appointmentsByDate = useMemo(() => {
    const grouped = new Map<string, Appointment[]>();

    for (const appointment of appointments) {
      grouped.set(appointment.date, [
        ...(grouped.get(appointment.date) ?? []),
        appointment,
      ]);
    }

    return grouped;
  }, [appointments]);
  const monthDays = (() => {
    const monthStart = new Date(`${selectedDateForView}T00:00:00`);

    if (Number.isNaN(monthStart.getTime())) {
      return [];
    }

    const year = monthStart.getFullYear();
    const month = monthStart.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ date: string; dayNumber: number | null }> = [];

    for (let index = 0; index < startOffset; index += 1) {
      cells.push({ date: "", dayNumber: null });
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      cells.push({ date, dayNumber: day });
    }

    while (cells.length % 7 !== 0) {
      cells.push({ date: "", dayNumber: null });
    }

    return cells;
  })();
  const viewOptions: Array<{ label: string; value: CalendarView }> = [
    { label: "Dia", value: "day" },
    { label: "Próximos días", value: "week" },
    { label: "Mes", value: "month" },
  ];
  const selectedMonthAppointments = selectedMonthDate
    ? sortAppointments(appointmentsByDate.get(selectedMonthDate) ?? [])
    : [];
  const getAvailableTherapistsForSlot = (
    day: string,
    time: string,
    slotAppointments: Appointment[],
  ) => {
    if (selectedTherapist !== "all" || !canBookAt(day, time)) {
      return [];
    }

    return therapists.filter(
      (therapist) =>
        !slotAppointments.some(
          (appointment) =>
            isBlockingAppointment(appointment) &&
            appointment.date === day &&
            appointment.time === time &&
            appointment.therapistId === therapist.id,
        ),
    );
  };

  return (
    <>
      <section className="glass shadow-elegant border-border/60 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border">
        <header className="border-border/60 flex shrink-0 flex-col gap-2 border-b px-4 py-2 sm:flex-row sm:items-center sm:justify-between lg:py-1.5">
          <div>
            <div className="text-muted-foreground inline-flex items-center gap-2 text-xs font-medium tracking-[0.16em] uppercase">
              <CalendarCheck2 className="size-4" aria-hidden="true" />
              <span className="lg:hidden">Agenda diaria</span>
              <span className="hidden lg:inline">Calendario</span>
            </div>
            <h2 className="font-display mt-1 text-xl leading-tight lg:text-lg">
              <span className="lg:hidden">
                {formatAppointmentDate(selectedDateForView)}
              </span>
              <span className="hidden lg:inline">
                {view === "month"
                  ? formatMonthLabel(selectedDateForView)
                  : view === "day"
                    ? formatAppointmentDate(selectedDateForView)
                    : "Próximos días laborables"}
              </span>
            </h2>
          </div>
          <div className="border-border/70 bg-background/70 hidden grid-cols-3 rounded-md border p-1 lg:grid">
            {viewOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={view === option.value}
                className={cn(
                  "rounded px-3 py-1.5 text-xs font-medium transition-colors lg:py-1",
                  view === option.value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
                onClick={() => onViewChange(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </header>

        <div className="border-border/60 flex gap-2 overflow-x-auto border-b px-3 py-2 lg:hidden">
          {bookingDates.map((day) => {
            const dayAppointments = appointmentsByDate.get(day) ?? [];
            const isSelected = day === selectedDateForView;

            return (
              <button
                key={day}
                type="button"
                aria-pressed={isSelected}
                className={cn(
                  "min-w-20 rounded-lg border px-3 py-2 text-left text-xs transition-colors",
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border/70 bg-background/65 text-muted-foreground",
                )}
                onClick={() => onSelectedDayChange(day)}
              >
                <span className="block font-semibold capitalize">
                  {formatAppointmentDate(day).split(" ")[0]}
                </span>
                <span className="mt-0.5 block tabular-nums">
                  {new Date(`${day}T00:00:00`).getDate()} /{" "}
                  {dayAppointments.length}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid gap-3 px-3 py-3 lg:hidden">
          {mobileDays.map((day) => (
            <article
              key={day}
              className="border-border/60 bg-background/45 overflow-hidden rounded-xl border"
            >
              <header className="border-border/60 bg-background/70 border-b px-4 py-3">
                <p className="font-display text-xl capitalize">
                  {formatAppointmentDate(day)}
                </p>
                <p className="text-muted-foreground mt-1 text-xs tabular-nums">
                  {day}
                </p>
              </header>
              <div className="divide-border/50 divide-y">
                {availableTimes.map((time) => {
                  const slotAppointments =
                    appointmentsBySlot.get(`${day}-${time}`) ?? [];
                  const availableSlotTherapists = getAvailableTherapistsForSlot(
                    day,
                    time,
                    slotAppointments,
                  );

                  return (
                    <div
                      key={`${day}-${time}`}
                      className="grid grid-cols-[4.25rem_1fr] gap-3 px-4 py-3"
                    >
                      <span className="text-muted-foreground pt-2 text-sm font-medium tabular-nums">
                        {time}
                      </span>
                      {slotAppointments.length > 0 ? (
                        <div className="space-y-2">
                          {slotAppointments.map((appointment) => (
                            <button
                              key={appointment.id}
                              type="button"
                              className={cn(
                                "focus:ring-ring/40 w-full cursor-pointer rounded-lg border px-3 py-3 text-left text-sm shadow-sm transition-all focus:ring-2 focus:outline-none",
                                getAppointmentCardTone(appointment.status),
                              )}
                              onClick={() => onSelectAppointment(appointment)}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <p className="leading-snug font-medium">
                                  {appointment.patientName}
                                </p>
                                <span
                                  className={cn(
                                    "mt-1 h-2.5 w-2.5 shrink-0 rounded-full",
                                    getStatusDotTone(appointment.status),
                                  )}
                                />
                              </div>
                              <p className="hidden">
                                {resolveTreatment(appointment.treatmentId)} ·{" "}
                                {resolveTreatmentDuration(
                                  appointment.treatmentId,
                                )}{" "}
                                min
                              </p>
                              <p className="text-muted-foreground mt-1 leading-snug">
                                {resolveTherapist(appointment.therapistId)}
                              </p>
                              <AppointmentBadges appointment={appointment} />
                            </button>
                          ))}
                          {availableSlotTherapists.length > 0 ? (
                            <button
                              type="button"
                              className="border-sage/30 bg-sage/10 text-sage hover:bg-sage/15 min-h-11 w-full rounded-lg border px-3 py-2 text-left text-sm font-medium transition-colors"
                              onClick={() =>
                                onSelectSlot({
                                  date: day,
                                  time,
                                  therapistId: availableSlotTherapists[0]?.id,
                                })
                              }
                            >
                              Libre con {availableSlotTherapists[0]?.name}
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!canBookAt(day, time)}
                          className="border-border/50 text-muted-foreground hover:border-sage/40 hover:bg-sage/10 hover:text-foreground min-h-12 w-full rounded-lg border border-dashed px-3 py-3 text-sm transition-colors"
                          onClick={() =>
                            onSelectSlot({
                              date: day,
                              time,
                              therapistId:
                                selectedTherapist === "all"
                                  ? undefined
                                  : selectedTherapist,
                            })
                          }
                        >
                          {canBookAt(day, time) ? "Libre" : "Fuera de horario"}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
        </div>

        {view === "month" ? (
          <div className="hidden min-h-0 flex-1 grid-rows-[auto_1fr] lg:grid">
            <div className="border-border/60 grid grid-cols-7 border-b">
              {["Lun", "Mar", "Mie", "Jue", "Vie", "Sab", "Dom"].map((day) => (
                <div
                  key={day}
                  className="bg-background/70 border-border/60 text-muted-foreground border-r px-3 py-2 text-xs font-medium tracking-[0.14em] uppercase last:border-r-0"
                >
                  {day}
                </div>
              ))}
            </div>
            <div
              className="grid min-h-0"
              style={{
                gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
                gridTemplateRows: `repeat(${Math.max(monthDays.length / 7, 1)}, minmax(0, 1fr))`,
              }}
            >
              {monthDays.map((cell, index) => {
                const dayAppointments = cell.date
                  ? (appointmentsByDate.get(cell.date) ?? [])
                  : [];
                const activeCount = dayAppointments.filter(
                  (appointment) =>
                    appointment.status !== "cancelled" &&
                    appointment.status !== "no_show",
                ).length;

                return (
                  <button
                    key={`${cell.date || "empty"}-${index}`}
                    type="button"
                    disabled={!cell.date}
                    className={cn(
                      "border-border/50 bg-background/25 min-h-0 border-r border-b p-2 text-left transition-colors last:border-r-0",
                      cell.date
                        ? "hover:bg-sage/10 cursor-pointer"
                        : "bg-background/10 cursor-default",
                    )}
                    onClick={() => cell.date && setSelectedMonthDate(cell.date)}
                  >
                    {cell.dayNumber ? (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium tabular-nums">
                            {cell.dayNumber}
                          </span>
                          {activeCount > 0 ? (
                            <span className="bg-sage/15 text-sage rounded-full px-2 py-0.5 text-[11px] font-semibold">
                              {activeCount}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-2 space-y-1">
                          {dayAppointments.slice(0, 3).map((appointment) => (
                            <span
                              key={appointment.id}
                              className={cn(
                                "block truncate rounded px-2 py-1 text-[11px] font-medium",
                                getAppointmentCardTone(appointment.status),
                              )}
                            >
                              {getAppointmentSource(appointment) === "manual"
                                ? "M"
                                : "IA"}{" "}
                              · {appointment.time} {appointment.patientName}
                            </span>
                          ))}
                          {dayAppointments.length > 3 ? (
                            <span className="text-muted-foreground block text-[11px]">
                              +{dayAppointments.length - 3} mas
                            </span>
                          ) : null}
                        </div>
                      </>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="hidden min-h-0 flex-1 overflow-auto lg:block">
            <div
              className="grid min-h-full"
              style={{
                minWidth: 72 + 115 * days.length,
                gridTemplateRows: `auto repeat(${availableTimes.length}, minmax(58px, 1fr))`,
              }}
            >
              <div
                className="border-border/60 grid border-b"
                style={{
                  gridTemplateColumns: `72px repeat(${days.length}, minmax(0, 1fr))`,
                }}
              >
                <div className="bg-background/70 border-border/60 text-muted-foreground border-r px-3 py-2 text-xs font-medium tracking-[0.14em] uppercase">
                  Hora
                </div>
                {days.map((day) => (
                  <div
                    key={day}
                    className="bg-background/70 border-border/60 border-r px-3 py-1.5 last:border-r-0 lg:py-1"
                  >
                    <p className="font-display text-base capitalize lg:text-sm">
                      {formatAppointmentDate(day)}
                    </p>
                    <p className="text-muted-foreground mt-1 text-xs tabular-nums">
                      {day}
                    </p>
                  </div>
                ))}
              </div>

              {availableTimes.map((time) => (
                <div
                  key={time}
                  className="border-border/50 grid min-h-0 border-b last:border-b-0"
                  style={{
                    gridTemplateColumns: `72px repeat(${days.length}, minmax(0, 1fr))`,
                  }}
                >
                  <div className="bg-background/45 border-border/60 text-muted-foreground border-r px-3 py-2 text-xs font-medium tabular-nums">
                    {time}
                  </div>
                  {days.map((day) => {
                    const slotAppointments =
                      appointmentsBySlot.get(`${day}-${time}`) ?? [];
                    const availableSlotTherapists =
                      getAvailableTherapistsForSlot(
                        day,
                        time,
                        slotAppointments,
                      );

                    return (
                      <div
                        key={`${day}-${time}`}
                        className="border-border/50 bg-background/25 min-h-0 overflow-hidden border-r p-1 last:border-r-0"
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => {
                          event.preventDefault();
                          const appointmentId =
                            event.dataTransfer.getData("text/plain");
                          const appointment = appointments.find(
                            (item) => item.id === appointmentId,
                          );

                          if (appointment && canBookAt(day, time)) {
                            onMoveToSlot(appointment, { date: day, time });
                          }
                        }}
                      >
                        {slotAppointments.length > 0 ? (
                          <div className="space-y-1.5">
                            {slotAppointments.slice(0, 1).map((appointment) => (
                              <button
                                key={appointment.id}
                                type="button"
                                draggable={canDragAppointment(appointment)}
                                className={cn(
                                  "focus:ring-ring/40 w-full rounded-md border px-1.5 py-0.5 text-left text-[10px] shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus:ring-2 focus:outline-none",
                                  canDragAppointment(appointment)
                                    ? "cursor-grab active:cursor-grabbing"
                                    : "cursor-pointer",
                                  getAppointmentCardTone(appointment.status),
                                )}
                                onClick={() => onSelectAppointment(appointment)}
                                onDragStart={(event) => {
                                  if (!canDragAppointment(appointment)) {
                                    event.preventDefault();
                                    return;
                                  }

                                  event.dataTransfer.setData(
                                    "text/plain",
                                    appointment.id,
                                  );
                                  event.dataTransfer.effectAllowed = "move";
                                }}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <p className="truncate leading-snug font-medium">
                                    {appointment.patientName}
                                  </p>
                                  <div className="flex items-center gap-1">
                                    <AppointmentSourceBadge
                                      appointment={appointment}
                                      compact
                                    />
                                    <span
                                      className={cn(
                                        "h-2 w-2 shrink-0 rounded-full",
                                        getStatusDotTone(appointment.status),
                                      )}
                                    />
                                  </div>
                                </div>
                                <p className="hidden">
                                  {resolveTreatment(appointment.treatmentId)} ·{" "}
                                  {resolveTreatmentDuration(
                                    appointment.treatmentId,
                                  )}{" "}
                                  min
                                </p>
                                <p className="text-muted-foreground mt-0.5 truncate">
                                  {resolveTherapist(appointment.therapistId)}
                                </p>
                                <div className="[&>div]:mt-0.5">
                                  <AppointmentBadges
                                    appointment={appointment}
                                  />
                                </div>
                              </button>
                            ))}
                            {slotAppointments.length > 1 ? (
                              <button
                                type="button"
                                className="bg-background/70 text-muted-foreground border-border/60 w-full rounded-md border px-2 py-1 text-left text-[10px] font-medium"
                                onClick={() =>
                                  onSelectAppointment(slotAppointments[1]!)
                                }
                              >
                                +{slotAppointments.length - 1} mas
                              </button>
                            ) : null}
                            {availableSlotTherapists.length > 0 ? (
                              <button
                                type="button"
                                className="border-sage/30 bg-sage/10 text-sage hover:bg-sage/15 mt-0.5 inline-flex h-5 max-w-full items-center truncate rounded-full border px-1.5 text-[9px] font-semibold transition-colors"
                                onClick={() =>
                                  onSelectSlot({
                                    date: day,
                                    time,
                                    therapistId: availableSlotTherapists[0]?.id,
                                  })
                                }
                              >
                                Libre con {availableSlotTherapists[0]?.name}
                              </button>
                            ) : null}
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!canBookAt(day, time)}
                            className="border-border/50 text-muted-foreground/70 hover:border-sage/40 hover:bg-sage/10 hover:text-foreground flex h-full min-h-0 w-full items-center justify-center rounded-md border border-dashed text-xs transition-colors"
                            onClick={() =>
                              onSelectSlot({
                                date: day,
                                time,
                                therapistId:
                                  selectedTherapist === "all"
                                    ? undefined
                                    : selectedTherapist,
                              })
                            }
                          >
                            {canBookAt(day, time)
                              ? "Libre"
                              : "Fuera de horario"}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {selectedMonthDate ? (
        <div
          className="modal-backdrop bg-charcoal/70 fixed inset-0 z-50 hidden items-center justify-center px-4 py-6 backdrop-blur-sm md:flex"
          role="dialog"
          aria-modal="true"
          aria-labelledby="month-day-title"
        >
          <article className="modal-panel glass shadow-elegant border-border/60 relative max-h-[calc(100dvh-3rem)] w-full max-w-2xl overflow-y-auto rounded-2xl border">
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground hover:bg-background/70 absolute top-4 right-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors"
              onClick={() => setSelectedMonthDate(null)}
            >
              <X className="size-5" aria-hidden="true" />
              <span className="sr-only">Cerrar citas del dia</span>
            </button>

            <header className="border-border/60 bg-background/85 border-b px-5 py-5 pr-16 sm:px-7">
              <span className="text-sage inline-flex items-center gap-2 text-xs font-medium tracking-[0.16em] uppercase">
                <CalendarCheck2 className="size-4" aria-hidden="true" />
                Citas del dia
              </span>
              <h2
                id="month-day-title"
                className="font-display mt-3 text-2xl leading-tight sm:text-3xl"
              >
                {formatAppointmentDate(selectedMonthDate)}
              </h2>
              <p className="text-muted-foreground mt-2 text-sm">
                {selectedMonthAppointments.length} cita
                {selectedMonthAppointments.length === 1 ? "" : "s"} en agenda.
              </p>
            </header>

            <div className="grid gap-3 px-5 py-5 sm:px-7">
              {selectedMonthAppointments.length > 0 ? (
                selectedMonthAppointments.map((appointment) => (
                  <button
                    key={appointment.id}
                    type="button"
                    className="border-border/60 bg-background/65 hover:bg-background/90 focus:ring-ring/40 grid gap-3 rounded-xl border p-4 text-left transition-colors focus:ring-2 focus:outline-none sm:grid-cols-[5rem_1fr_auto] sm:items-center"
                    onClick={() => {
                      setSelectedMonthDate(null);
                      onSelectAppointment(appointment);
                    }}
                  >
                    <span className="font-display text-xl tabular-nums">
                      {appointment.time}
                    </span>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">
                          {appointment.patientName}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                            getStatusTone(appointment.status),
                          )}
                        >
                          {formatStatus(appointment.status)}
                        </span>
                      </span>
                      <span className="text-muted-foreground mt-1 block text-sm">
                        {resolveTreatment(appointment.treatmentId)} ·{" "}
                        {resolveTreatmentDuration(appointment.treatmentId)} min
                      </span>
                      <span className="text-muted-foreground mt-1 block text-sm">
                        {resolveTherapist(appointment.therapistId)}
                      </span>
                    </span>
                    <span className="justify-self-start sm:justify-self-end">
                      <AppointmentSourceBadge appointment={appointment} />
                    </span>
                  </button>
                ))
              ) : (
                <p className="border-border/60 bg-background/65 text-muted-foreground rounded-xl border px-4 py-5 text-sm">
                  No hay citas en este dia.
                </p>
              )}

              <div className="border-border/60 flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setSelectedMonthDate(null)}
                >
                  Cerrar
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    onSelectSlot({
                      date: selectedMonthDate,
                      time: availableTimes[0]!,
                      therapistId:
                        selectedTherapist === "all"
                          ? undefined
                          : selectedTherapist,
                    });
                    setSelectedMonthDate(null);
                  }}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  Nueva cita este dia
                </Button>
              </div>
            </div>
          </article>
        </div>
      ) : null}
    </>
  );
}

function FreedSlotPanel({
  candidates,
  loading,
  slot,
  onDismiss,
  onPrepareMove,
}: {
  candidates: Appointment[];
  loading: boolean;
  slot: FreedSlot;
  onDismiss: () => void;
  onPrepareMove: (appointment: Appointment, slot: FreedSlot) => void;
}) {
  return (
    <section className="glass shadow-elegant border-sage/25 bg-sage/10 overflow-hidden rounded-xl border">
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="text-sage inline-flex items-center gap-2 text-xs font-medium tracking-[0.16em] uppercase">
            <Shuffle className="size-4" aria-hidden="true" />
            Hueco liberado
          </div>
          <h2 className="font-display mt-2 text-2xl leading-tight">
            {formatAppointmentDate(slot.date)} · {slot.time}
          </h2>
          <p className="text-muted-foreground mt-2 text-sm">
            Se ha liberado al mover o cancelar la cita de {slot.sourcePatient}.
            Elige manualmente a quién adelantar y confirma el nuevo hueco antes
            de enviar el aviso.
          </p>
        </div>
        <Button type="button" variant="ghost" onClick={onDismiss}>
          Cerrar
        </Button>
      </div>

      <div className="border-border/60 border-t px-5 py-4">
        {candidates.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {candidates.map((candidate) => (
              <article
                key={candidate.id}
                className="border-border/60 bg-background/70 rounded-lg border p-4"
              >
                <p className="font-medium">{candidate.patientName}</p>
                <p className="text-muted-foreground mt-1 text-sm">
                  Ahora: {formatAppointmentDate(candidate.date)} ·{" "}
                  {candidate.time}
                </p>
                <p className="text-muted-foreground mt-1 text-sm">
                  {resolveTreatment(candidate.treatmentId)} ·{" "}
                  {resolveTherapist(candidate.therapistId)}
                </p>
                <Button
                  type="button"
                  className="mt-4 w-full"
                  disabled={loading}
                  onClick={() => onPrepareMove(candidate, slot)}
                >
                  Elegir hueco
                </Button>
              </article>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">
            No hay pacientes de este profesional marcados para adelantar.
          </p>
        )}
      </div>
    </section>
  );
}

function EmailLogModal({
  demo,
  emails,
  onClose,
  onRetry,
  retrying,
}: {
  demo: boolean;
  emails: AgendaEmail[];
  onClose: () => void;
  onRetry: (email: AgendaEmail) => void;
  retrying: boolean;
}) {
  const dialog = useAgendaDialog(onClose);

  return (
    <div
      className="modal-backdrop bg-charcoal/70 fixed inset-0 z-50 flex items-end justify-center px-3 py-3 backdrop-blur-sm sm:items-center sm:px-4 sm:py-6"
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-labelledby="email-log-title"
    >
      <article className="modal-panel glass shadow-elegant border-border/60 relative max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl overflow-y-auto rounded-2xl border">
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground hover:bg-background/70 absolute top-4 right-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors"
          onClick={onClose}
        >
          <X className="size-5" aria-hidden="true" />
          <span className="sr-only">Cerrar historial de emails</span>
        </button>

        <header className="border-border/60 bg-background/85 border-b px-5 py-5 pr-16 sm:px-7">
          <span className="text-sage inline-flex items-center gap-2 text-xs font-medium tracking-[0.16em] uppercase">
            <Mail className="size-4" aria-hidden="true" />
            Comunicaciones
          </span>
          <h2
            id="email-log-title"
            className="font-display mt-3 text-2xl leading-tight sm:text-3xl"
          >
            {demo ? "Correo de ejemplo" : "Historial de correos"}
          </h2>
          <p className="text-muted-foreground mt-2 text-sm">
            {demo
              ? "Los mensajes de esta demo se muestran aquí como ejemplo."
              : "Estado de los avisos generados durante esta sesión."}
          </p>
        </header>

        <div className="px-5 py-5 sm:px-7">
          <EmailLog
            emails={emails}
            preview={demo}
            onRetry={(id) => {
              const email = emails.find((item) => item.id === id);
              if (email) onRetry(email);
            }}
            retrying={retrying}
            className="border-0 bg-transparent shadow-none"
          />
        </div>
      </article>
    </div>
  );
}

async function sendEmail(
  type: EmailEventType,
  appointment: Appointment,
  headers: Record<string, string>,
): Promise<AgendaEmail> {
  const response = await fetch("/api/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ type, appointment }),
  }).catch(() => null);
  const payload = (await response
    ?.json()
    .catch(() => null)) as EmailPayload | null;

  return {
    id: payload?.id ?? `${type}-${appointment.id}-${Date.now()}`,
    appointmentId: appointment.id,
    type,
    recipient: payload?.recipient ?? appointment.patientEmail,
    subject: payload?.email?.subject ?? "Correo de cita",
    body: payload?.email?.body ?? "",
    html: payload?.email?.html,
    status: payload?.status ?? "failed",
    createdAt: payload?.createdAt ?? new Date().toISOString(),
  };
}

export function DoctorAgenda({
  demo = false,
  targetAppointmentId,
}: { demo?: boolean; targetAppointmentId?: string } = {}) {
  const [pin, setPin] = useState("");
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [authorized, setAuthorized] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [dayFilter, setDayFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [therapistFilter, setTherapistFilter] =
    useState<TherapistFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [calendarView, setCalendarView] = useState<CalendarView>("week");
  const [mobilePanel, setMobilePanel] =
    useState<MobileWorkspacePanel>("agenda");
  const [selectedAppointment, setSelectedAppointment] =
    useState<Appointment | null>(null);
  const [editingAppointment, setEditingAppointment] =
    useState<Appointment | null>(null);
  const [editingPreset, setEditingPreset] =
    useState<AppointmentEditPreset | null>(null);
  const [emails, setEmails] = useState<AgendaEmail[]>([]);
  const [notifyPending, setNotifyPending] = useState(false);
  const targetOpened = useRef(false);
  const [showEmailLog, setShowEmailLog] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(min-width: 1024px)");
    const previousBodyOverflow = document.body.style.overflowY;
    const previousHtmlOverflow = document.documentElement.style.overflowY;

    function syncOverflow() {
      const value = mediaQuery.matches ? "hidden" : "";
      document.body.style.overflowY = value;
      document.documentElement.style.overflowY = value;
    }

    syncOverflow();
    mediaQuery.addEventListener("change", syncOverflow);

    return () => {
      mediaQuery.removeEventListener("change", syncOverflow);
      document.body.style.overflowY = previousBodyOverflow;
      document.documentElement.style.overflowY = previousHtmlOverflow;
    };
  }, []);
  const [selectedSlot, setSelectedSlot] = useState<FreeSlot | null>(null);
  const [freedSlot, setFreedSlot] = useState<FreedSlot | null>(null);
  const [actionMessage, setActionMessage] = useState("");

  async function sendNotice(
    type: EmailEventType,
    appointment: Appointment,
    previousId?: string,
  ) {
    setNotifyPending(true);
    try {
      const email = await sendEmail(
        type,
        appointment,
        agendaHeaders(demo, pin),
      );
      setEmails((current) =>
        [
          email,
          ...current.filter(
            (item) => item.id !== previousId && item.id !== email.id,
          ),
        ].slice(0, 8),
      );
      if (email.status === "failed") {
        setActionMessage(
          "La cita se ha guardado. El aviso ha fallado y se puede reintentar desde Correos.",
        );
      }
      return email.status;
    } finally {
      setNotifyPending(false);
    }
  }

  async function retryEmail(email: AgendaEmail) {
    const appointment = appointments.find(
      (item) => item.id === email.appointmentId,
    );
    if (!appointment) {
      setError("Esta cita ya no está disponible en la agenda.");
      return;
    }
    await sendNotice(email.type, appointment, email.id);
  }

  const confirmedCount = useMemo(
    () =>
      countByStatus(appointments, "confirmed") +
      countByStatus(appointments, "patient_confirmed"),
    [appointments],
  );
  const pendingCount = useMemo(
    () => countByStatus(appointments, "pending"),
    [appointments],
  );
  const cancelledCount = useMemo(
    () => countByStatus(appointments, "cancelled"),
    [appointments],
  );
  const waitingCount = useMemo(
    () =>
      countByStatus(appointments, "awaiting_response") +
      countByStatus(appointments, "reschedule_proposed"),
    [appointments],
  );
  const waitlistCount = useMemo(
    () =>
      appointments.filter(
        (appointment) =>
          appointment.wantsEarlier && appointment.status !== "cancelled",
      ).length,
    [appointments],
  );
  const blockCount = useMemo(
    () => countByStatus(appointments, "blocked"),
    [appointments],
  );
  const agendaDays = useMemo(
    () =>
      Array.from(new Set(appointments.map((appointment) => appointment.date))),
    [appointments],
  );
  const filteredAppointments = useMemo(() => {
    const normalizedQuery = normalizeSearchText(searchQuery.trim());

    return appointments.filter((appointment) => {
      const matchesDay = dayFilter === "all" || appointment.date === dayFilter;
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "waitlist"
          ? appointment.wantsEarlier && appointment.status !== "cancelled"
          : appointment.status === statusFilter);
      const matchesTherapist =
        therapistFilter === "all" ||
        appointment.therapistId === therapistFilter;
      const searchableText = normalizeSearchText(
        [
          appointment.patientName,
          appointment.patientEmail,
          appointment.patientPhone,
          appointment.notes ?? "",
          resolveTreatment(appointment.treatmentId),
          resolveTherapist(appointment.therapistId),
          formatStatus(appointment.status),
        ].join(" "),
      );
      const matchesSearch =
        !normalizedQuery || searchableText.includes(normalizedQuery);

      return matchesDay && matchesStatus && matchesTherapist && matchesSearch;
    });
  }, [appointments, dayFilter, searchQuery, statusFilter, therapistFilter]);
  const waitlistCandidates = useMemo(() => {
    if (!freedSlot) {
      return [];
    }

    return appointments.filter(
      (appointment) =>
        appointment.status !== "cancelled" &&
        appointment.wantsEarlier &&
        appointment.therapistId === freedSlot.therapistId &&
        appointment.id !== freedSlot.sourceAppointmentId &&
        isAfterSlot(appointment, freedSlot),
    );
  }, [appointments, freedSlot]);
  const nextAppointment = useMemo(
    () =>
      appointments.find(
        (appointment) =>
          appointment.status === "confirmed" ||
          appointment.status === "patient_confirmed",
      ) ?? null,
    [appointments],
  );

  const loadAgenda = useCallback(
    async (nextPin: string) => {
      setLoading(true);
      setError("");

      try {
        const response = await fetch("/api/appointments", {
          headers: agendaHeaders(demo, nextPin),
          cache: "no-store",
        });

        if (!response.ok) {
          setAuthorized(false);
          setError(
            demo
              ? "No se pudo abrir la agenda de prueba."
              : "No se pudo acceder al panel de recepción.",
          );
          return;
        }

        const payload = (await response.json()) as AppointmentsPayload;
        setAppointments(sortAppointments(payload.appointments));
        setAuthorized(true);
        if (demo) {
          const history = await fetch("/api/email", {
            headers: agendaHeaders(true, ""),
          }).catch(() => null);
          if (history?.ok) {
            const result = (await history.json()) as { emails: AgendaEmail[] };
            if (Array.isArray(result.emails)) setEmails(result.emails);
          }
        }

        if (targetAppointmentId && !targetOpened.current) {
          targetOpened.current = true;
          const target = payload.appointments.find(
            (item) => item.id === targetAppointmentId,
          );
          if (target) {
            setSelectedAppointment(target);
            setDayFilter(target.date);
          } else {
            setError("No se encontró esa solicitud en tu agenda de prueba.");
          }
        }
      } catch {
        setError(
          "No se pudo cargar la agenda. Comprueba tu conexión e inténtalo de nuevo.",
        );
      } finally {
        setLoading(false);
      }
    },
    [demo, targetAppointmentId],
  );

  useEffect(() => {
    if (!demo) return;
    const pending = window.setTimeout(() => void loadAgenda(""), 0);
    return () => window.clearTimeout(pending);
  }, [demo, loadAgenda]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await loadAgenda(pin);
  }

  async function patchAgenda(body: object) {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/appointments", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...agendaHeaders(demo, pin),
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        setError(
          response.status === 409
            ? "Ese hueco ya no está disponible. Actualiza la agenda y elige otra hora."
            : "No se pudo actualizar la agenda.",
        );
        return null;
      }

      const payload = (await response.json()) as AppointmentsPayload;
      const nextAppointments = sortAppointments(payload.appointments);
      setAppointments(nextAppointments);
      setDayFilter((currentDay) =>
        currentDay === "all" ||
        nextAppointments.some((appointment) => appointment.date === currentDay)
          ? currentDay
          : "all",
      );
      return nextAppointments;
    } catch {
      setError(
        "No se pudo comprobar el cambio. Actualiza la agenda antes de intentarlo de nuevo.",
      );
      return null;
    } finally {
      setLoading(false);
    }
  }

  async function resetDemo() {
    const reset = await patchAgenda({ action: "reset" });
    if (!reset) return;
    setSelectedAppointment(null);
    setSelectedSlot(null);
    setEditingAppointment(null);
    setFreedSlot(null);
    setDayFilter("all");
    setEmails([]);
    setActionMessage("Tu agenda de prueba se ha reiniciado.");
  }

  function markFreedSlot(appointment: Appointment) {
    setFreedSlot({
      date: appointment.date,
      time: appointment.time,
      therapistId: appointment.therapistId,
      sourceAppointmentId: appointment.id,
      sourcePatient: appointment.patientName,
    });
  }

  async function handleCancel(appointment: Appointment) {
    const updated = await patchAgenda({
      action: "cancel",
      appointmentId: appointment.id,
    });
    const cancelled = updated?.find((item) => item.id === appointment.id);

    if (cancelled) {
      setSelectedAppointment(null);
      markFreedSlot(appointment);
      setActionMessage(
        appointment.status === "blocked"
          ? "Bloqueo liberado. El hueco vuelve a estar disponible."
          : "Cita cancelada. El hueco queda libre para recolocar pacientes.",
      );
    }

    if (cancelled && appointment.status !== "blocked") {
      await sendNotice("cancellation", cancelled);
    }
  }

  async function handleConfirm(appointment: Appointment) {
    const updated = await patchAgenda({
      action: "confirm",
      appointmentId: appointment.id,
    });
    const confirmed = updated?.find((item) => item.id === appointment.id);

    if (confirmed) {
      setSelectedAppointment(confirmed);
      setActionMessage("Cita confirmada.");
      await sendNotice("confirmation", confirmed);
    }
  }

  async function handleMoveToSlot(appointment: Appointment, slot: FreeSlot) {
    if (appointment.status === "cancelled") {
      return;
    }

    const updated = await patchAgenda({
      action: "move",
      appointmentId: appointment.id,
      slot: {
        date: slot.date,
        time: slot.time,
        therapistId: appointment.therapistId,
        treatmentId: appointment.treatmentId,
      },
    });
    const moved = updated?.find((item) => item.id === appointment.id);

    if (moved) {
      setSelectedAppointment(null);
      markFreedSlot(appointment);
      setActionMessage("Cita movida.");
      await sendNotice("modification", moved);
    }
  }

  async function handleEditAppointment(
    appointment: Appointment,
    changes: Pick<
      Appointment,
      "date" | "time" | "therapistId" | "treatmentId" | "notes" | "wantsEarlier"
    >,
  ) {
    const updated = await patchAgenda({
      action: "move",
      appointmentId: appointment.id,
      slot: changes,
    });
    const moved = updated?.find((item) => item.id === appointment.id);

    if (moved) {
      setEditingPreset(null);
      setEditingAppointment(null);
      if (didAppointmentFreeSlot(appointment, moved)) {
        setSelectedAppointment(null);
        markFreedSlot(appointment);
      } else {
        setSelectedAppointment(moved);
      }
      setActionMessage("Cambios guardados.");
      await sendNotice("modification", moved);
    }
  }

  async function handleCreateAppointment(values: AppointmentFormValues) {
    const updated = await patchAgenda({
      action: "create_manual",
      appointment: values,
    });
    const created = updated?.find(
      (appointment) =>
        appointment.patientEmail === values.patientEmail &&
        appointment.date === values.date &&
        appointment.time === values.time &&
        appointment.therapistId === values.therapistId,
    );

    if (created) {
      setSelectedSlot(null);
      setSelectedAppointment(created);
      setActionMessage("Cita creada manualmente.");
      await sendNotice("confirmation", created);
    }
  }

  async function handleCreateBlock(
    slot: Pick<Appointment, "date" | "time" | "therapistId" | "notes">,
  ) {
    const updated = await patchAgenda({
      action: "create_block",
      slot,
    });
    const block = updated?.find(
      (appointment) =>
        appointment.status === "blocked" &&
        appointment.date === slot.date &&
        appointment.time === slot.time &&
        appointment.therapistId === slot.therapistId,
    );

    if (block) {
      setSelectedSlot(null);
      setSelectedAppointment(block);
      setActionMessage("Hueco bloqueado. Ya no aparece como disponible.");
    }
  }

  function getStatusMessage(status: AppointmentStatus) {
    if (status === "awaiting_response") {
      return "Marcada como respuesta pendiente.";
    }

    if (status === "confirmed") {
      return "Marcada como respondida.";
    }

    if (status === "no_show") {
      return "Marcada como no presentado.";
    }

    return `Estado actualizado: ${formatStatus(status)}.`;
  }

  async function handleStatusChange(
    appointment: Appointment,
    status: AppointmentStatus,
  ) {
    const updated = await patchAgenda({
      action: "set_status",
      appointmentId: appointment.id,
      status,
    });
    const changed = updated?.find((item) => item.id === appointment.id);

    if (changed) {
      setSelectedAppointment(changed);
      setActionMessage(getStatusMessage(status));
    }
    return changed;
  }

  async function handleSendReminder(appointment: Appointment) {
    const changed = await handleStatusChange(appointment, "awaiting_response");
    if (changed) await sendNotice("reminder", changed);
  }

  function handlePrepareCandidateMove(
    appointment: Appointment,
    slot: FreedSlot,
  ) {
    setSelectedAppointment(null);
    setSelectedSlot(null);
    setEditingAppointment(appointment);
    setEditingPreset({
      date: slot.date,
      time: slot.time,
      therapistId: slot.therapistId,
      notes:
        `Adelantar desde lista de espera. ${appointment.notes ?? ""}`.trim(),
      wantsEarlier: false,
      reason:
        "Hueco sugerido por cancelacion. Revisa dia, hora y profesional antes de guardar.",
    });
  }

  return (
    <main className="bg-background text-foreground min-h-screen px-3 py-4 sm:px-5 lg:h-screen lg:overflow-hidden lg:px-8 lg:py-3">
      <div className="mx-auto flex min-h-[calc(100svh-2rem)] max-w-[1760px] flex-col lg:h-full lg:min-h-0">
        <Link
          href="/"
          className="text-muted-foreground hover:text-foreground mb-4 inline-flex items-center gap-2 text-sm transition-colors lg:hidden"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Volver a la web pública
        </Link>

        <header className="mb-4 flex flex-col gap-3 lg:mb-1 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="text-sage text-xs tracking-[0.18em] uppercase lg:hidden">
              {demo ? "Demo con datos ficticios" : "Recepción privada"}
            </span>
            <h1 className="font-display mt-1 text-2xl leading-tight sm:mt-2 sm:text-3xl lg:m-0 lg:text-2xl">
              {demo ? "Recepción de demostración" : "Panel de recepción"}
            </h1>
          </div>
          <Link
            href="/"
            className="text-muted-foreground hover:text-foreground hidden items-center gap-1.5 text-xs transition-colors lg:inline-flex"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Volver a la web publica
          </Link>
        </header>

        {demo && authorized ? (
          <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
            <Button
              type="button"
              variant="ghost"
              disabled={loading || notifyPending}
              onClick={() => void resetDemo()}
            >
              Reiniciar mi demo
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setShowEmailLog(true)}
            >
              Correos de ejemplo
            </Button>
            {!selectedAppointment && actionMessage ? (
              <p role="status">{actionMessage}</p>
            ) : null}
          </div>
        ) : null}

        {demo && !authorized ? (
          <section aria-busy={loading}>
            {error ? (
              <>
                <p role="alert">{error}</p>
                <Button type="button" onClick={() => void loadAgenda("")}>
                  Reintentar
                </Button>
              </>
            ) : (
              <p role="status">Abriendo tu agenda de prueba…</p>
            )}
          </section>
        ) : !authorized ? (
          <section className="glass shadow-elegant border-border/60 max-w-md rounded-xl border p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="bg-sage/15 flex h-10 w-10 items-center justify-center rounded-md">
                <LockKeyhole className="text-sage h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-semibold">Acceso privado</h2>
                <p className="text-muted-foreground text-sm">
                  Introduce el PIN de recepcion.
                </p>
              </div>
            </div>
            <form className="space-y-4" onSubmit={handleLogin}>
              <label className="block">
                <span className="mb-2 block text-sm font-medium">PIN</span>
                <input
                  className="border-border bg-background focus:ring-ring/40 w-full rounded-lg border px-3 py-2 text-base outline-none focus:ring-2 sm:text-sm"
                  value={pin}
                  onChange={(event) => setPin(event.target.value)}
                  type="password"
                  inputMode="numeric"
                />
              </label>
              {error ? (
                <p className="text-clay text-sm" role="alert">
                  {error}
                </p>
              ) : null}
              <Button
                type="submit"
                className="w-full sm:w-auto"
                disabled={loading}
              >
                {loading ? "Comprobando..." : "Entrar"}
              </Button>
            </form>
          </section>
        ) : (
          <section className="reception-workspace grid flex-1 content-start items-start gap-4 lg:h-full lg:min-h-0 lg:grid-cols-[300px_minmax(0,1fr)] lg:content-stretch lg:items-stretch xl:grid-cols-[320px_minmax(0,1fr)]">
            {error ? (
              <p className="text-clay text-sm lg:col-span-2" role="alert">
                {error}
              </p>
            ) : null}
            <nav
              className="glass shadow-elegant border-border/60 sticky top-2 z-20 grid h-12 grid-cols-3 items-center rounded-xl border p-1 lg:hidden"
              aria-label="Vista del panel de recepcion"
            >
              {[
                {
                  label: "Agenda",
                  value: "agenda",
                  count: filteredAppointments.length,
                },
                {
                  label: "Pendientes",
                  value: "inbox",
                  count: pendingCount + waitingCount,
                },
                { label: "Filtros", value: "filters", count: null },
              ].map((item) => (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={mobilePanel === item.value}
                  className={cn(
                    "flex h-10 flex-col items-center justify-center rounded-lg px-2 text-center text-xs font-semibold transition-colors",
                    mobilePanel === item.value
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-background/70 hover:text-foreground",
                  )}
                  onClick={() =>
                    setMobilePanel(item.value as MobileWorkspacePanel)
                  }
                >
                  <span className="block">{item.label}</span>
                  {item.count !== null ? (
                    <span className="block text-[10px] font-medium opacity-75">
                      {item.count}
                    </span>
                  ) : null}
                </button>
              ))}
            </nav>
            <aside
              className={cn(
                "glass shadow-elegant border-border/60 rounded-xl border lg:min-h-0 lg:overflow-hidden",
                mobilePanel !== "inbox" && "hidden lg:block",
              )}
            >
              <div className="flex h-full flex-col">
                <div className="flex flex-col gap-2 p-3">
                  <div className="flex flex-col gap-2">
                    <div>
                      <div className="text-muted-foreground inline-flex items-center gap-2 text-xs font-medium tracking-[0.16em] uppercase">
                        <CalendarClock className="size-4" aria-hidden="true" />
                        Vista operativa
                      </div>
                      <h2 className="sr-only">Cuadro de citas</h2>
                    </div>
                    <div className="hidden">
                      <span className="text-muted-foreground block text-[11px] tracking-[0.12em] uppercase">
                        Proxima visita
                      </span>
                      <span className="font-medium tabular-nums">
                        {nextAppointment
                          ? `${formatAppointmentDate(nextAppointment.date)} · ${nextAppointment.time}`
                          : "Sin citas activas"}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      className="h-9 justify-center"
                      disabled={loading}
                      onClick={() =>
                        setSelectedSlot({
                          date:
                            dayFilter === "all"
                              ? getBookingDates()[0]!
                              : dayFilter,
                          time: availableTimes[0]!,
                          therapistId:
                            therapistFilter === "all"
                              ? undefined
                              : therapistFilter,
                        })
                      }
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      Nueva cita
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="border-border/70 bg-background/60 h-9 justify-center border"
                      disabled={loading}
                      onClick={() => loadAgenda(pin)}
                    >
                      Actualizar
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="border-border/70 bg-background/60 col-span-2 h-9 justify-center border"
                      onClick={() => setShowEmailLog(true)}
                    >
                      <Mail className="size-4" aria-hidden="true" />
                      {demo ? "Correos de ejemplo" : "Correos"}
                      {emails.length > 0 ? (
                        <span className="bg-sage/15 text-sage ml-1 rounded-full px-2 py-0.5 text-[11px] font-semibold">
                          {emails.length}
                        </span>
                      ) : null}
                    </Button>
                  </div>

                  <div className="border-border/60 bg-background/50 overflow-hidden rounded-lg border">
                    <div className="border-border/60 flex items-center justify-between border-b px-3 py-2">
                      <span className="text-muted-foreground text-xs font-medium tracking-[0.14em] uppercase">
                        Tareas
                      </span>
                      <span className="text-muted-foreground text-xs tabular-nums">
                        {filteredAppointments.length}/{appointments.length}
                      </span>
                    </div>
                    <div className="divide-border/50 divide-y">
                      <button
                        type="button"
                        className={cn(
                          "hover:bg-background/80 grid w-full grid-cols-[1fr_auto] items-center gap-3 px-3 py-2 text-left transition-colors",
                          statusFilter === "all" &&
                            "bg-primary/10 text-primary",
                        )}
                        onClick={() => {
                          setStatusFilter("all");
                          setMobilePanel("agenda");
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <CalendarClock
                            className="size-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">
                              Ver todas
                            </span>
                            <span className="text-muted-foreground block truncate text-xs">
                              Quitar filtros de estado
                            </span>
                          </span>
                        </span>
                        <span className="font-display text-xl tabular-nums">
                          {appointments.length}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="hover:bg-clinical/10 grid w-full grid-cols-[1fr_auto] items-center gap-3 px-3 py-2 text-left transition-colors"
                        onClick={() => {
                          setStatusFilter("pending");
                          setMobilePanel("agenda");
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <CalendarCheck2
                            className="text-clinical size-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">
                              Pendientes
                            </span>
                            <span className="text-muted-foreground block truncate text-xs">
                              Solicitudes por revisar
                            </span>
                          </span>
                        </span>
                        <span className="text-clinical font-display text-xl tabular-nums">
                          {pendingCount}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="grid w-full grid-cols-[1fr_auto] items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-amber-500/10"
                        onClick={() => {
                          setStatusFilter("awaiting_response");
                          setMobilePanel("agenda");
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Mail
                            className="size-4 shrink-0 text-amber-700"
                            aria-hidden="true"
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">
                              Respuesta pendiente
                            </span>
                            <span className="text-muted-foreground block truncate text-xs">
                              Avisos enviados
                            </span>
                          </span>
                        </span>
                        <span className="font-display text-xl text-amber-700 tabular-nums">
                          {waitingCount}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="hover:bg-sage/10 grid w-full grid-cols-[1fr_auto] items-center gap-3 px-3 py-2 text-left transition-colors"
                        onClick={() => {
                          setStatusFilter("confirmed");
                          setMobilePanel("agenda");
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <CheckCircle2
                            className="text-sage size-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">
                              Confirmadas
                            </span>
                            <span className="text-muted-foreground block truncate text-xs">
                              Agenda ocupada
                            </span>
                          </span>
                        </span>
                        <span className="text-sage font-display text-xl tabular-nums">
                          {confirmedCount}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="hover:bg-sage/10 grid w-full grid-cols-[1fr_auto] items-center gap-3 px-3 py-2 text-left transition-colors"
                        onClick={() => {
                          setStatusFilter("waitlist");
                          setMobilePanel("agenda");
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Shuffle
                            className="text-sage size-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">
                              Lista de espera
                            </span>
                            <span className="text-muted-foreground block truncate text-xs">
                              Quieren venir antes
                            </span>
                          </span>
                        </span>
                        <span className="text-sage font-display text-xl tabular-nums">
                          {waitlistCount}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="grid w-full grid-cols-[1fr_auto] items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-red-600/10"
                        onClick={() => {
                          setStatusFilter("cancelled");
                          setMobilePanel("agenda");
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <XCircle
                            className="size-4 shrink-0 text-red-700"
                            aria-hidden="true"
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">
                              Canceladas
                            </span>
                            <span className="text-muted-foreground block truncate text-xs">
                              Huecos liberados
                            </span>
                          </span>
                        </span>
                        <span className="font-display text-xl text-red-800 tabular-nums">
                          {cancelledCount}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="grid w-full grid-cols-[1fr_auto] items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-amber-500/10"
                        onClick={() => {
                          setStatusFilter("blocked");
                          setMobilePanel("agenda");
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <XCircle
                            className="size-4 shrink-0 text-amber-700"
                            aria-hidden="true"
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">
                              Bloqueos
                            </span>
                            <span className="text-muted-foreground block truncate text-xs">
                              No disponibles
                            </span>
                          </span>
                        </span>
                        <span className="font-display text-xl text-amber-700 tabular-nums">
                          {blockCount}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="hidden flex-1 lg:block" />
              </div>
            </aside>

            <div
              className={cn(
                "flex min-h-0 min-w-0 flex-col gap-4 lg:h-full",
                mobilePanel === "inbox" && "hidden lg:flex",
              )}
            >
              {freedSlot ? (
                <FreedSlotPanel
                  candidates={waitlistCandidates}
                  loading={loading}
                  slot={freedSlot}
                  onDismiss={() => setFreedSlot(null)}
                  onPrepareMove={handlePrepareCandidateMove}
                />
              ) : null}

              <section
                className={cn(
                  "glass shadow-elegant border-border/60 shrink-0 rounded-xl border p-3 lg:p-2",
                  mobilePanel !== "filters" && "hidden lg:block",
                )}
              >
                <div className="grid gap-3 lg:grid-cols-[minmax(180px,1fr)_repeat(3,minmax(120px,0.6fr))] lg:items-end lg:gap-2 xl:grid-cols-[minmax(220px,1fr)_150px_190px_150px_auto] 2xl:grid-cols-[minmax(260px,1.1fr)_180px_220px_180px_auto]">
                  <label className="flex flex-col gap-1.5 text-xs font-medium lg:gap-1 lg:text-[11px]">
                    Buscar
                    <div className="border-input bg-background focus-within:ring-ring/40 flex h-9 items-center gap-2 rounded-md border px-3 text-sm transition-shadow focus-within:ring-2 lg:h-8 lg:px-2 lg:text-xs">
                      <Search
                        className="text-muted-foreground size-4 shrink-0"
                        aria-hidden="true"
                      />
                      <input
                        className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent outline-none"
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                        placeholder="Paciente, email o tratamiento"
                      />
                      {searchQuery ? (
                        <button
                          type="button"
                          className="text-muted-foreground hover:text-foreground"
                          onClick={() => setSearchQuery("")}
                        >
                          <X className="size-4" aria-hidden="true" />
                          <span className="sr-only">Limpiar busqueda</span>
                        </button>
                      ) : null}
                    </div>
                  </label>

                  <label className="flex flex-col gap-1.5 text-xs font-medium lg:gap-1 lg:text-[11px]">
                    Dia
                    <select
                      className="border-input bg-background focus:ring-ring/40 h-9 rounded-md border px-3 text-sm outline-none focus:ring-2 lg:h-8 lg:px-2 lg:text-xs"
                      value={dayFilter}
                      onChange={(event) => setDayFilter(event.target.value)}
                    >
                      <option value="all">Todos los dias</option>
                      {agendaDays.map((day) => (
                        <option key={day} value={day}>
                          {formatAppointmentDate(day)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1.5 text-xs font-medium lg:gap-1 lg:text-[11px]">
                    Profesional
                    <select
                      className="border-input bg-background focus:ring-ring/40 h-9 rounded-md border px-3 text-sm outline-none focus:ring-2 lg:h-8 lg:px-2 lg:text-xs"
                      value={therapistFilter}
                      onChange={(event) =>
                        setTherapistFilter(event.target.value)
                      }
                    >
                      <option value="all">Todos los profesionales</option>
                      {therapists.map((therapist) => (
                        <option key={therapist.id} value={therapist.id}>
                          {therapist.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1.5 text-xs font-medium lg:gap-1 lg:text-[11px]">
                    Estado
                    <select
                      className="border-input bg-background focus:ring-ring/40 h-9 rounded-md border px-3 text-sm outline-none focus:ring-2 lg:h-8 lg:px-2 lg:text-xs"
                      value={statusFilter}
                      onChange={(event) =>
                        setStatusFilter(event.target.value as StatusFilter)
                      }
                    >
                      {statusOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="border-border/60 bg-background/55 rounded-md border px-3 py-2 text-sm lg:hidden lg:px-2 lg:py-1 lg:text-right lg:text-xs xl:block">
                    <span className="text-muted-foreground block text-[11px] tracking-[0.12em] uppercase">
                      Mostrando
                    </span>
                    <strong className="font-display text-xl font-normal tabular-nums lg:text-base">
                      {filteredAppointments.length}
                    </strong>{" "}
                    de {appointments.length}
                  </div>
                  <Button
                    type="button"
                    className="h-10 justify-center lg:hidden"
                    onClick={() => setMobilePanel("agenda")}
                  >
                    Ver agenda
                  </Button>
                </div>
              </section>

              <div
                className={cn(
                  "flex min-h-0 flex-1",
                  mobilePanel !== "agenda" && "hidden lg:flex",
                )}
              >
                <AppointmentCalendar
                  appointments={filteredAppointments}
                  view={calendarView}
                  selectedDay={dayFilter}
                  selectedTherapist={therapistFilter}
                  onSelectedDayChange={setDayFilter}
                  onViewChange={setCalendarView}
                  onMoveToSlot={handleMoveToSlot}
                  onSelectAppointment={(appointment) => {
                    setSelectedSlot(null);
                    setEditingPreset(null);
                    setEditingAppointment(null);
                    setActionMessage("");
                    setSelectedAppointment(appointment);
                  }}
                  onSelectSlot={(slot) => {
                    setSelectedAppointment(null);
                    setEditingPreset(null);
                    setEditingAppointment(null);
                    setActionMessage("");
                    setSelectedSlot(slot);
                  }}
                />
              </div>
            </div>

            {selectedAppointment && !showEmailLog ? (
              <AppointmentDetailModal
                appointment={selectedAppointment}
                loading={loading}
                onClose={() => setSelectedAppointment(null)}
                onConfirm={handleConfirm}
                onCancel={handleCancel}
                onEdit={(appointment) => {
                  setSelectedAppointment(null);
                  setEditingPreset(null);
                  setEditingAppointment(appointment);
                }}
                onSendReminder={handleSendReminder}
                onStatusChange={handleStatusChange}
                statusMessage={actionMessage}
                onShowEmail={
                  demo &&
                  emails.some(
                    (email) => email.appointmentId === selectedAppointment.id,
                  )
                    ? () => setShowEmailLog(true)
                    : undefined
                }
              />
            ) : null}

            {showEmailLog ? (
              <EmailLogModal
                demo={demo}
                emails={emails}
                onRetry={retryEmail}
                retrying={notifyPending}
                onClose={() => setShowEmailLog(false)}
              />
            ) : null}

            {editingAppointment ? (
              <AppointmentEditModal
                key={`${editingAppointment.id}-${editingPreset?.date ?? "manual"}-${editingPreset?.time ?? ""}`}
                appointment={editingAppointment}
                preset={editingPreset}
                loading={loading}
                onClose={() => {
                  setEditingPreset(null);
                  setEditingAppointment(null);
                }}
                onSave={handleEditAppointment}
              />
            ) : null}

            {selectedSlot ? (
              <FreeSlotModal
                loading={loading}
                slot={selectedSlot}
                onClose={() => setSelectedSlot(null)}
                onCreate={handleCreateAppointment}
                onCreateBlock={handleCreateBlock}
              />
            ) : null}
          </section>
        )}
      </div>
    </main>
  );
}
