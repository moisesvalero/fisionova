"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import {
  ArrowRight,
  CalendarSearch,
  CheckCircle2,
  Clock3,
  Code2,
  Ear,
  Globe2,
  Mail,
  Menu,
  MessageCircle,
  MapPin,
  Phone,
  Sparkles,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { ChatPanel } from "@/components/receptionist/chat-panel";
import {
  clinicProfile,
  therapists,
  treatments,
} from "@/lib/receptionist/demo-data";
import type {
  Appointment,
  AppointmentSlot,
  ChatMessage,
  PatientDetails,
  PatientVerification,
  ReceptionAction,
} from "@/lib/receptionist/types";

type AppointmentSummary = Pick<
  Appointment,
  "id" | "date" | "time" | "therapistId" | "treatmentId" | "status"
>;

type ManageOperation = "cancel" | "modify";

type AppointmentSelection = {
  appointments: AppointmentSummary[];
  contact: PatientVerification;
  operation: ManageOperation;
};

type AppointmentChange = {
  appointment: AppointmentSummary;
  slot?: AppointmentSlot;
};

function formatAppointmentDate(date: string) {
  return new Intl.DateTimeFormat("es-ES", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
}

function appointmentLabel(appointment: AppointmentSummary | AppointmentSlot) {
  const date = formatAppointmentDate(appointment.date);
  const therapist = therapists.find(({ id }) => id === appointment.therapistId);
  const treatment = treatments.find(({ id }) => id === appointment.treatmentId);
  return [`${date}, ${appointment.time}`, therapist?.name, treatment?.name]
    .filter(Boolean)
    .join(" · ");
}

function patchAppointment(action: object) {
  return fetch("/api/appointments", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(action),
  });
}

const assistantGreeting: ChatMessage = {
  id: "assistant-greeting",
  role: "assistant",
  content:
    "¡Hola! Soy Virgi, la recepcionista de FisioNova. Cuéntame qué necesitas y te echo una mano con la cita, precios o cualquier duda.",
};

const therapistPhotos: Record<string, string> = {
  marta:
    "https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&w=900&q=82",
  alvaro:
    "https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=900&q=82",
};

const clinicPhotos = {
  assessment: "/images/clinic-hero.jpg",
  movement:
    "https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=900&q=82",
  room: "https://images.unsplash.com/photo-1519823551278-64ac92734fb1?auto=format&fit=crop&w=900&q=82",
};

const treatmentPhotos: Record<string, string> = {
  general:
    "https://images.unsplash.com/photo-1519823551278-64ac92734fb1?auto=format&fit=crop&w=900&q=82",
  sports:
    "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=900&q=82",
  postural:
    "https://images.unsplash.com/photo-1600881333168-2ef49b341f30?auto=format&fit=crop&w=900&q=82",
};

const navigationLinks = [
  { label: "Clínica", href: "#about" },
  { label: "Tratamientos", href: "#treatments" },
  { label: "Equipo", href: "#team" },
  { label: "Contacto", href: "#contact" },
];

export function ReceptionistExperience({ demo = true }: { demo?: boolean }) {
  const pageRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const chatTrigger = useRef<HTMLElement | null>(null);
  const submitting = useRef(false);
  const availabilityRequest = useRef<AbortController | null>(null);
  const messageSequence = useRef(0);
  const [draft, setDraft] = useState("");
  const [bookingDetails, setBookingDetails] = useState<PatientDetails | null>(
    null,
  );
  const [bookingResult, setBookingResult] = useState<{
    appointment: AppointmentSummary;
    demo: boolean;
  } | null>(null);
  const [directTreatment, setDirectTreatment] = useState<string | null>(null);
  const [directDate, setDirectDate] = useState("");
  const [directDates, setDirectDates] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([assistantGreeting]);
  const [proposedSlots, setProposedSlots] = useState<AppointmentSlot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<AppointmentSlot | null>(
    null,
  );
  const [pending, setPending] = useState(false);
  const [bookingPending, setBookingPending] = useState(false);
  const [manageOperation, setManageOperation] =
    useState<ManageOperation | null>(null);
  const [managePending, setManagePending] = useState(false);
  const [appointmentSelection, setAppointmentSelection] =
    useState<AppointmentSelection | null>(null);
  const [change, setChange] = useState<AppointmentChange | null>(null);
  const [isChatModalOpen, setIsChatModalOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [chatViewport, setChatViewport] = useState({
    height: 0,
    offsetTop: 0,
    keyboardOpen: false,
  });
  const [completedBooking, setCompletedBooking] = useState(false);
  const [pendingAppointmentTriage, setPendingAppointmentTriage] =
    useState(false);
  const [pendingRequestedDate, setPendingRequestedDate] = useState<
    string | null
  >(null);
  const [pendingTreatmentId, setPendingTreatmentId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    const page = pageRef.current;

    if (!page) {
      return;
    }

    const prefersReducedMotion =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    const revealElements = Array.from(
      page.querySelectorAll<HTMLElement>(
        ".reveal-up, .reveal-up-delayed, .reveal-soft, .reveal-left, .reveal-right, .reveal-scale",
      ),
    );

    if (prefersReducedMotion?.matches) {
      revealElements.forEach((element) => element.classList.add("is-visible"));

      return;
    }

    if (typeof IntersectionObserver !== "function") {
      revealElements.forEach((element) => element.classList.add("is-visible"));

      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) {
            return;
          }

          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      {
        rootMargin: "0px 0px -12% 0px",
        threshold: 0.18,
      },
    );

    revealElements.forEach((element) => observer.observe(element));

    const parallaxElements = Array.from(
      page.querySelectorAll<HTMLElement>("[data-parallax]"),
    );
    let frame = 0;

    const updateParallax = () => {
      frame = 0;
      const viewportHeight = window.innerHeight || 1;

      parallaxElements.forEach((element) => {
        const strength = Number(element.dataset.parallax ?? 24);
        const rect = element.getBoundingClientRect();
        const elementCenter = rect.top + rect.height / 2;
        const progress = (viewportHeight / 2 - elementCenter) / viewportHeight;
        const clampedProgress = Math.max(-1.2, Math.min(1.2, progress));

        element.style.setProperty(
          "--parallax-y",
          `${(clampedProgress * strength).toFixed(2)}px`,
        );
      });
    };

    const requestParallax = () => {
      if (frame) {
        return;
      }

      frame = window.requestAnimationFrame(updateParallax);
    };

    updateParallax();
    window.addEventListener("scroll", requestParallax, { passive: true });
    window.addEventListener("resize", requestParallax);

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", requestParallax);
      window.removeEventListener("resize", requestParallax);

      if (frame) {
        window.cancelAnimationFrame(frame);
      }
    };
  }, []);

  useEffect(() => {
    if (!isChatModalOpen || typeof window === "undefined") {
      return;
    }

    const dialog = dialogRef.current;
    if (dialog && typeof dialog.showModal === "function" && !dialog.open) {
      dialog.showModal();
    }

    const initialFocus = dialog?.querySelector<HTMLElement>(
      "[data-initial-focus]",
    );
    initialFocus?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function syncViewport() {
      const viewport = window.visualViewport;
      const height = viewport?.height ?? window.innerHeight;
      const offsetTop = viewport?.offsetTop ?? 0;

      setChatViewport({
        height,
        offsetTop,
        keyboardOpen: height < window.innerHeight * 0.78,
      });
    }

    syncViewport();
    window.visualViewport?.addEventListener("resize", syncViewport);
    window.visualViewport?.addEventListener("scroll", syncViewport);
    window.addEventListener("resize", syncViewport);

    return () => {
      window.visualViewport?.removeEventListener("resize", syncViewport);
      window.visualViewport?.removeEventListener("scroll", syncViewport);
      window.removeEventListener("resize", syncViewport);
      document.body.style.overflow = previousOverflow;
      if (dialog?.open && typeof dialog.close === "function") {
        dialog.close();
      }
    };
  }, [isChatModalOpen]);

  function openChat(trigger?: HTMLElement) {
    chatTrigger.current =
      trigger ?? (document.activeElement as HTMLElement | null);
    setIsChatModalOpen(true);
  }

  function closeChat() {
    dialogRef.current?.close?.();
    setIsChatModalOpen(false);
    chatTrigger.current?.focus();
  }

  function handleDialogKey(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeChat();
      return;
    }
    if (event.key !== "Tab") return;

    const controls = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]',
      ),
    ).filter((control) => !control.closest("[hidden]"));
    const first = controls[0];
    const last = controls.at(-1);
    const active = document.activeElement;
    if (!first || !last) return;
    if (
      event.shiftKey &&
      (active === first || !controls.includes(active as HTMLElement))
    ) {
      event.preventDefault();
      last.focus();
    } else if (
      !event.shiftKey &&
      (active === last || !controls.includes(active as HTMLElement))
    ) {
      event.preventDefault();
      first.focus();
    }
  }

  function addMessage(role: ChatMessage["role"], content: string) {
    const id = `message-${++messageSequence.current}`;
    setMessages((current) => [...current, { id, role, content }]);
  }

  function addAssistantMessage(content: string) {
    addMessage("assistant", content);
  }

  async function handleSubmit(message: string) {
    if (submitting.current) return;
    submitting.current = true;
    availabilityRequest.current?.abort();
    setDirectTreatment(null);
    setDirectDate("");
    setPending(true);
    addMessage("user", message);

    try {
      const response = await fetch("/api/receptionist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          context: {
            completedBooking,
            hasPendingSlotProposal:
              proposedSlots.length > 0 || selectedSlot !== null,
            pendingAppointmentTriage,
            pendingTreatmentId: selectedSlot?.treatmentId ?? pendingTreatmentId,
            requestedDate: pendingRequestedDate,
          },
        }),
      });
      const payload = (await response.json()) as { action: ReceptionAction };

      if (!response.ok) throw new Error("Chat request failed");
      addAssistantMessage(payload.action.message);
      setSelectedSlot(null);
      setAppointmentSelection(null);
      setChange(null);
      setManageOperation(
        payload.action.type === "request_manage_booking"
          ? payload.action.operation
          : null,
      );
      setProposedSlots(
        payload.action.type === "propose_slots" ? payload.action.slots : [],
      );
      setPendingAppointmentTriage(
        payload.action.type === "reply" &&
          payload.action.message.includes("Antes de mirar hora"),
      );
      if (
        payload.action.type === "reply" ||
        payload.action.type === "propose_slots" ||
        payload.action.type === "request_manage_booking"
      ) {
        setPendingRequestedDate(payload.action.requestedDate ?? null);
      }
      if (payload.action.type === "propose_slots") {
        setCompletedBooking(false);
        setPendingRequestedDate(null);
        setPendingTreatmentId(
          payload.action.slots[0]?.treatmentId ?? pendingTreatmentId,
        );
      }
    } catch {
      addAssistantMessage(
        "Uy, ahora mismo se me ha atascado la conexión. Prueba otra vez en un momento y te ayudo con la cita.",
      );
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  function handleSelectSlot(slot: AppointmentSlot) {
    if (change) {
      setChange({ ...change, slot });
    } else {
      setPendingAppointmentTriage(false);
      setPendingTreatmentId(slot.treatmentId);
      setBookingResult(null);
      setCompletedBooking(false);
      setSelectedSlot(slot);
    }
    setProposedSlots([]);
  }

  async function loadAvailability(treatmentId: string, date = "") {
    availabilityRequest.current?.abort();
    const controller = new AbortController();
    availabilityRequest.current = controller;
    setPending(true);
    setSelectedSlot(null);
    setProposedSlots([]);
    const query = new URLSearchParams({ treatmentId });
    if (date) query.set("date", date);

    try {
      const response = await fetch(`/api/availability?${query}`, {
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("Availability request failed");
      const data = (await response.json()) as {
        slots: AppointmentSlot[];
        dates: string[];
      };
      if (controller.signal.aborted) return;
      setProposedSlots(data.slots);
      setDirectDates(data.dates);
      addAssistantMessage(
        data.slots.length
          ? "Elige un hueco para enviar tu solicitud."
          : "No hay huecos para esa fecha. Puedes probar otro día.",
      );
    } catch {
      if (!controller.signal.aborted) {
        addAssistantMessage(
          "No se pudieron cargar los huecos. Prueba de nuevo.",
        );
      }
    } finally {
      if (availabilityRequest.current === controller) {
        availabilityRequest.current = null;
        setPending(false);
      }
    }
  }

  function openDirectBooking(treatmentId: string, trigger: HTMLElement) {
    setDirectTreatment(treatmentId);
    setDirectDate("");
    setPendingTreatmentId(treatmentId);
    setPendingRequestedDate(null);
    setManageOperation(null);
    setAppointmentSelection(null);
    setChange(null);
    setBookingResult(null);
    openChat(trigger);
    void loadAvailability(treatmentId);
  }

  async function handleConfirmBooking(details: PatientDetails) {
    if (!selectedSlot || submitting.current) return;
    submitting.current = true;
    setBookingPending(true);
    setBookingDetails(details);

    try {
      const response = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slot: selectedSlot,
          ...details,
          ...(directTreatment ? { source: "direct" } : {}),
        }),
      });
      if (response.status === 409) {
        const payload = (await response.json()) as {
          slots?: AppointmentSlot[];
        };
        setSelectedSlot(null);
        if (!payload.slots) {
          addAssistantMessage(
            "La agenda ha cambiado. Estoy actualizando los horarios.",
          );
          await loadAvailability(selectedSlot.treatmentId, directDate);
          return;
        }
        setProposedSlots(payload.slots);
        addAssistantMessage(
          payload.slots.length
            ? "Ese hueco acaba de ocuparse. Elige otra opción o pide una fecha diferente."
            : "Ese hueco acaba de ocuparse. Prueba con otra fecha.",
        );
        return;
      }
      if (response.status === 429) {
        addAssistantMessage(
          "Hay demasiadas solicitudes. Espera un minuto antes de volver a intentarlo.",
        );
        return;
      }
      if (!response.ok) throw new Error("Booking request failed");
      const payload = (await response.json()) as {
        appointment: AppointmentSummary;
        demo: boolean;
      };

      setSelectedSlot(null);
      setProposedSlots([]);
      setPendingAppointmentTriage(false);
      setPendingRequestedDate(null);
      setPendingTreatmentId(null);
      setDirectTreatment(null);
      setBookingDetails(null);
      setBookingResult(payload);
      setCompletedBooking(true);
    } catch {
      addAssistantMessage(
        demo
          ? "No hemos podido comprobar el resultado. Revisa la recepción de prueba antes de volver a solicitar ese hueco."
          : "No hemos podido comprobar el resultado. Consulta con recepción antes de volver a solicitar ese hueco.",
      );
    } finally {
      submitting.current = false;
      setBookingPending(false);
    }
  }

  async function handleVerifyManagedAppointment(details: PatientVerification) {
    if (!manageOperation || submitting.current) return;
    submitting.current = true;
    setManagePending(true);

    try {
      const response = await patchAppointment({
        action: "patient_lookup",
        ...details,
      });
      if (!response.ok) throw new Error("Lookup failed");
      const payload = (await response.json()) as {
        appointments: AppointmentSummary[];
      };
      if (!payload.appointments.length) {
        addAssistantMessage(
          "No encuentro citas futuras con ese correo y teléfono.",
        );
        return;
      }
      setAppointmentSelection({
        appointments: payload.appointments,
        contact: details,
        operation: manageOperation,
      });
      setManageOperation(null);
    } catch {
      addAssistantMessage(
        "No he podido consultar tus citas. Comprueba los datos o vuelve a intentarlo en un momento.",
      );
    } finally {
      submitting.current = false;
      setManagePending(false);
    }
  }

  async function handleAppointmentChoice(appointment: AppointmentSummary) {
    if (!appointmentSelection || submitting.current) return;
    if (appointmentSelection.operation === "cancel") {
      setChange({ appointment });
      return;
    }

    submitting.current = true;
    setManagePending(true);
    try {
      const response = await patchAppointment({
        action: "patient_slots",
        appointmentId: appointment.id,
        requestedDate: pendingRequestedDate,
        ...appointmentSelection.contact,
      });
      if (!response.ok) throw new Error("Availability request failed");
      const payload = (await response.json()) as { slots: AppointmentSlot[] };
      if (!payload.slots.length) {
        addAssistantMessage(
          "No quedan huecos para ese cambio. Tu cita actual sigue reservada.",
        );
        return;
      }
      setChange({ appointment });
      setProposedSlots(payload.slots);
    } catch {
      addAssistantMessage(
        "No se pudieron consultar otros horarios. Tu cita actual sigue reservada.",
      );
    } finally {
      submitting.current = false;
      setManagePending(false);
    }
  }

  async function confirmAppointmentChange() {
    if (!appointmentSelection || !change || submitting.current) return;
    submitting.current = true;
    setManagePending(true);
    const { slot, appointment } = change;
    try {
      const response = await patchAppointment({
        action: slot ? "patient_move" : "patient_cancel",
        appointmentId: appointment.id,
        ...appointmentSelection.contact,
        ...(slot ? { slot } : {}),
      });
      if (response.status === 409 || response.status === 404) {
        const payload = (await response.json()) as {
          slots?: AppointmentSlot[];
        };
        if (slot && payload.slots?.length) {
          setChange({ appointment });
          setProposedSlots(payload.slots);
          addAssistantMessage("Ese horario se ha ocupado. Elige otro hueco.");
          return;
        }
        const updated = await patchAppointment({
          action: "patient_lookup",
          ...appointmentSelection.contact,
        });
        if (!updated.ok) throw new Error("Appointment refresh failed");
        const { appointments } = (await updated.json()) as {
          appointments: AppointmentSummary[];
        };
        setChange(null);
        setProposedSlots([]);
        setAppointmentSelection(
          appointments.length
            ? { ...appointmentSelection, appointments }
            : null,
        );
        addAssistantMessage(
          appointments.length
            ? "La agenda ha cambiado. Revisa el listado actualizado antes de confirmar."
            : "Ahora no hay citas futuras con esos datos.",
        );
        return;
      }
      if (!response.ok) throw new Error("Appointment change failed");
      const payload = (await response.json()) as {
        appointment: AppointmentSummary;
        notification: "sent" | "simulated" | "failed";
      };
      setChange(null);
      setProposedSlots([]);
      setAppointmentSelection(null);
      setCompletedBooking(true);
      const notification = {
        sent: "Hemos enviado el aviso por correo.",
        simulated: "El aviso de esta demo es simulado.",
        failed: "No se pudo enviar el aviso por correo.",
      }[payload.notification];
      addAssistantMessage(
        `${slot ? "Cita cambiada" : "Cita cancelada"} · ${appointmentLabel(payload.appointment)}. ${notification ?? ""}`,
      );
    } catch {
      addAssistantMessage(
        "No hemos podido comprobar el cambio. Revisa el estado de la cita antes de repetirlo.",
      );
    } finally {
      submitting.current = false;
      setManagePending(false);
    }
  }

  const directService = treatments.find(({ id }) => id === directTreatment);
  const canConfirmChange =
    change && (change.slot || appointmentSelection?.operation === "cancel");
  const actions = (
    <>
      {directService ? (
        <form
          className="border-border bg-card grid gap-2 rounded-md border p-3 text-sm"
          onSubmit={(event) => {
            event.preventDefault();
            void loadAvailability(directService.id, directDate);
          }}
        >
          <p className="font-medium">{directService.name}</p>
          <p>
            {directService.durationMinutes} min · {directService.price} €
          </p>
          <label className="grid gap-1">
            Fecha
            <select
              className="border-border bg-background rounded-md border p-2"
              value={directDate}
              onChange={(event) => setDirectDate(event.currentTarget.value)}
              disabled={pending || bookingPending}
            >
              <option value="">Primeros huecos disponibles</option>
              {directDates.map((date) => (
                <option key={date} value={date}>
                  {formatAppointmentDate(date)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="text-foreground justify-self-start underline"
            disabled={pending || bookingPending}
          >
            Consultar huecos
          </button>
        </form>
      ) : null}
      {appointmentSelection && !change ? (
        <fieldset
          className="border-border bg-card grid gap-2 rounded-md border p-3 text-sm"
          disabled={managePending}
        >
          <legend className="font-medium">
            Elige la cita que quieres gestionar
          </legend>
          {appointmentSelection.appointments.map((appointment) => (
            <button
              type="button"
              className="border-border rounded-md border p-2 text-left"
              key={appointment.id}
              onClick={() => handleAppointmentChoice(appointment)}
            >
              {appointmentLabel(appointment)}
            </button>
          ))}
        </fieldset>
      ) : null}
      {change ? (
        <section
          className="border-border bg-card grid gap-2 rounded-md border p-3 text-sm"
          aria-label="Resumen del cambio"
        >
          <p>
            <strong>Cita actual</strong> ·{" "}
            {appointmentLabel(change.appointment)}
          </p>
          {change.slot ? (
            <p>
              <strong>Nuevo horario</strong> · {appointmentLabel(change.slot)}
            </p>
          ) : null}
          {canConfirmChange ? (
            <button
              type="button"
              className="bg-primary text-primary-foreground rounded-md px-3 py-2"
              onClick={confirmAppointmentChange}
              disabled={managePending}
            >
              {change.slot
                ? "Confirmar cambio de horario"
                : "Confirmar cancelación de la cita"}
            </button>
          ) : (
            <p>Selecciona un nuevo horario.</p>
          )}
          <button
            type="button"
            className="justify-self-start underline"
            onClick={() => {
              setChange(null);
              setProposedSlots([]);
            }}
            disabled={managePending}
          >
            Volver a mis citas
          </button>
        </section>
      ) : null}
      {bookingResult ? (
        <section
          className="border-border bg-card grid gap-2 rounded-md border p-3 text-sm"
          aria-label="Resultado de la solicitud"
        >
          <p role="status" className="font-semibold">
            Solicitud recibida · Pendiente de confirmación
          </p>
          <p>{appointmentLabel(bookingResult.appointment)}</p>
          {bookingResult.demo ? (
            <>
              <p>
                Confirma la solicitud desde recepción para ver el correo de
                ejemplo.
              </p>
              <Link
                className="text-foreground underline"
                href={`/medico?demo=1&appointment=${encodeURIComponent(bookingResult.appointment.id)}`}
              >
                Ver esta solicitud en recepción
              </Link>
            </>
          ) : (
            <p>
              Recepción revisará tu solicitud y te avisará cuando esté
              confirmada.
            </p>
          )}
        </section>
      ) : null}
    </>
  );

  const chatModalStyle =
    chatViewport.height > 0
      ? ({
          "--chat-viewport-height": `${chatViewport.height}px`,
          "--chat-viewport-top": `${chatViewport.offsetTop}px`,
        } as CSSProperties)
      : undefined;

  return (
    <div ref={pageRef} className="bg-background text-foreground min-h-screen">
      <section className="relative min-h-[100svh] w-full overflow-hidden">
        <Image
          src="/images/clinic-hero.jpg"
          alt="Sala de tratamiento de fisioterapia moderna y luminosa"
          fill
          priority
          quality={90}
          sizes="100vw"
          className="hero-media parallax-layer object-cover"
          data-parallax="34"
        />
        <div className="hero-overlay from-charcoal/70 via-charcoal/40 to-charcoal/80 absolute inset-0 bg-gradient-to-b" />
        <div className="hero-overlay from-charcoal/60 absolute inset-0 bg-gradient-to-r via-transparent to-transparent" />

        <nav className="hero-nav border-cream/10 bg-charcoal/65 fixed inset-x-0 top-0 z-40 flex items-center justify-between border-b px-4 py-3 backdrop-blur-sm sm:px-6 sm:py-4 lg:px-12">
          <a href="#" className="text-cream flex items-center gap-2">
            <div className="bg-sage flex h-7 w-7 items-center justify-center rounded-md">
              <Sparkles
                className="text-sage-foreground h-3.5 w-3.5"
                strokeWidth={2.5}
                aria-hidden="true"
              />
            </div>
            <span className="font-display text-base tracking-tight sm:text-lg">
              FisioNova <span className="opacity-60">Clínica</span>
            </span>
          </a>
          <div className="text-cream/90 hidden items-center gap-6 text-sm md:flex">
            {navigationLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="hover:text-cream transition-colors"
              >
                {item.label}
              </a>
            ))}
            {demo ? (
              <Link
                href="/medico?demo=1"
                className="hover:text-cream transition-colors"
              >
                Recepción de prueba
              </Link>
            ) : null}
            <a
              href="#chat"
              className="bg-cream text-charcoal hover:bg-sage hover:text-sage-foreground rounded-md px-3.5 py-2 text-xs font-medium transition-colors"
            >
              Reservar
            </a>
          </div>
          <button
            type="button"
            className="border-cream/15 bg-cream/10 text-cream hover:bg-cream/15 inline-flex h-10 w-10 items-center justify-center rounded-md border transition-colors md:hidden"
            id="mobile-menu-toggle"
            aria-label={isMobileMenuOpen ? "Cerrar menú" : "Abrir menú"}
            aria-expanded={isMobileMenuOpen}
            onClick={() => setIsMobileMenuOpen((current) => !current)}
          >
            {isMobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
          {isMobileMenuOpen ? (
            <div className="border-cream/12 bg-charcoal/95 shadow-elegant text-cream absolute top-full right-3 left-3 mt-2 overflow-hidden rounded-xl border p-2 text-sm md:hidden">
              {navigationLinks.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="hover:bg-cream/10 block rounded-lg px-4 py-3 transition-colors"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  {item.label}
                </a>
              ))}
              {demo ? (
                <Link
                  href="/medico?demo=1"
                  className="hover:bg-cream/10 block rounded-lg px-4 py-3 transition-colors"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  Recepción de prueba
                </Link>
              ) : null}
              <button
                type="button"
                className="bg-cream text-charcoal mt-2 flex w-full items-center justify-between rounded-lg px-4 py-3 text-left font-medium"
                onClick={() => {
                  openChat(
                    document.getElementById("mobile-menu-toggle") ?? undefined,
                  );
                  setIsMobileMenuOpen(false);
                }}
              >
                Reservar cita
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </nav>

        <div className="relative z-10 mx-auto grid min-h-[100svh] max-w-7xl items-center gap-5 px-4 pt-24 pb-6 sm:gap-10 sm:px-6 sm:pt-32 sm:pb-20 lg:grid-cols-12 lg:gap-8 lg:px-12 lg:pt-40 lg:pb-28">
          <div className="hero-copy text-cream lg:col-span-6">
            <div className="hero-kicker text-cream/70 mb-3 inline-flex items-center gap-2 text-[10px] tracking-[0.18em] uppercase sm:mb-6 sm:text-xs">
              <span className="animate-pulse-dot bg-sage h-1.5 w-1.5 rounded-full" />
              {demo
                ? "Clínica ficticia · Prueba con datos de ejemplo"
                : "Fisioterapia en Madrid · Cita online"}
            </div>
            <h1 className="hero-title font-display text-cream text-[2.42rem] leading-[0.98] sm:text-5xl lg:text-6xl">
              Fisioterapia para
              <br />
              <span className="text-accent italic drop-shadow-[0_2px_14px_rgba(0,0,0,0.65)]">
                moverte sin dolor
              </span>
            </h1>
            <p className="hero-text text-cream/80 mt-4 max-w-xl text-sm leading-relaxed sm:mt-6 sm:text-lg">
              Tratamientos personalizados para dolor de espalda, lesiones
              deportivas y recuperación funcional. Reserva tu cita hablando con
              recepción, sin llamadas ni formularios largos.
            </p>
            <div className="hero-actions mt-5 flex flex-wrap gap-2.5 sm:mt-8 sm:gap-3">
              {!demo ? (
                <button
                  type="button"
                  onClick={(event) => openChat(event.currentTarget)}
                  className="magic-button bg-cream text-charcoal hover:bg-cream/90 inline-flex items-center gap-2 rounded-md px-4 py-2.5 text-xs font-medium transition-colors sm:px-5 sm:py-3 sm:text-sm"
                >
                  Solicitar cita
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
              <a
                href="#treatments"
                className="magic-button border-cream/30 text-cream hover:bg-cream/10 inline-flex items-center gap-2 rounded-md border px-4 py-2.5 text-xs font-medium transition-colors sm:px-5 sm:py-3 sm:text-sm"
              >
                Ver tratamientos
              </a>
            </div>
          </div>

          <div
            id="chat"
            className="hero-chat flex flex-col items-center gap-4 pb-2 lg:col-span-6 lg:items-end lg:pb-0"
          >
            <button
              type="button"
              className="mobile-chat-launcher glass shadow-elegant border-border/60 w-full rounded-xl border p-3 text-left sm:hidden"
              onClick={(event) => openChat(event.currentTarget)}
            >
              <span className="flex items-center gap-3">
                <span className="bg-sage text-sage-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-full">
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="text-foreground block text-sm font-semibold">
                    Habla con Virgi
                  </span>
                  <span className="text-muted-foreground mt-0.5 block text-xs">
                    Pide cita en un momento, como por WhatsApp.
                  </span>
                </span>
                <span className="bg-primary text-primary-foreground flex h-9 w-9 shrink-0 items-center justify-center rounded-full">
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </span>
              <span className="border-border/60 bg-background/85 text-muted-foreground mt-3 block rounded-lg border px-3 py-2 text-xs">
                Escribe lo que necesitas y te enseño huecos.
              </span>
            </button>
            <div className="glass shadow-elegant border-border/60 hidden w-full max-w-md rounded-xl border p-5 sm:block">
              <p className="text-sm font-semibold">Recepción online</p>
              <p className="text-muted-foreground mt-2 text-sm">
                {assistantGreeting.content}
              </p>
              <button
                type="button"
                className="bg-primary text-primary-foreground mt-4 rounded-md px-4 py-2.5 text-sm"
                onClick={(event) => openChat(event.currentTarget)}
              >
                Habla con Virgi
              </button>
            </div>
          </div>
        </div>
      </section>

      {isChatModalOpen ? (
        <dialog
          ref={dialogRef}
          className="modal-backdrop bg-charcoal/70 fixed inset-x-0 top-0 z-50 m-0 flex h-[var(--chat-viewport-height,100dvh)] max-h-none w-screen max-w-none translate-y-[var(--chat-viewport-top,0px)] items-end justify-center px-2 py-2 backdrop-blur-sm sm:items-center sm:px-4 sm:py-6"
          style={chatModalStyle}
          aria-modal="true"
          aria-label="Chat de recepción"
          onCancel={(event) => {
            event.preventDefault();
            closeChat();
          }}
          onKeyDown={handleDialogKey}
        >
          <ChatPanel
            className={chatViewport.keyboardOpen ? "chat-panel-keyboard" : ""}
            messages={messages}
            pending={pending}
            proposedSlots={proposedSlots}
            selectedSlot={selectedSlot}
            manageOperation={manageOperation}
            managePending={managePending}
            bookingPending={bookingPending}
            bookingDetails={bookingDetails}
            draft={draft}
            onDraftChange={setDraft}
            actions={actions}
            checkingAvailability={Boolean(directService)}
            demo={demo}
            onClose={closeChat}
            onSubmit={handleSubmit}
            onSelectSlot={handleSelectSlot}
            onConfirmBooking={handleConfirmBooking}
            onVerifyManagedAppointment={handleVerifyManagedAppointment}
          />
        </dialog>
      ) : null}

      <AboutSectionBalanced />
      <ClinicGallerySection />
      <HowItWorks demo={demo} />
      <TreatmentsSection onBook={openDirectBooking} />
      <TeamSection />
      <BookingSection demo={demo} />
      <FirstVisitSection />
      <ContactSection />
      <FAQSection />
      <FinalCTA />
      <Footer demo={demo} />
    </div>
  );
}

function AboutSection() {
  return (
    <section id="about" className="px-6 py-24 lg:px-12 lg:py-32">
      <div className="reveal-up mx-auto grid max-w-7xl items-start gap-12 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <span className="text-sage text-xs tracking-[0.18em] uppercase">
            Quiénes somos
          </span>
          <h2 className="font-display mt-3 text-3xl leading-tight lg:text-5xl">
            Una clínica tranquila para recuperarte con confianza
          </h2>
          <div className="reveal-up-delayed relative mt-10 hidden min-h-[420px] lg:block">
            <div className="shadow-elegant relative h-[340px] overflow-hidden rounded-xl">
              <Image
                src={clinicPhotos.assessment}
                alt="Fisioterapeuta valorando la movilidad de una paciente"
                fill
                sizes="420px"
                className="object-cover"
              />
            </div>
            <div className="border-background bg-background shadow-elegant absolute right-0 bottom-0 h-44 w-56 overflow-hidden rounded-xl border-8">
              <Image
                src={clinicPhotos.room}
                alt="Cabina luminosa de fisioterapia"
                fill
                sizes="224px"
                className="object-cover"
              />
            </div>
          </div>
        </div>
        <div className="text-muted-foreground space-y-6 text-lg leading-relaxed lg:col-span-7">
          <p>
            En FisioNova trabajamos con sesiones individuales, evaluación clara
            y planes de tratamiento que puedas entender. Nuestro objetivo es que
            salgas sabiendo qué te pasa, qué vamos a trabajar y cómo puedes
            cuidarte entre sesiones.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              ["+6 años", "acompañando recuperaciones"],
              ["1 a 1", "sin tratamientos en cadena"],
              ["Madrid", "Calle Salud 18"],
            ].map(([value, label]) => (
              <div
                key={value}
                className="reveal-soft border-border bg-card rounded-xl border p-5"
              >
                <p className="font-display text-foreground text-2xl">{value}</p>
                <p className="text-muted-foreground mt-1 text-sm">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

void AboutSection;

function AboutSectionBalanced() {
  const trustItems = [
    ["+6 años", "acompañando recuperaciones"],
    ["1 a 1", "sin tratamientos en cadena"],
    ["Madrid", "Calle Salud 18"],
  ];

  return (
    <section
      id="about"
      className="premium-section px-6 py-20 lg:px-12 lg:py-28"
    >
      <div className="reveal-split mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-12">
        <div className="reveal-left relative lg:col-span-6">
          <div
            className="image-reveal parallax-layer shadow-elegant relative aspect-[5/4] overflow-hidden rounded-xl lg:aspect-[4/3]"
            data-parallax="22"
          >
            <Image
              src={clinicPhotos.assessment}
              alt="Sala luminosa de fisioterapia preparada para una sesión"
              fill
              sizes="(min-width: 1024px) 48vw, 100vw"
              className="object-cover"
            />
            <div className="from-charcoal/45 absolute inset-0 bg-gradient-to-t via-transparent to-transparent" />
          </div>
          <div
            className="float-card parallax-layer border-background bg-card shadow-elegant absolute right-4 bottom-4 max-w-[260px] rounded-xl border p-4 lg:right-6 lg:bottom-6"
            data-parallax="-16"
          >
            <p className="text-sage text-[11px] font-medium tracking-[0.16em] uppercase">
              Primera valoración
            </p>
            <p className="text-foreground mt-2 text-sm leading-relaxed">
              Revisamos dolor, movilidad y objetivos antes de empezar el
              tratamiento.
            </p>
          </div>
        </div>

        <div className="reveal-right lg:col-span-6">
          <span className="text-sage text-xs tracking-[0.18em] uppercase">
            Quiénes somos
          </span>
          <h2 className="font-display mt-3 text-3xl leading-tight lg:text-5xl">
            Una clínica tranquila para recuperarte con confianza
          </h2>
          <div className="text-muted-foreground mt-6 grid gap-5 text-base leading-relaxed lg:grid-cols-2">
            <p>
              En FisioNova trabajamos con sesiones individuales, evaluación
              clara y planes de tratamiento que puedas entender desde el primer
              día.
            </p>
            <p>
              Nuestro objetivo es que salgas sabiendo qué te pasa, qué vamos a
              trabajar y cómo puedes cuidarte entre sesiones.
            </p>
          </div>
          <div className="stagger-list mt-8 grid gap-4 sm:grid-cols-3 lg:grid-cols-2">
            {trustItems.map(([value, label], index) => (
              <div
                key={value}
                className={`reveal-soft motion-card border-border bg-card rounded-xl border p-5 ${
                  index === 2 ? "lg:col-span-2" : ""
                }`}
              >
                <p className="font-display text-foreground text-2xl">{value}</p>
                <p className="text-muted-foreground mt-1 text-sm">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function ClinicGallerySection() {
  return (
    <section className="premium-section section-dark bg-charcoal text-cream overflow-hidden px-6 py-20 lg:px-12 lg:py-28">
      <div className="reveal-split mx-auto grid max-w-7xl items-end gap-8 lg:grid-cols-12">
        <div className="reveal-left lg:col-span-4">
          <span className="text-sage text-xs tracking-[0.18em] uppercase">
            Espacio
          </span>
          <h2 className="font-display mt-3 text-3xl leading-tight lg:text-5xl">
            Luz, calma y movimiento guiado
          </h2>
          <p className="text-cream/70 mt-5 text-sm leading-relaxed">
            Un entorno pensado para valorar, tratar y entrenar sin prisas.
          </p>
        </div>
        <div className="stagger-list reveal-right grid gap-4 lg:col-span-8 lg:grid-cols-5">
          <div
            className="image-reveal parallax-layer premium-photo relative min-h-[360px] overflow-hidden rounded-xl lg:col-span-3"
            data-parallax="26"
          >
            <Image
              src={clinicPhotos.movement}
              alt="Sesión de movimiento terapéutico en una clínica luminosa"
              fill
              sizes="(min-width: 1024px) 52vw, 100vw"
              className="object-cover"
            />
          </div>
          <div className="grid gap-4 lg:col-span-2">
            {[clinicPhotos.room, clinicPhotos.assessment].map(
              (photo, index) => (
                <div
                  key={photo}
                  className="image-reveal parallax-layer premium-photo relative min-h-[170px] overflow-hidden rounded-xl"
                  data-parallax={index === 0 ? "-18" : "14"}
                >
                  <Image
                    src={photo}
                    alt={
                      index === 0
                        ? "Sala privada preparada para fisioterapia"
                        : "Valoración personalizada de fisioterapia"
                    }
                    fill
                    sizes="(min-width: 1024px) 22vw, 100vw"
                    className="object-cover"
                  />
                </div>
              ),
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function HowItWorks({ demo }: { demo: boolean }) {
  const steps = [
    {
      icon: Ear,
      title: "Cuéntanos",
      text: "Escribe qué necesitas: dolor, lesión, horario o tipo de tratamiento.",
    },
    {
      icon: CalendarSearch,
      title: "Vemos huecos",
      text: "Recepción consulta disponibilidad y te propone horas libres.",
    },
    {
      icon: CheckCircle2,
      title: "Reservamos",
      text: demo
        ? "Envía una solicitud con datos de ejemplo para que recepción la revise."
        : "Envía tu solicitud para que recepción la revise.",
    },
    {
      icon: Mail,
      title: "Te avisamos",
      text: demo
        ? "La recepción de prueba muestra el correo de confirmación."
        : "Recepción te avisa por correo cuando confirme la cita.",
    },
  ];

  return (
    <section
      id="how"
      className="premium-section bg-secondary/40 px-6 py-24 lg:px-12 lg:py-32"
    >
      <div className="reveal-up mx-auto max-w-7xl">
        <header className="mb-16 max-w-2xl">
          <span className="text-sage text-xs tracking-[0.18em] uppercase">
            Citas
          </span>
          <h2 className="font-display mt-3 text-3xl leading-tight lg:text-5xl">
            Reserva sin esperar al teléfono
          </h2>
          <p className="text-muted-foreground mt-4 text-lg">
            Una conversación breve para encontrar el mejor momento y solicitar
            tu cita.
          </p>
        </header>

        <ol className="stagger-list border-border bg-border grid overflow-hidden rounded-xl border md:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, index) => (
            <li
              key={step.title}
              className="reveal-soft motion-card group bg-background hover:bg-secondary/40 relative flex flex-col gap-4 p-8 transition-colors lg:p-10"
            >
              <div className="flex items-center justify-between">
                <div className="bg-sage/15 flex h-11 w-11 items-center justify-center rounded-md">
                  <step.icon
                    className="text-sage h-5 w-5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </div>
                <span className="font-display text-muted-foreground/40 text-3xl tabular-nums">
                  0{index + 1}
                </span>
              </div>
              <div>
                <h3 className="mb-2 text-xl">{step.title}</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  {step.text}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function TreatmentsSection({
  onBook,
}: {
  onBook: (treatmentId: string, trigger: HTMLElement) => void;
}) {
  return (
    <section
      id="treatments"
      className="premium-section px-6 py-24 lg:px-12 lg:py-32"
    >
      <div className="reveal-up mx-auto max-w-7xl">
        <header className="mb-16 max-w-2xl">
          <span className="text-sage text-xs tracking-[0.18em] uppercase">
            Tratamientos
          </span>
          <h2 className="font-display mt-3 text-3xl leading-tight lg:text-5xl">
            Fisioterapia cercana y personalizada
          </h2>
          <p className="text-muted-foreground mt-4 text-lg">
            Sesiones individuales con profesionales especializados en
            recuperación, dolor y movimiento.
          </p>
        </header>
        <div className="stagger-list grid gap-6 md:grid-cols-3">
          {treatments.map((treatment) => (
            <article
              key={treatment.id}
              className="reveal-soft premium-card motion-card border-border bg-card hover:border-sage/40 group overflow-hidden rounded-xl border transition-colors"
            >
              <div
                className="image-reveal parallax-layer relative aspect-[5/4] overflow-hidden"
                data-parallax="12"
              >
                <Image
                  src={treatmentPhotos[treatment.id]}
                  alt={`Tratamiento de ${treatment.name.toLowerCase()}`}
                  fill
                  sizes="(min-width: 768px) 33vw, 100vw"
                  className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                />
                <div className="from-charcoal/45 absolute inset-0 bg-gradient-to-t via-transparent to-transparent" />
              </div>
              <div className="p-7">
                <span className="text-clay text-[11px] font-medium tracking-widest uppercase">
                  {treatment.durationMinutes} min · {treatment.price} €
                </span>
                <h3 className="font-display mt-4 mb-3 text-2xl">
                  {treatment.name}
                </h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  {treatment.description}
                </p>
                <button
                  type="button"
                  className="border-border hover:bg-secondary mt-5 min-h-11 rounded-md border px-4 text-sm font-medium"
                  aria-label={`Ver huecos de ${treatment.name}`}
                  onClick={(event: MouseEvent<HTMLButtonElement>) =>
                    onBook(treatment.id, event.currentTarget)
                  }
                >
                  Ver huecos <span aria-hidden="true">→</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function TeamSection() {
  return (
    <section
      id="team"
      className="premium-section section-dark bg-charcoal text-cream px-6 py-24 lg:px-12 lg:py-32"
    >
      <div className="reveal-split mx-auto grid max-w-7xl gap-12 lg:grid-cols-12">
        <div className="reveal-left lg:col-span-4">
          <span className="text-sage text-xs tracking-[0.18em] uppercase">
            Equipo
          </span>
          <h2 className="font-display mt-3 text-3xl leading-tight lg:text-5xl">
            Fisios que escuchan antes de tratar
          </h2>
        </div>
        <div className="stagger-list reveal-right grid gap-5 md:grid-cols-2 lg:col-span-8">
          {therapists.map((therapist) => (
            <article
              key={therapist.id}
              className="reveal-soft motion-card group border-cream/15 bg-cream/5 overflow-hidden rounded-xl border"
            >
              <div
                className="image-reveal parallax-layer relative aspect-[4/3] overflow-hidden"
                data-parallax="14"
              >
                <Image
                  src={therapistPhotos[therapist.id]}
                  alt={`${therapist.name}, fisioterapeuta de FisioNova`}
                  fill
                  sizes="(min-width: 1024px) 320px, 100vw"
                  className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                />
                <div className="from-charcoal/70 absolute inset-0 bg-gradient-to-t via-transparent to-transparent" />
              </div>
              <div className="p-7">
                <p className="font-display text-2xl">{therapist.name}</p>
                <p className="text-sage mt-2 text-sm font-medium">
                  {therapist.specialty}
                </p>
                <p className="text-cream/70 mt-4 text-sm leading-relaxed">
                  Tratamiento individual, explicación clara y seguimiento de tu
                  evolución sesión a sesión.
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function BookingSection({ demo }: { demo: boolean }) {
  return (
    <section className="premium-section px-6 py-24 lg:px-12 lg:py-32">
      <div className="reveal-split mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-12">
        <div className="reveal-left lg:col-span-6">
          <span className="text-sage text-xs tracking-[0.18em] uppercase">
            Recepción online
          </span>
          <h2 className="font-display mt-3 text-3xl leading-tight lg:text-5xl">
            Pide cita igual que escribirías a la clínica
          </h2>
          <p className="text-muted-foreground mt-4 text-lg leading-relaxed">
            Puedes pedir hora por la mañana, por la tarde, preguntar precios o
            cambiar una cita. Recepción revisa disponibilidad sin enseñar la
            agenda interna.
          </p>
        </div>
        <div
          className="reveal-right parallax-layer glass shadow-elegant border-border/60 glow-panel rounded-xl border p-6 lg:col-span-6"
          data-parallax="-18"
        >
          <ul className="stagger-list space-y-4 text-sm">
            {[
              "Disponibilidad de profesionales",
              demo
                ? "Cada visitante tiene su propia agenda de prueba"
                : "Solicitudes pendientes de revisión",
              demo
                ? "Previsualización de correos de confirmación y cambios"
                : "Confirmaciones y cambios por correo",
            ].map((feature) => (
              <li key={feature} className="flex items-center gap-3">
                <CheckCircle2
                  className="text-sage h-4 w-4 shrink-0"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                {feature}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function FirstVisitSection() {
  return (
    <section className="premium-section bg-secondary/40 px-6 py-24 lg:px-12 lg:py-32">
      <div className="reveal-split mx-auto grid max-w-7xl gap-12 lg:grid-cols-12">
        <div className="reveal-left lg:col-span-5">
          <span className="text-sage text-xs tracking-[0.18em] uppercase">
            Primera visita
          </span>
          <h2 className="font-display mt-3 text-3xl leading-tight lg:text-5xl">
            Llegas, valoramos y sales con un plan claro
          </h2>
        </div>
        <div className="stagger-list reveal-right grid gap-4 md:grid-cols-3 lg:col-span-7">
          {[
            [
              "Valoración",
              "Revisamos tu dolor, movilidad, historial y objetivos.",
            ],
            [
              "Tratamiento",
              "Empezamos con terapia manual, ejercicio o educación según tu caso.",
            ],
            [
              "Plan en casa",
              "Te llevas pautas sencillas para avanzar entre sesiones.",
            ],
          ].map(([title, text], index) => (
            <article
              key={title}
              className="reveal-soft motion-card border-border bg-card rounded-xl border p-6"
            >
              <span className="font-display text-sage text-3xl">
                0{index + 1}
              </span>
              <h3 className="mt-5 text-lg font-medium">{title}</h3>
              <p className="text-muted-foreground mt-3 text-sm leading-relaxed">
                {text}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function ContactSection() {
  const contactItems = [
    { icon: MapPin, label: "Dirección", value: clinicProfile.address },
    { icon: Phone, label: "Teléfono", value: clinicProfile.phone },
    { icon: Mail, label: "Email", value: clinicProfile.email },
    { icon: Clock3, label: "Horario", value: clinicProfile.openingHours },
  ];

  return (
    <section
      id="contact"
      className="premium-section bg-secondary/40 px-6 py-24 lg:px-12 lg:py-32"
    >
      <div className="reveal-split mx-auto grid max-w-7xl gap-12 lg:grid-cols-12">
        <div className="reveal-left lg:col-span-5">
          <span className="text-sage text-xs tracking-[0.18em] uppercase">
            Contacto
          </span>
          <h2 className="font-display mt-3 text-3xl leading-tight lg:text-5xl">
            Estamos en el centro de Madrid
          </h2>
          <p className="text-muted-foreground mt-4 text-lg leading-relaxed">
            Ven con ropa cómoda y, si tienes pruebas médicas recientes, tráelas.
            Si no sabes qué tratamiento pedir, recepción te orienta.
          </p>
        </div>
        <div className="stagger-list reveal-right grid gap-4 md:grid-cols-2 lg:col-span-7">
          {contactItems.map((item) => (
            <div
              key={item.label}
              className="reveal-soft motion-card border-border bg-card rounded-xl border p-6"
            >
              <item.icon className="text-sage h-5 w-5" aria-hidden="true" />
              <p className="text-muted-foreground mt-4 text-xs tracking-[0.16em] uppercase">
                {item.label}
              </p>
              <p className="mt-2 text-sm font-medium">{item.value}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function FAQSection() {
  const faqs = [
    {
      question: "¿Necesito diagnóstico médico para venir?",
      answer:
        "No siempre. Si tienes pruebas o informes, tráelos; si no, empezamos con una valoración fisioterapéutica.",
    },
    {
      question: "¿Puedo cambiar o cancelar una cita?",
      answer:
        "Sí. Desde recepción online puedes pedir cambios y el equipo lo gestiona desde el área clínica.",
    },
    {
      question: "¿Cuánto dura una sesión?",
      answer:
        "La mayoría de sesiones duran 50 minutos. Reeducación postural dura 60 minutos.",
    },
  ];

  return (
    <section className="premium-section px-6 py-24 lg:px-12 lg:py-32">
      <div className="reveal-up mx-auto max-w-4xl">
        <span className="text-sage text-xs tracking-[0.18em] uppercase">
          Dudas frecuentes
        </span>
        <h2 className="font-display mt-3 text-3xl leading-tight lg:text-5xl">
          Antes de venir
        </h2>
        <div className="stagger-list border-border bg-card mt-10 divide-y rounded-xl border">
          {faqs.map((faq) => (
            <article key={faq.question} className="reveal-soft motion-row p-6">
              <h3 className="text-base font-medium">{faq.question}</h3>
              <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                {faq.answer}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCTA() {
  return (
    <section
      id="cta"
      className="premium-section section-dark bg-charcoal text-cream relative overflow-hidden px-6 py-28 lg:px-12 lg:py-40"
    >
      <div
        className="cta-orbit parallax-layer"
        data-parallax="20"
        aria-hidden="true"
      />
      <div className="reveal-scale relative mx-auto max-w-3xl text-center">
        <h2 className="font-display text-cream text-4xl leading-tight lg:text-6xl">
          Reserva tu cita en <span className="text-sage italic">FisioNova</span>
        </h2>
        <p className="text-cream/70 mt-6 text-lg">
          Nuestro equipo te ayuda a encontrar el tratamiento y la hora que mejor
          encajan contigo.
        </p>
        <a
          href="#chat"
          className="magic-button bg-cream text-charcoal hover:bg-sage hover:text-sage-foreground mt-10 inline-flex items-center gap-2 rounded-md px-6 py-3.5 text-sm font-medium transition-colors"
        >
          Reservar cita <ArrowRight className="h-4 w-4" />
        </a>
      </div>
    </section>
  );
}

function Footer({ demo }: { demo: boolean }) {
  function openCookieSettings() {
    window.dispatchEvent(new Event("fisionova-open-cookie-settings"));
  }

  return (
    <footer className="bg-charcoal border-cream/10 text-cream/60 border-t px-6 py-8 lg:px-12">
      <div className="mx-auto flex max-w-7xl flex-col gap-5 text-sm md:flex-row md:items-center md:justify-between">
        <div className="space-y-2">
          <p>FisioNova Clínica{demo ? " · Demo portfolio" : ""}</p>
          <div className="text-cream/45 flex flex-wrap items-center gap-3 text-xs">
            <a
              href="https://github.com/moisesvalero/fisionova"
              target="_blank"
              rel="noreferrer"
              className="hover:text-cream inline-flex items-center gap-1.5 transition-colors"
              aria-label="Repositorio de FisioNova en GitHub"
            >
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
              GitHub
            </a>
            <a
              href="https://moisesvalero.es/"
              target="_blank"
              rel="noreferrer"
              className="hover:text-cream inline-flex items-center gap-1.5 transition-colors"
              aria-label="Portfolio de Moisés Valero"
            >
              <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
              Portfolio
            </a>
          </div>
        </div>
        <div className="flex flex-wrap gap-4">
          <a href="#treatments" className="hover:text-cream transition-colors">
            Tratamientos
          </a>
          <a href="#contact" className="hover:text-cream transition-colors">
            Contacto
          </a>
          <Link
            href="/politica-cookies"
            className="hover:text-cream transition-colors"
          >
            Cookies
          </Link>
          <button
            type="button"
            className="hover:text-cream transition-colors"
            onClick={openCookieSettings}
          >
            Configurar cookies
          </button>
          {demo ? (
            <Link
              href="/medico?demo=1"
              className="hover:text-cream transition-colors"
            >
              Recepción de prueba
            </Link>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
