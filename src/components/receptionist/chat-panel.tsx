"use client";

import { Check, Clock3, Send, Sparkles, X } from "lucide-react";
import { useEffect, useRef, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { therapists } from "@/lib/receptionist/demo-data";
import type {
  AppointmentSlot,
  ChatMessage,
  PatientDetails,
  PatientVerification,
} from "@/lib/receptionist/types";
import { cn } from "@/lib/utils";

type ChatPanelProps = {
  messages: ChatMessage[];
  pending: boolean;
  proposedSlots: AppointmentSlot[];
  selectedSlot: AppointmentSlot | null;
  manageOperation?: "cancel" | "modify" | null;
  managePending?: boolean;
  bookingPending: boolean;
  className?: string;
  actions: ReactNode;
  checkingAvailability: boolean;
  demo: boolean;
  bookingDetails: PatientDetails | null;
  draft: string;
  onDraftChange: (draft: string) => void;
  onClose: () => void;
  onSubmit: (message: string) => void;
  onSelectSlot: (slot: AppointmentSlot) => void;
  onConfirmBooking: (details: PatientDetails) => void;
  onVerifyManagedAppointment?: (details: PatientVerification) => void;
};

const demoPatient: PatientDetails = {
  patientName: "Alba Demo",
  patientEmail: "alba@example.test",
  patientPhone: "600000001",
};

function fillDemoPatient(button: HTMLButtonElement) {
  const form = button.form;
  for (const [field, value] of Object.entries(demoPatient)) {
    const input = form?.elements.namedItem(field);
    if (input instanceof HTMLInputElement) input.value = value;
  }
}

function describeSlot(slot: AppointmentSlot) {
  const date = new Intl.DateTimeFormat("es-ES", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${slot.date}T12:00:00Z`));
  const therapist = therapists.find(({ id }) => id === slot.therapistId);
  return [`${date}, ${slot.time}`, therapist?.name].filter(Boolean).join(" · ");
}

export function ChatPanel({
  messages,
  pending,
  proposedSlots,
  selectedSlot,
  manageOperation = null,
  managePending = false,
  bookingPending,
  className,
  actions,
  checkingAvailability,
  demo,
  bookingDetails,
  draft,
  onDraftChange,
  onClose,
  onSubmit,
  onSelectSlot,
  onConfirmBooking,
  onVerifyManagedAppointment,
}: ChatPanelProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof bottomRef.current?.scrollIntoView !== "function") {
      return;
    }

    bottomRef.current.scrollIntoView({ block: "nearest" });
  }, [
    messages,
    pending,
    proposedSlots.length,
    selectedSlot,
    bookingPending,
    manageOperation,
    managePending,
  ]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();

    if (!message) {
      return;
    }

    onDraftChange("");
    onSubmit(message);
  }

  function handleBookingSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const patientName = String(formData.get("patientName") ?? "").trim();
    const patientEmail = String(formData.get("patientEmail") ?? "").trim();
    const patientPhone = String(formData.get("patientPhone") ?? "").trim();

    if (!patientName || !patientEmail || !patientPhone) {
      return;
    }

    onConfirmBooking({ patientName, patientEmail, patientPhone });
  }

  function handleManageSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const patientEmail = String(formData.get("patientEmail") ?? "").trim();
    const patientPhone = String(formData.get("patientPhone") ?? "").trim();

    if (!patientEmail || !patientPhone || !onVerifyManagedAppointment) {
      return;
    }

    onVerifyManagedAppointment({ patientEmail, patientPhone });
  }

  return (
    <section
      className={cn(
        "chat-panel-motion glass shadow-elegant border-border/60 flex w-full flex-col overflow-hidden rounded-xl border",
        "modal-panel h-[min(68dvh,600px)] max-h-[calc(var(--chat-viewport-height,100dvh)-0.75rem)] max-w-4xl sm:h-auto sm:max-h-[calc(100svh-3rem)]",
        className,
      )}
    >
      <header className="chat-panel-header border-border/50 flex items-center gap-3 border-b px-4 py-3 sm:px-5 sm:py-4">
        <div className="relative">
          <div className="bg-sage flex h-8 w-8 items-center justify-center rounded-full sm:h-9 sm:w-9">
            <Sparkles
              className="text-sage-foreground h-4 w-4"
              strokeWidth={2}
              aria-hidden="true"
            />
          </div>
          <span className="animate-pulse-dot border-card bg-sage absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2" />
        </div>
        <div className="flex-1">
          <p className="text-foreground text-xs font-medium sm:text-sm">
            Recepción online
          </p>
          <p className="text-muted-foreground text-[11px] sm:text-xs">
            {demo
              ? "Clínica ficticia · Usa datos de ejemplo"
              : "Solicitudes y gestión de citas"}
          </p>
        </div>
        <button
          type="button"
          className="text-foreground hover:bg-charcoal/10 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors"
          onClick={onClose}
          aria-label="Cerrar chat"
          data-initial-focus
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      <div
        className={cn(
          "chat-panel-messages bg-background/40 space-y-3 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5",
          "min-h-0 flex-1 scroll-pb-4 md:max-h-[min(64vh,680px)] md:min-h-[420px] md:px-8 md:py-7",
        )}
      >
        <div
          role="log"
          aria-label="Mensajes de recepción"
          aria-relevant="additions"
          className="space-y-3"
        >
          {messages.map((message) => (
            <div
              key={message.id}
              className={`message-pop animate-fade-up flex ${
                message.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`max-w-[88%] px-3.5 py-2 text-xs leading-relaxed sm:max-w-[85%] sm:px-4 sm:py-2.5 sm:text-sm ${
                  message.role === "user"
                    ? "bg-charcoal text-cream rounded-2xl rounded-br-md"
                    : "border-border/60 bg-card text-foreground rounded-2xl rounded-bl-md border"
                }`}
              >
                <span className="sr-only">
                  {message.role === "user" ? "Tú: " : "Virgi: "}
                </span>
                {message.content}
              </div>
            </div>
          ))}
        </div>

        {actions}

        {proposedSlots.length > 0 ? (
          <div className="animate-fade-up border-border/60 bg-card grid gap-2 rounded-2xl rounded-bl-md border p-3">
            {proposedSlots.map((slot) => (
              <button
                key={slot.id}
                type="button"
                className="magic-button bg-sage text-sage-foreground hover:bg-sage/90 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md px-3 py-2.5 text-sm font-medium transition-colors sm:min-h-0 sm:py-2 sm:text-xs"
                onClick={() => onSelectSlot(slot)}
                disabled={bookingPending || managePending || pending}
              >
                <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                Elegir {describeSlot(slot)}
              </button>
            ))}
          </div>
        ) : null}

        {selectedSlot ? (
          <form
            className="animate-fade-up border-border/60 bg-card grid gap-3 rounded-2xl rounded-bl-md border p-4"
            onSubmit={handleBookingSubmit}
          >
            <div>
              <p className="text-sm font-medium">Solicita este hueco</p>
              <p className="text-muted-foreground mt-1 text-xs">
                {describeSlot(selectedSlot)}
              </p>
            </div>
            {demo ? (
              <button
                type="button"
                className="justify-self-start text-sm underline"
                onClick={(event) => fillDemoPatient(event.currentTarget)}
                disabled={bookingPending}
              >
                Usar paciente de prueba
              </button>
            ) : null}
            <label className="grid gap-1.5 text-xs font-medium">
              Nombre
              <input
                name="patientName"
                defaultValue={bookingDetails?.patientName}
                autoComplete="off"
                className="border-border bg-background focus:ring-ring/40 rounded-md border px-3 py-2 text-base font-normal outline-none focus:ring-2 sm:text-sm"
                placeholder="Tu nombre"
                disabled={bookingPending}
                required
              />
            </label>
            <label className="grid gap-1.5 text-xs font-medium">
              Email
              <input
                name="patientEmail"
                defaultValue={bookingDetails?.patientEmail}
                autoComplete="off"
                type="email"
                className="border-border bg-background focus:ring-ring/40 rounded-md border px-3 py-2 text-base font-normal outline-none focus:ring-2 sm:text-sm"
                placeholder="tu@email.com"
                disabled={bookingPending}
                required
              />
            </label>
            <label className="grid gap-1.5 text-xs font-medium">
              Teléfono
              <input
                name="patientPhone"
                defaultValue={bookingDetails?.patientPhone}
                autoComplete="off"
                type="tel"
                className="border-border bg-background focus:ring-ring/40 rounded-md border px-3 py-2 text-base font-normal outline-none focus:ring-2 sm:text-sm"
                placeholder="600 000 000"
                disabled={bookingPending}
                required
              />
            </label>
            <Button type="submit" size="sm" disabled={bookingPending}>
              {bookingPending
                ? "Enviando solicitud…"
                : "Enviar solicitud de cita"}
            </Button>
          </form>
        ) : null}

        {manageOperation ? (
          <form
            className="animate-fade-up border-border/60 bg-card grid gap-3 rounded-2xl rounded-bl-md border p-4"
            onSubmit={handleManageSubmit}
          >
            <div>
              <p className="text-sm font-medium">
                {manageOperation === "cancel"
                  ? "Localizo tu cita"
                  : "Busco tu cita"}
              </p>
              <p className="text-muted-foreground mt-1 text-xs">
                {demo
                  ? "Introduce el correo y el teléfono de la reserva de prueba."
                  : "Introduce el correo y el teléfono con los que reservaste."}
              </p>
            </div>
            {demo ? (
              <button
                type="button"
                className="justify-self-start text-sm underline"
                onClick={(event) => fillDemoPatient(event.currentTarget)}
                disabled={managePending}
              >
                Usar paciente de prueba
              </button>
            ) : null}
            <label className="grid gap-1.5 text-xs font-medium">
              Email
              <input
                name="patientEmail"
                type="email"
                autoComplete="off"
                className="border-border bg-background focus:ring-ring/40 rounded-md border px-3 py-2 text-base font-normal outline-none focus:ring-2 sm:text-sm"
                placeholder={demo ? "alba@example.test" : "tu@email.com"}
                disabled={managePending}
                required
              />
            </label>
            <label className="grid gap-1.5 text-xs font-medium">
              Teléfono
              <input
                name="patientPhone"
                type="tel"
                className="border-border bg-background focus:ring-ring/40 rounded-md border px-3 py-2 text-base font-normal outline-none focus:ring-2 sm:text-sm"
                placeholder="600 000 000"
                disabled={managePending}
                required
              />
            </label>
            <Button type="submit" size="sm" disabled={managePending}>
              {managePending ? "Buscando…" : "Buscar mis citas"}
            </Button>
          </form>
        ) : null}

        {pending ? (
          <div role="status" className="animate-fade-up flex justify-start">
            <div className="border-border/60 bg-card text-muted-foreground inline-flex max-w-[85%] items-center gap-2 rounded-2xl rounded-bl-md border px-4 py-2.5 text-sm">
              <span className="animate-pulse-dot bg-sage h-2 w-2 rounded-full" />
              {checkingAvailability
                ? "Consultando horarios…"
                : "Virgi está preparando la respuesta…"}
            </div>
          </div>
        ) : null}
        <div ref={bottomRef} />
      </div>

      <div className="chat-panel-footer border-border/50 bg-card/85 shrink-0 border-t px-3 py-3 sm:px-4 sm:py-3.5">
        <div className="chat-panel-meta text-muted-foreground mb-2.5 flex items-center justify-between gap-3 text-[10px] sm:mb-3 sm:text-[11px]">
          <span className="inline-flex items-center gap-1.5">
            <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
            {demo ? "Agenda de prueba" : "Disponibilidad de citas"}
          </span>
          <span>{demo ? "Correo de ejemplo" : "Confirmación por correo"}</span>
        </div>
        <form
          className="chat-input-shell border-border/70 bg-background/80 focus-within:ring-ring/40 flex items-center gap-2 rounded-lg border px-2 py-1.5 transition-shadow focus-within:ring-2"
          suppressHydrationWarning
          onSubmit={handleSubmit}
        >
          <label className="sr-only" htmlFor="receptionist-message">
            Mensaje para recepción
          </label>
          <input
            id="receptionist-message"
            name="message"
            className="text-foreground placeholder:text-muted-foreground flex-1 bg-transparent px-2 py-1.5 text-base outline-none sm:py-2 sm:text-sm"
            placeholder="Escribe un mensaje..."
            disabled={pending || bookingPending || managePending}
            value={draft}
            maxLength={700}
            onChange={(event) => onDraftChange(event.currentTarget.value)}
            suppressHydrationWarning
          />
          <Button
            type="submit"
            size="icon"
            className="magic-button bg-primary text-primary-foreground h-10 w-10 shrink-0 hover:opacity-90 sm:h-9 sm:w-9"
            disabled={pending || bookingPending || managePending}
          >
            <Send className="size-4" aria-hidden="true" />
            <span className="sr-only">
              {pending ? "Enviando mensaje" : "Enviar mensaje"}
            </span>
          </Button>
        </form>
      </div>
    </section>
  );
}
