# Verificación de FisioNova

El punto de partida es el commit `d60d09d`. La entrega se ensaya con Node 22, pnpm 10.24, la compilación de producción de Next.js y datos ficticios. El despliegue local usa memoria del proceso, reglas locales y correos de ejemplo.

## Recorrido del portafolio

1. Abrir **Probar como paciente**, pedir fisioterapia deportiva y elegir un hueco.
2. Rellenar los datos sintéticos, enviar la solicitud y comprobar que aparece como pendiente.
3. Abrir la misma cita en recepción, confirmar y previsualizar el correo. Volver a cargar la página para comprobar el historial.
4. Probar también el acceso directo desde Reeducación postural. Desde el chat, gestionar dos citas futuras y cancelar solo la seleccionada.

## Qué se comprueba

| Área          | Comprobación                                                                                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Privacidad    | Contrato de respuestas públicas con campos permitidos, rechazo de acceso privado sin PIN y separación de sesiones.                                                          |
| Fechas        | Hora de Madrid, fin de semana, cambio de año, horario de verano y citas pasadas.                                                                                            |
| Correo        | Abrir el enlace sin mutación, confirmar mediante acción explícita, detectar enlace obsoleto y conservar la cita tras un fallo de entrega.                                   |
| Demo          | Dos sesiones que reservan el mismo hueco, exclusividad dentro de una sesión, reinicio aislado y transporte simulado.                                                        |
| Accesibilidad | Foco inicial, permanencia del foco en el chat, cierre con Escape, retorno al activador y navegación móvil a 390 px en Chromium.                                             |
| Virgi         | 24 pruebas deterministas. 14 de reglas y correo y 10 de la ruta API. Cubren reserva, fechas, modificaciones, derivación, respuesta inválida, demora y caída de proveedores. |
| Dependencias  | Auditoría directa del árbol de producción y del árbol completo. La segunda conserva 5 avisos moderados, con umbral de fallo en alto o crítico.                              |

La capa persistente usa un proyecto de Supabase dedicado a la demo y una actualización condicionada a la revisión de la sesión. La migración y el funcionamiento multiinstancia quedan para verificación en el entorno de destino. Las comprobaciones de este informe usan el backend en memoria. Tampoco incluyen VoiceOver, Safari ni proveedores reales de IA o correo.

## Inventario de Knip

Knip señala dos módulos de Sanity y sus dependencias, dos clientes auxiliares de Supabase y un panel anterior sin entrada activa. Su retirada de la plantilla se puede tratar como limpieza independiente. También señala dependencias usadas fuera del grafo que analiza, como `lint-staged` en el hook y Tailwind en CSS, y algunos exports auxiliares. Playwright ya tiene un flujo de ejecución en CI.
