import { proposeAppointmentSlots } from "./agenda";
import {
  addCalendarDays,
  formatRequestedDate,
  getClinicDate,
  getWeekday,
  isCalendarDate,
} from "./calendar";
import { clinicProfile, treatments } from "./demo-data";
import type { Appointment, ReceptionAction } from "./types";

type FallbackContext = {
  completedBooking?: boolean;
  hasPendingSlotProposal?: boolean;
  pendingAppointmentTriage?: boolean;
  pendingTreatmentId?: string | null;
  requestedDate?: string | null;
};

function normalize(input: string) {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

function inferTreatmentId(text: string) {
  if (
    text.includes("deport") ||
    text.includes("correr") ||
    text.includes("rodilla") ||
    text.includes("tobillo") ||
    text.includes("lesion")
  ) {
    return "sports";
  }

  if (
    text.includes("postura") ||
    text.includes("espalda") ||
    text.includes("cuello") ||
    text.includes("cervical") ||
    text.includes("lumbar")
  ) {
    return "postural";
  }

  if (
    text.includes("dolor") ||
    text.includes("molest") ||
    text.includes("contractura") ||
    text.includes("fisio") ||
    text.includes("masaje")
  ) {
    return "general";
  }

  return null;
}

const weekdays = [
  "domingo",
  "lunes",
  "martes",
  "miercoles",
  "jueves",
  "viernes",
  "sabado",
];

export function inferRequestedDate(message: string, now = new Date()) {
  const text = normalize(message);
  const today = getClinicDate(now);
  const isoDate = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  if (isoDate && isCalendarDate(isoDate)) return isoDate;

  const shortDate =
    text.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/) ??
    text.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (shortDate) {
    const [, day, month, year] = shortDate;
    const suffix = `-${month!.padStart(2, "0")}-${day!.padStart(2, "0")}`;
    const currentYear = Number(today.slice(0, 4));
    const thisYear = `${currentYear}${suffix}`;
    const date = year
      ? `${year}${suffix}`
      : thisYear < today
        ? `${currentYear + 1}${suffix}`
        : thisYear;
    return isCalendarDate(date) ? date : null;
  }

  if (/\bpasado manana\b/.test(text)) return addCalendarDays(today, 2);
  if (/\bmanana\b/.test(text) && !/\b(?:la|por la|esta) manana\b/.test(text)) {
    return addCalendarDays(today, 1);
  }
  if (/\bhoy\b/.test(text)) return today;

  const words = text.split(/\W+/);
  const position = words.findIndex((word) => weekdays.includes(word));
  if (position === -1) return null;
  const offset =
    (weekdays.indexOf(words.at(position)!) - getWeekday(today) + 7) % 7;
  return addCalendarDays(
    today,
    offset || (position > 0 && words.at(position - 1) === "proximo" ? 7 : 0),
  );
}

export function getMedicalScopeReply(message: string): ReceptionAction | null {
  const text = normalize(message);
  if (!isSeriousMedicalMessage(text)) return null;
  return {
    type: "reply",
    message:
      "Esto es una demo ficticia de portfolio y no puede valorar urgencias ni dar diagnóstico. Si tienes síntomas fuertes, dificultad para respirar, dolor en el pecho o algo que te preocupe, llama a urgencias o acude a un centro sanitario real.",
  };
}

function isSeriousMedicalMessage(text: string) {
  return (
    text.includes("pecho") ||
    text.includes("respirar") ||
    text.includes("urgencia") ||
    text.includes("emergencia") ||
    text.includes("desmayo") ||
    text.includes("fiebre") ||
    text.includes("embaraz") ||
    text.includes("medic") ||
    text.includes("diagnost") ||
    text.includes("perdida de fuerza") ||
    text.includes("no puedo mover") ||
    text.includes("dolor fuerte")
  );
}

function isThanksMessage(text: string) {
  return (
    text.includes("gracias") ||
    text.includes("muchas gracias") ||
    text.includes("perfecto") ||
    text.includes("genial") ||
    text.includes("vale gracias")
  );
}

function getManageOperation(text: string): "cancel" | "modify" | null {
  if (
    text.includes("cancel") ||
    text.includes("anul") ||
    text.includes("borrar") ||
    text.includes("quitar")
  ) {
    return "cancel";
  }

  if (
    text.includes("cambiar") ||
    text.includes("modificar") ||
    text.includes("mover") ||
    text.includes("reprogram") ||
    text.includes("otra hora") ||
    text.includes("otro dia")
  ) {
    return "modify";
  }

  return null;
}

function wantsToAdjustActiveProposal(text: string) {
  return (
    text.includes("mejor") ||
    text.includes("otra") ||
    text.includes("otro") ||
    text.includes("cambiar") ||
    text.includes("modificar") ||
    text.includes("mover") ||
    text.includes("reprogram") ||
    text.includes("viernes") ||
    text.includes("jueves") ||
    text.includes("miercoles") ||
    text.includes("martes") ||
    text.includes("lunes")
  );
}

export function getFallbackReceptionAction(
  message: string,
  appointments: Appointment[],
  context: FallbackContext = {},
  now = new Date(),
): ReceptionAction {
  const text = normalize(message);
  const mentionedDate = inferRequestedDate(message, now);
  const requestedDate = mentionedDate ?? context.requestedDate ?? null;

  const medicalScopeReply = getMedicalScopeReply(message);
  if (medicalScopeReply) return medicalScopeReply;

  if (context.completedBooking && isThanksMessage(text)) {
    return {
      type: "reply",
      message: "A ti. Recibirás la confirmación por email. Que vaya muy bien.",
    };
  }

  if (
    context.hasPendingSlotProposal &&
    context.pendingTreatmentId &&
    (mentionedDate || wantsToAdjustActiveProposal(text))
  ) {
    const { slots, alternativeMessage } = proposeAppointmentSlots(
      appointments,
      context.pendingTreatmentId,
      requestedDate,
      now,
    );
    if (slots.length === 0) {
      return { type: "reply", message: alternativeMessage!, requestedDate };
    }
    const requestedDateLabel = formatRequestedDate(requestedDate);

    return {
      type: "propose_slots",
      message:
        alternativeMessage ??
        (requestedDateLabel
          ? `Claro, te miro opciones para el ${requestedDateLabel}. Elige la que mejor te venga.`
          : "Claro, te miro otras opciones con lo que ya me contaste. Elige la que mejor te venga."),
      slots,
      requestedDate,
    };
  }

  const manageOperation = getManageOperation(text);

  if (manageOperation) {
    return {
      type: "request_manage_booking",
      operation: manageOperation,
      requestedDate,
      message:
        manageOperation === "cancel"
          ? "Claro, te ayudo a anularla. Pásame el email y el teléfono con los que reservaste para localizar tu cita."
          : "Claro, te ayudo a cambiarla. Pásame el email y el teléfono con los que reservaste y miro tu cita.",
    };
  }

  if (context.pendingAppointmentTriage) {
    const treatmentId = inferTreatmentId(text) ?? "general";
    const { slots, alternativeMessage } = proposeAppointmentSlots(
      appointments,
      treatmentId,
      requestedDate,
      now,
    );
    if (slots.length === 0) {
      return { type: "reply", message: alternativeMessage!, requestedDate };
    }
    const requestedDateLabel = formatRequestedDate(requestedDate);

    return {
      type: "propose_slots",
      message:
        alternativeMessage ??
        (requestedDateLabel
          ? `Vale, con eso ya te enseño huecos para el ${requestedDateLabel}. Elige el que mejor te venga y lo dejamos apuntado.`
          : "Vale, con eso ya te enseño huecos que pueden encajar. Elige el que mejor te venga y lo dejamos apuntado."),
      slots,
      requestedDate,
    };
  }

  if (
    text.includes("precio") ||
    text.includes("cuanto cuesta") ||
    text.includes("tarifa")
  ) {
    const prices = treatments
      .map((item) => `${item.name}: ${item.price} euros`)
      .join(", ");

    return {
      type: "reply",
      message: `Claro, te cuento. Las sesiones van así: ${prices}. Si me dices qué te pasa, te oriento mejor.`,
    };
  }

  if (text.includes("horario")) {
    return {
      type: "reply",
      message: `Abrimos ${clinicProfile.openingHours}. Si quieres, miro un hueco que te venga bien.`,
    };
  }

  if (
    text.includes("donde") ||
    text.includes("ubicacion") ||
    text.includes("direccion")
  ) {
    return {
      type: "reply",
      message: `Estamos en ${clinicProfile.address}. También puedes llamarnos al ${clinicProfile.phone}.`,
    };
  }

  if (text.includes("tratamiento") || text.includes("servicio")) {
    const serviceList = treatments
      .map((item) => `${item.name}: ${item.description}`)
      .join(" ");

    return {
      type: "reply",
      message: `Trabajamos sobre todo esto: ${serviceList} Si me cuentas qué notas, te digo cuál encaja mejor.`,
    };
  }

  if (text.includes("cancel")) {
    return {
      type: "reply",
      message:
        "Puedo ayudarte a cancelar una cita. Selecciona una cita en la agenda y usa cancelar; te preparo también el email de cancelación.",
    };
  }

  if (
    text.includes("cita") ||
    text.includes("reserv") ||
    text.includes("hueco")
  ) {
    const treatmentId = inferTreatmentId(text);

    if (!treatmentId) {
      return {
        type: "reply",
        message:
          "Claro, te ayudo. Antes de mirar hora, cuéntame qué te molesta o qué quieres tratar.",
        requestedDate,
      };
    }

    const { slots, alternativeMessage } = proposeAppointmentSlots(
      appointments,
      treatmentId,
      requestedDate,
      now,
    );
    if (slots.length === 0) {
      return { type: "reply", message: alternativeMessage!, requestedDate };
    }
    const requestedDateLabel = formatRequestedDate(requestedDate);

    return {
      type: "propose_slots",
      message:
        alternativeMessage ??
        (requestedDateLabel
          ? `Perfecto, para el ${requestedDateLabel} tengo estos huecos. Elige el que mejor te venga y lo dejamos apuntado.`
          : "Perfecto, con lo que me cuentas estos huecos pueden encajar bien. Elige el que mejor te venga y lo dejamos apuntado."),
      slots,
      requestedDate,
    };
  }

  return {
    type: "reply",
    message:
      "Soy Virgi, la recepcionista de FisioNova. Puedo ayudarte con citas, precios, tratamientos, horarios y ubicación.",
  };
}
