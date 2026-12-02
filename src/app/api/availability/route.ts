import { NextResponse } from "next/server";
import { z } from "zod";

import { withPublicAgenda } from "@/lib/receptionist/demo-session";
import { findAvailableSlots } from "@/lib/receptionist/agenda";
import { listAppointments } from "@/lib/receptionist/appointment-repository";
import { getBookingDates } from "@/lib/receptionist/calendar";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const input = z
    .object({
      treatmentId: z.enum(["general", "sports", "postural"]),
      date: z.iso.date().optional(),
    })
    .safeParse({
      treatmentId: query.get("treatmentId"),
      date: query.get("date") ?? undefined,
    });
  if (!input.success)
    return NextResponse.json(
      { error: "Fecha o tratamiento inválidos." },
      { status: 400 },
    );

  return withPublicAgenda(request, async () =>
    NextResponse.json({
      slots: findAvailableSlots(await listAppointments(), input.data),
      dates: getBookingDates(),
    }),
  );
}
