import { describe, expect, it } from "vitest";

import { findAvailableSlots } from "./agenda";
import { getBookingDates, getClinicDate, isBookableSlot } from "./calendar";
import { inferRequestedDate } from "./fallback";

describe("Madrid appointment calendar", () => {
  it("uses the clinic date even when UTC is still on the previous day", () => {
    expect(getClinicDate(new Date("2026-03-29T22:30:00Z"))).toBe("2026-03-30");
  });

  it("offers ten business days across the end of the year", () => {
    const dates = getBookingDates(new Date("2026-12-31T19:00:00Z"));
    expect(dates).toHaveLength(10);
    expect(dates.slice(0, 3)).toEqual([
      "2027-01-01",
      "2027-01-04",
      "2027-01-05",
    ]);
  });

  it("starts on Monday after Friday closing", () => {
    const now = new Date("2026-12-04T18:00:00Z");
    expect(getBookingDates(now)[0]).toBe("2026-12-07");
    expect(findAvailableSlots([], { now })[0]?.date).toBe("2026-12-07");
  });

  it("offers only future starts today and checks the professional", () => {
    const now = new Date("2026-12-02T15:15:00Z");
    const slots = findAvailableSlots([], { date: "2026-12-02", now });
    expect(slots.map((slot) => slot.time)).toEqual([
      "17:00",
      "17:00",
      "18:00",
      "18:00",
    ]);
    expect(isBookableSlot({ ...slots[0]!, therapistId: "unknown" }, now)).toBe(
      false,
    );
  });

  it("interprets dates relative to Madrid and preserves a requested Saturday", () => {
    const now = new Date("2026-12-04T09:00:00Z");
    expect(inferRequestedDate("para mañana", now)).toBe("2026-12-05");
    expect(inferRequestedDate("el próximo jueves", now)).toBe("2026-12-10");
    expect(inferRequestedDate("mejor el 4/1", now)).toBe("2027-01-04");
  });
});

describe("availability outside the booking window", () => {
  it("does not offer slots on a Saturday", () => {
    const now = new Date("2026-12-04T09:00:00Z");
    expect(findAvailableSlots([], { date: "2026-12-05", now })).toEqual([]);
  });

  it("does not accept an invalid treatment or a nonstandard start", () => {
    const now = new Date("2026-12-04T09:00:00Z");
    const slot = { date: "2026-12-04", therapistId: "marta", time: "16:00" };
    expect(isBookableSlot(slot, now)).toBe(true);
    expect(isBookableSlot({ ...slot, treatmentId: "unknown" }, now)).toBe(
      false,
    );
    expect(isBookableSlot({ ...slot, time: "18:30" }, now)).toBe(false);
  });
});
