import { availableTimes, therapists, treatments } from "./demo-data";

const clinicTimeZone = "Europe/Madrid";
const bookingDays = 10;
const closingTime = "19:00";
const clinicClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: clinicTimeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const appointmentDateLabel = new Intl.DateTimeFormat("es-ES", {
  timeZone: "UTC",
  weekday: "long",
  month: "long",
  day: "numeric",
});

function getClinicClock(now: Date) {
  const parts = clinicClock.formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}`,
  };
}

export function getClinicDate(now = new Date()) {
  return getClinicClock(now).date;
}

export function addCalendarDays(date: string, days: number) {
  const day = new Date(date + "T12:00:00Z");
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

export function getWeekday(date: string) {
  return new Date(date + "T12:00:00Z").getUTCDay();
}

export function isCalendarDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + "T12:00:00Z");
  return (
    Number.isFinite(parsed.valueOf()) &&
    parsed.toISOString().slice(0, 10) === date
  );
}

export function formatRequestedDate(date?: string | null) {
  return date && isCalendarDate(date)
    ? appointmentDateLabel.format(new Date(date + "T12:00:00Z"))
    : null;
}

type DatedSlot = { date: string; time: string };

export function isFutureAppointment(slot: DatedSlot, now = new Date()) {
  const { date, time } = getClinicClock(now);
  return slot.date > date || (slot.date === date && slot.time > time);
}

export function getBookingDates(now = new Date()) {
  const { date: today, time } = getClinicClock(now);
  const dates: string[] = [];
  for (let offset = 0; dates.length < bookingDays; offset++) {
    const date = addCalendarDays(today, offset);
    const weekday = getWeekday(date);
    if (weekday === 0 || weekday === 6) continue;
    if (date > today || availableTimes.some((start) => start > time)) {
      dates.push(date);
    }
  }
  return dates;
}

function minutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours! * 60 + minutes!;
}

export function getBookableTimes(date: string, treatmentId: string, now: Date) {
  const duration = treatments.find(
    (item) => item.id === treatmentId,
  )?.durationMinutes;
  if (!duration) return [];
  const { date: today, time: currentTime } = getClinicClock(now);
  return availableTimes.filter(
    (time) =>
      (date > today || (date === today && time > currentTime)) &&
      minutes(time) + duration <= minutes(closingTime),
  );
}

export function isBookableSlot(
  slot: DatedSlot & { therapistId: string; treatmentId?: string },
  now = new Date(),
) {
  return (
    getBookingDates(now).includes(slot.date) &&
    therapists.some((therapist) => therapist.id === slot.therapistId) &&
    getBookableTimes(slot.date, slot.treatmentId ?? "general", now).includes(
      slot.time,
    )
  );
}
