import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getBookingDates } from "@/lib/receptionist/calendar";
import type { Appointment } from "@/lib/receptionist/types";

import {
  didAppointmentFreeSlot,
  DoctorAgenda,
  getResponsePendingToggleStatus,
} from "./doctor-agenda";

describe("doctor agenda response pending toggle", () => {
  it("marks a normal appointment as awaiting response", () => {
    expect(getResponsePendingToggleStatus("confirmed")).toBe(
      "awaiting_response",
    );
  });

  it("returns an awaiting response appointment to confirmed", () => {
    expect(getResponsePendingToggleStatus("awaiting_response")).toBe(
      "confirmed",
    );
  });

  it("detects when editing an appointment frees its old calendar slot", () => {
    expect(
      didAppointmentFreeSlot(
        { date: "2026-06-01", time: "10:00", therapistId: "marta" },
        { date: "2026-06-01", time: "11:00", therapistId: "marta" },
      ),
    ).toBe(true);
  });
});

describe("doctor agenda demo tour", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("opens the selected demo request and retries a failed email without changing the saved appointment", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    const request: Appointment = {
      id: "apt-tour",
      patientName: "Alba Demo",
      patientEmail: "alba@example.test",
      patientPhone: "600000001",
      status: "pending",
      date: getBookingDates()[0]!,
      time: "15:00",
      therapistId: "marta",
      treatmentId: "general",
    };
    let emailCalls = 0;
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/email") {
        if (init?.method !== "POST") return Response.json({ emails: [] });
        emailCalls += 1;
        return Response.json(
          emailCalls === 1
            ? { status: "failed" }
            : {
                status: "simulated",
                email: {
                  subject: "Cita confirmada",
                  body: "Detalles de la cita",
                  html: "<h1>Cita confirmada</h1>",
                },
              },
        );
      }
      return Response.json({
        appointments: [
          {
            ...request,
            status: init?.method === "PATCH" ? "confirmed" : request.status,
          },
        ],
      });
    });
    vi.stubGlobal("fetch", fetch);

    render(<DoctorAgenda demo targetAppointmentId={request.id} />);

    const visit = await screen.findByRole("dialog", { name: "Alba Demo" });
    fireEvent.click(
      within(visit).getByRole("button", { name: "Confirmar cita" }),
    );
    expect(
      await within(visit).findByText(/aviso ha fallado/),
    ).toBeInTheDocument();
    fireEvent.click(
      within(visit).getByRole("button", { name: "Ver correo de ejemplo" }),
    );

    const emails = screen.getByRole("dialog", { name: "Correo de ejemplo" });
    fireEvent.click(
      within(emails).getByRole("button", { name: "Reintentar aviso" }),
    );
    expect(
      await within(emails).findByTitle("Cita confirmada"),
    ).toBeInTheDocument();
    expect(
      fetch.mock.calls.filter(
        ([url, init]) =>
          url === "/api/appointments" && init?.method === "PATCH",
      ),
    ).toHaveLength(1);
    expect(
      fetch.mock.calls.every(
        ([, init]) =>
          new Headers(init?.headers).get("x-demo-reception") === "1",
      ),
    ).toBe(true);
  });
});
