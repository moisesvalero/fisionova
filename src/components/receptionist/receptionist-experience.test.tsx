import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ReceptionistExperience } from "./receptionist-experience";

const firstSlot = {
  id: "slot-1",
  date: "2027-01-04",
  time: "10:00",
  treatmentId: "postural",
  therapistId: "alvaro",
};

const secondSlot = { ...firstSlot, id: "slot-2", time: "11:00" };
const patient = {
  patientName: "Alba Demo",
  patientEmail: "alba@example.test",
  patientPhone: "600000001",
};

function submitChat(message: string) {
  const input = screen.getByRole("textbox", {
    name: "Mensaje para recepción",
  });
  fireEvent.change(input, { target: { value: message } });
  fireEvent.click(screen.getByRole("button", { name: "Enviar mensaje" }));
}

beforeEach(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true;
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = false;
      },
    },
  });
});

afterEach(() => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  vi.unstubAllGlobals();
});

describe("ReceptionistExperience", () => {
  it("renders the public clinic page without exposing the private agenda", () => {
    render(<ReceptionistExperience />);

    expect(screen.getByText("moverte sin dolor")).toBeInTheDocument();
    expect(screen.getByText("Quiénes somos")).toBeInTheDocument();
    expect(screen.getAllByText("Equipo").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Contacto").length).toBeGreaterThan(0);
    expect(screen.getByText("Marta Ruiz")).toBeInTheDocument();
    expect(screen.getAllByText("Recepción online").length).toBeGreaterThan(0);
    expect(
      screen.getByText(/Clínica ficticia · Prueba con datos/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Agenda privada")).not.toBeInTheDocument();
    expect(screen.queryByText("Laura Gómez")).not.toBeInTheDocument();
  });

  it("wraps keyboard focus, closes with Escape and preserves the draft", () => {
    render(<ReceptionistExperience />);
    const trigger = screen.getByRole("button", {
      name: "Probar como paciente",
    });
    fireEvent.click(trigger);

    const close = screen.getByRole("button", { name: "Cerrar chat" });
    const send = screen.getByRole("button", { name: "Enviar mensaje" });
    const draft = screen.getByRole("textbox", {
      name: "Mensaje para recepción",
    });

    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(send).toHaveFocus();
    fireEvent.keyDown(send, { key: "Tab" });
    expect(close).toHaveFocus();
    fireEvent.change(draft, { target: { value: "Quiero consultar precios" } });
    fireEvent.keyDown(draft, { key: "Escape" });

    expect(trigger).toHaveFocus();
    expect(
      screen.queryByRole("button", { name: "Cerrar chat" }),
    ).not.toBeInTheDocument();
    fireEvent.click(trigger);
    expect(
      screen.getByRole("textbox", { name: "Mensaje para recepción" }),
    ).toHaveValue("Quiero consultar precios");
  });

  it("keeps the treatment and trial patient after an availability conflict", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ slots: [firstSlot], dates: [firstSlot.date] }),
      )
      .mockResolvedValueOnce(
        Response.json({ slots: [secondSlot] }, { status: 409 }),
      )
      .mockResolvedValueOnce(
        Response.json({
          demo: true,
          appointment: { ...secondSlot, id: "cita-demo", status: "pending" },
        }),
      );
    vi.stubGlobal("fetch", fetch);
    render(<ReceptionistExperience />);

    fireEvent.click(
      screen.getByRole("button", {
        name: /Ver huecos de Reeducación postural/,
      }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /Elegir.*10:00.*Álvaro/ }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Usar paciente de prueba" }),
    );
    expect(screen.getByRole("textbox", { name: "Nombre" })).toHaveValue(
      patient.patientName,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Enviar solicitud de cita" }),
    );

    expect(
      await screen.findByText(/Ese hueco acaba de ocuparse/),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Elegir.*11:00.*Álvaro/ }),
    );
    expect(screen.getByRole("textbox", { name: "Email" })).toHaveValue(
      patient.patientEmail,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Enviar solicitud de cita" }),
    );

    expect(
      await screen.findByText(/Solicitud recibida · Pendiente de confirmación/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ver esta solicitud en recepción" }),
    ).toHaveAttribute("href", "/medico?demo=1&appointment=cita-demo");
    expect(fetch.mock.calls[0]?.[0]).toBe(
      "/api/availability?treatmentId=postural",
    );
    expect(JSON.parse(fetch.mock.calls[2]?.[1].body)).toEqual({
      ...patient,
      slot: secondSlot,
      source: "direct",
    });
  });

  it("uses the chosen appointment only after explicit confirmation", async () => {
    const first = { ...firstSlot, id: "cita-1", status: "confirmed" };
    const second = { ...secondSlot, id: "cita-2", status: "confirmed" };
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          action: {
            type: "request_manage_booking",
            operation: "cancel",
            message: "Te ayudo a cancelar.",
          },
        }),
      )
      .mockResolvedValueOnce(Response.json({ appointments: [first, second] }))
      .mockResolvedValueOnce(
        Response.json({
          appointment: { ...second, status: "cancelled" },
          notification: "simulated",
        }),
      );
    vi.stubGlobal("fetch", fetch);
    render(<ReceptionistExperience />);

    fireEvent.click(
      screen.getByRole("button", { name: "Probar como paciente" }),
    );
    submitChat("Quiero cancelar una cita");
    fireEvent.click(
      await screen.findByRole("button", { name: "Usar paciente de prueba" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Buscar mis citas" }));
    const choices = await screen.findByRole("group", {
      name: "Elige la cita que quieres gestionar",
    });
    fireEvent.click(within(choices).getByRole("button", { name: /11:00/ }));
    expect(fetch).toHaveBeenCalledTimes(2);
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar cancelación de la cita" }),
    );

    expect(
      await screen.findByText(
        /Cita cancelada.*11:00.*aviso de esta demo es simulado/,
      ),
    ).toBeInTheDocument();
    expect(JSON.parse(fetch.mock.calls[2]?.[1].body)).toEqual({
      action: "patient_cancel",
      appointmentId: "cita-2",
      patientEmail: patient.patientEmail,
      patientPhone: patient.patientPhone,
    });
  });
});
