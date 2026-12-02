import { NextResponse } from "next/server";

import { verifyAppointmentActionToken } from "@/lib/receptionist/action-token";
import { respondToAppointment } from "@/lib/receptionist/appointment-response";
import { therapists, treatments } from "@/lib/receptionist/demo-data";

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function htmlResponse(title: string, message: string, status = 200, form = "") {
  return new NextResponse(
    `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="margin:0;font-family:Verdana,sans-serif;background:#f4f0e8;color:#22312d;display:grid;min-height:100vh;place-items:center;box-sizing:border-box;padding:24px;"><main style="max-width:560px;background:#fffaf2;border:1px solid #e1dacd;border-radius:18px;padding:28px;"><p style="margin:0 0 8px;color:#516c5e;font-size:12px;">FisioNova Clínica</p><h1 style="margin:0 0 12px;font-family:Georgia,serif;font-size:32px;font-weight:500;">${title}</h1><p style="margin:0;line-height:1.6;">${message}</p>${form}</main></body></html>`,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex, nofollow",
      },
    },
  );
}

async function handleResponse(token: string | null, save: boolean) {
  const payload = token ? verifyAppointmentActionToken(token) : null;
  if (!payload || !token) {
    return htmlResponse(
      "Enlace caducado o no válido",
      "Contacta con recepción para gestionar tu cita.",
      400,
    );
  }

  try {
    const result = await respondToAppointment(payload, save);
    const cancel = payload.action === "cancel";

    switch (result.kind) {
      case "missing":
        return htmlResponse(
          "Cita no encontrada",
          "Contacta con recepción para comprobar tu solicitud.",
          404,
        );
      case "stale":
        return htmlResponse(
          "Enlace anterior a la cita actual",
          "Revisa tu mensaje más reciente o contacta con recepción.",
          409,
        );
      case "inactive":
        return htmlResponse(
          "Cita no activa",
          "Contacta con recepción para consultar el estado de la cita.",
          409,
        );
      case "conflict":
        return htmlResponse(
          "La cita acaba de cambiar",
          "Vuelve a abrir el enlace para comprobar su estado.",
          409,
        );
      case "already":
        return htmlResponse(
          cancel ? "Cita cancelada" : "Cita confirmada",
          cancel
            ? "La cita ya estaba cancelada."
            : "La cita ya estaba confirmada.",
        );
      case "updated":
        return htmlResponse(
          cancel ? "Cita cancelada" : "Cita confirmada",
          cancel
            ? "Hemos cancelado tu cita. Puedes contactar con recepción para pedir otra hora."
            : "Tu respuesta se ha guardado. Te esperamos en FisioNova.",
        );
      case "ready": {
        const { appointment } = result;
        const treatment =
          treatments.find((item) => item.id === appointment.treatmentId)
            ?.name ?? "Fisioterapia";
        const therapist =
          therapists.find((item) => item.id === appointment.therapistId)
            ?.name ?? "Equipo de fisioterapia";
        const action = cancel ? "Cancelar cita" : "Confirmar cita";
        return htmlResponse(
          cancel
            ? "Revisa la cita que quieres cancelar"
            : "Revisa la cita que quieres confirmar",
          escapeHtml(
            `${treatment} con ${therapist}. Fecha ${appointment.date} a las ${appointment.time}.`,
          ),
          200,
          `<form action="/api/appointments/respond" method="post" style="margin-top:20px"><input type="hidden" name="token" value="${escapeHtml(token)}"><button type="submit" style="background:#22312d;color:#fffaf2;border:0;border-radius:8px;padding:12px 16px;font:inherit;cursor:pointer">${action}</button></form>`,
        );
      }
    }
  } catch {
    return htmlResponse(
      "No se pudo consultar la cita",
      "Intenta abrir el enlace de nuevo en unos minutos o contacta con recepción.",
      503,
    );
  }
}

export function GET(request: Request) {
  return handleResponse(new URL(request.url).searchParams.get("token"), false);
}

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const token = form?.get("token");
  return handleResponse(typeof token === "string" ? token : null, true);
}
