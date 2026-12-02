import { expect, test } from "playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Rechazar", exact: true }).click();
});

test("solicitud por chat, recepción y correo de ejemplo", async ({
  page,
}, testInfo) => {
  const virgi = page.getByRole("button", { name: /^Habla con Virgi/ });
  await expect(
    page.getByRole("button", { name: "Probar como paciente" }),
  ).toHaveCount(0);
  await expect(virgi).toHaveCount(1);
  await virgi.click();
  const chat = page.getByRole("dialog", { name: "Chat de recepción" });
  await expect(chat).toBeVisible();
  await chat
    .getByRole("textbox", { name: "Mensaje para recepción" })
    .fill("Quiero cita de fisioterapia deportiva");
  await chat.getByRole("button", { name: "Enviar mensaje" }).click();
  await chat
    .getByRole("button", { name: /^Elegir/ })
    .first()
    .click();
  await chat.getByRole("button", { name: "Usar paciente de prueba" }).click();
  await chat.getByRole("button", { name: "Enviar solicitud de cita" }).click();
  await expect(
    chat.getByText("Solicitud recibida · Pendiente de confirmación"),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("01-solicitud.png"),
    animations: "disabled",
  });
  await chat
    .getByRole("link", { name: "Ver esta solicitud en recepción" })
    .click();
  await expect(page).toHaveURL(/medico\?demo=1&appointment=/);
  await page
    .getByRole("button", { name: "Confirmar cita", exact: true })
    .click();
  const preview = page.getByRole("button", {
    name: "Ver correo de ejemplo",
    exact: true,
  });
  await expect(preview).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("02-recepcion.png"),
    animations: "disabled",
  });
  await preview.click();
  await expect(
    page.getByRole("heading", { name: /correo de ejemplo/i }),
  ).toBeVisible();
  await page
    .frameLocator("iframe")
    .getByRole("heading", { name: "Cita confirmada" })
    .first()
    .waitFor({ state: "visible" });
  await page.screenshot({
    path: testInfo.outputPath("03-correo.png"),
    animations: "disabled",
  });
  await page.reload();
  await page
    .getByRole("button", { name: "Ver correo de ejemplo", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: /correo de ejemplo/i }),
  ).toBeVisible();
});

test("foco, Escape y navegación móvil", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const trigger = page.getByRole("button", { name: /^Habla con Virgi/ });
  await trigger.click();
  const chat = page.getByRole("dialog", { name: "Chat de recepción" });
  await expect(chat.getByRole("button", { name: "Cerrar chat" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(
    chat.getByRole("button", { name: "Enviar mensaje" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(chat).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await page.getByRole("button", { name: "Abrir menú" }).click();
  await expect(
    page.getByRole("button", { name: "Cerrar menú" }),
  ).toHaveAttribute("aria-expanded", "true");
});

test("conserva el tratamiento al reservar desde su tarjeta", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "Ver huecos de Reeducación postural" })
    .click();
  const chat = page.getByRole("dialog");
  await chat
    .getByRole("button", { name: /^Elegir/ })
    .first()
    .click();
  await chat.getByRole("button", { name: "Usar paciente de prueba" }).click();
  await chat.getByRole("button", { name: "Enviar solicitud de cita" }).click();
  await expect(
    chat.getByText("Solicitud recibida · Pendiente de confirmación"),
  ).toBeVisible();
  await expect(chat.getByText(/Reeducación postural/i).last()).toBeVisible();
});

test("elige cuál de dos citas cancelar", async ({ page }) => {
  const available = await page.request.get(
    "/api/availability?treatmentId=general",
  );
  const { slots } = await available.json();
  expect(slots.length).toBeGreaterThan(1);
  const receipts: { id: string }[] = [];
  for (const slot of slots.slice(0, 2)) {
    const response = await page.request.post("/api/appointments", {
      data: { slot },
    });
    expect(response.ok()).toBeTruthy();
    receipts.push((await response.json()).appointment);
  }

  await page.getByRole("button", { name: /^Habla con Virgi/ }).click();
  const chat = page.getByRole("dialog", { name: "Chat de recepción" });
  await chat
    .getByRole("textbox", { name: "Mensaje para recepción" })
    .fill("Quiero cancelar mi cita");
  await chat.getByRole("button", { name: "Enviar mensaje" }).click();
  await chat.getByRole("button", { name: "Usar paciente de prueba" }).click();
  await chat.getByRole("button", { name: "Buscar mis citas" }).click();
  const choices = chat
    .getByRole("group", { name: "Elige la cita que quieres gestionar" })
    .getByRole("button");
  await expect(choices).toHaveCount(2);
  await choices.nth(1).click();
  await chat
    .getByRole("button", { name: "Confirmar cancelación de la cita" })
    .click();
  await expect(chat.getByText(/Cita cancelada ·/)).toBeVisible();

  const response = await page.request.get("/api/appointments", {
    headers: { "x-demo-reception": "1" },
  });
  const { appointments } = await response.json();
  expect(
    appointments.filter((a: { id: string }) =>
      receipts.some((b) => b.id === a.id),
    ),
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: receipts[0].id, status: "pending" }),
      expect.objectContaining({ id: receipts[1].id, status: "cancelled" }),
    ]),
  );
});
