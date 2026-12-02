import { AsyncLocalStorage } from "node:async_hooks";

import type { DemoEmailEvent } from "./demo-email-queue";
import type { Appointment } from "./types";

export const demoContext = new AsyncLocalStorage<{
  appointments: Appointment[];
  baseline: Appointment[];
  emailEvents: DemoEmailEvent[];
}>();

export function isDemoSession() {
  return demoContext.getStore() !== undefined;
}

export function clearDemoEmailQueue() {
  const session = demoContext.getStore();
  if (session?.emailEvents.length) session.emailEvents = [];
}
