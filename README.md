# FisioNova Clínica

[![Demo en Vercel](https://img.shields.io/badge/Demo-Vercel-black?logo=vercel)](https://proyecto-ia-recepcionista.vercel.app/)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![License](https://img.shields.io/badge/license-Source--Available%20Noncommercial-lightgrey)

Caso de estudio de una clínica ficticia con recepción conversacional y una agenda operativa. Una misma solicitud pasa de Virgi o del formulario directo a recepción y al correo de ejemplo.

[Abrir demo pública](https://proyecto-ia-recepcionista.vercel.app/) · [Ver el recorrido grabado](docs/recorrido-fisionova.mp4)

![Captura de FisioNova Clinica](docs/images/home-screenshot.png)

## Recorrido de dos minutos

1. Pulsa **Probar como paciente** y escribe «Quiero una cita de fisioterapia deportiva». Si ya sabes qué tratamiento quieres, pulsa **Ver huecos** en su tarjeta.
2. Elige un hueco, pulsa **Usar paciente de prueba** y envía la solicitud. Verás su fecha, tratamiento y estado pendiente.
3. Pulsa **Ver esta solicitud en recepción**. El panel abre esa cita y permite confirmarla.
4. Abre **Ver correo de ejemplo**. El historial y la agenda siguen disponibles al recargar la sesión. Puedes reiniciar tu agenda de ejemplo desde recepción.

La demo utiliza una clínica y pacientes ficticios. El modo de portafolio guarda solicitudes con una identidad sintética y genera correos de ejemplo.

## Arquitectura

```mermaid
flowchart LR
    A["Chat con Virgi"] --> B["Intención estructurada y reglas locales"]
    C["Ver huecos por tratamiento"] --> D["Disponibilidad validada en el servidor"]
    B --> D
    D --> E["Solicitud pendiente"]
    E --> F["Recepción confirma la misma cita"]
    F --> G["Correo de ejemplo en la demo"]
    F --> H["Correo transaccional en modo persistente"]
```

- **Disponibilidad.** Agenda móvil de diez días laborables en `Europe/Madrid`. El servidor valida profesional, tratamiento, horario y disponibilidad al escribir. La confirmación permanece en recepción.
- **IA.** Gemini y OpenRouter están disponibles si se configuran sus claves. Las reglas locales cubren el recorrido administrativo y se ejecutan también si los proveedores fallan.
- **Agenda.** Next.js App Router, React, TypeScript, Tailwind, Zod y Supabase opcional. En la demo, una cookie opaca vincula al visitante con su propia agenda durante 24 horas. Las actualizaciones del almacenamiento compartido verifican la versión de la sesión.
- **Privacidad.** El flujo de paciente devuelve solo los campos necesarios de sus citas. Los enlaces de correo muestran un resumen antes de aplicar una acción explícita. El reinicio de la demo se limita a su sesión.
- **Correo.** Las vistas previas representan la plantilla generada y nunca se envían a través de Resend. El flujo persistente puede enviar avisos y permite reintentar un envío fallido desde recepción.

## Arranque local

```sh
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm run dev
```

Abre [FisioNova local](http://localhost:3000). La demo funciona sin servicios externos y utiliza memoria del proceso. El panel de demostración está en `/medico?demo=1`. Usa un navegador distinto o un contexto privado para abrir otra agenda independiente.

## Configuración de despliegue

| Destino                                    | Configuración                                                                                                                                                                                                                                                          |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portafolio                                 | `PUBLIC_BOOKING_MODE=demo` y `NEXT_PUBLIC_APP_URL` con el dominio publicado. Para conservar sesiones en varias instancias, configura el almacenamiento de demostración descrito abajo.                                                                                 |
| Panel persistente                          | Configura el Supabase de la agenda con `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`. Revisa `supabase/appointments.sql` en una copia de prueba antes de aplicarlo y configura un PIN fuerte y un secreto de firma independiente de al menos 32 caracteres. |
| Citas públicas sobre la agenda persistente | Activa expresamente `PUBLIC_BOOKING_MODE=persistent` cuando el flujo y la agenda compartida estén preparados. Mantén las claves de la demo separadas de las persistentes.                                                                                              |
| Correo persistente                         | Configura `RESEND_API_KEY`, `RESEND_FROM_EMAIL` y, si procede, `RESEND_REPLY_TO_EMAIL`. Para pruebas de entrega usa `RESEND_TEST_RECIPIENT` con un buzón controlado.                                                                                                   |
| IA opcional                                | Configura `GEMINI_API_KEY` o `OPENROUTER_API_KEY` y el modelo correspondiente para usar un proveedor externo.                                                                                                                                                          |

### Almacenamiento de demostración

Ejecuta `supabase/demo-sessions.sql` y configura `DEMO_SUPABASE_URL`. Elige las credenciales según el alcance del proyecto:

- En un proyecto dedicado, configura `DEMO_SUPABASE_SERVICE_ROLE_KEY` solo en el servidor.
- En un proyecto compartido, ejecuta después `supabase/demo-scoped-access.sql`. Genera una clave aleatoria de 32 bytes en hexadecimal y registra el SHA-256 de su representación textual en `fisionova_private.demo_access`. Configura `DEMO_SUPABASE_PUBLISHABLE_KEY` con la clave publicable del proyecto y `DEMO_SUPABASE_ACCESS_KEY` con la clave privada generada, como secreto de Vercel. La función de acceso solo puede operar sobre las sesiones de FisioNova.

Para rotar la clave privada, añade el digest nuevo, redepliega con el secreto nuevo y retira el digest anterior después de verificar el despliegue. Configura la limpieza periódica de sesiones caducadas en el entorno de destino.

Los enlaces de cita firmados con una clave retirada deberán emitirse de nuevo. Para volver atrás tras publicar, conserva una versión que ya incluya el aislamiento de datos y el reinicio seguro. Si falla solo la entrada guiada, se puede retirar ese acceso sin revertir los arreglos de privacidad.

## Verificación

```sh
pnpm run verify
pnpm exec playwright install chromium
pnpm run test:e2e
pnpm run eval:virgi
```

`verify` comprueba formato, lint, tipos, tests, build y auditorías del árbol de producción y del árbol completo. Las pruebas de navegador arrancan el build local. `eval:virgi` usa conversaciones sintéticas y proveedores simulados, con reloj fijado en los casos temporales, y se puede repetir sin claves.

La evaluación cubre intención de reserva y cambio, consulta de información, derivación de consultas médicas fuera del alcance de recepción, respuestas inválidas y caída del proveedor. Los resultados detallados de la entrega están en [Verificación de FisioNova](docs/verificacion.md).

## Licencia

Este proyecto es **source-available no comercial**. El codigo se puede ver,
estudiar, bifurcar y adaptar para aprendizaje, evaluacion tecnica y portfolio,
pero no se puede usar para ganar dinero sin permiso escrito del autor.

Licencia base: PolyForm Noncommercial License 1.0.0.

No esta permitido, sin permiso escrito de Moises Valero:

- Revender este proyecto o versiones modificadas.
- Usarlo para entregar un trabajo pagado a un cliente.
- Desplegarlo como producto de pago, SaaS, plantilla, starter kit o white-label.
- Integrarlo en un producto o servicio comercial.
- Presentarlo como producto comercial propio.

Para licencia comercial, contratacion o colaboracion: [https://moisesvalero.es/](https://moisesvalero.es/).

Ver [LICENSE](LICENSE).
