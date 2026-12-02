import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { resetAgenda } from "./agenda";
import { canUseDoctorAgenda, hasPersistentAgenda } from "./doctor-access";
import { demoContext } from "./demo-context";
import type { DemoEmailEvent } from "./demo-email-queue";
import type { Appointment } from "./types";

const COOKIE = "fisionova_demo";
const SESSION_SECONDS = 24 * 60 * 60;
const MAX_MEMORY_SESSIONS = 5000;

type DemoRecord = {
  appointments: Appointment[];
  email_events: DemoEmailEvent[];
  revision: number;
  expires_at: string;
};

const store = globalThis as typeof globalThis & {
  __fisionovaSessions?: Map<string, DemoRecord>;
};
const sessions = (store.__fisionovaSessions ??= new Map());
const scopedBackend = () => {
  const {
    DEMO_SUPABASE_URL,
    DEMO_SUPABASE_PUBLISHABLE_KEY,
    DEMO_SUPABASE_ACCESS_KEY,
  } = env;
  if (!DEMO_SUPABASE_PUBLISHABLE_KEY && !DEMO_SUPABASE_ACCESS_KEY) return null;
  if (
    !DEMO_SUPABASE_URL ||
    !DEMO_SUPABASE_PUBLISHABLE_KEY ||
    !DEMO_SUPABASE_ACCESS_KEY
  ) {
    throw new Error("Incomplete scoped demo storage configuration");
  }
  const database = createClient(
    DEMO_SUPABASE_URL,
    DEMO_SUPABASE_PUBLISHABLE_KEY,
    {
      auth: { persistSession: false },
    },
  );

  return async (
    operation: "load" | "create" | "save",
    id: string,
    body?: Partial<DemoRecord>,
  ) => {
    const { data, error } = await database.rpc("fisionova_demo_session", {
      operation,
      session_id: id,
      access_key: DEMO_SUPABASE_ACCESS_KEY,
      ...(body && { body }),
    });
    if (error) throw error;
    return data as unknown;
  };
};
const backend = () => {
  if (!env.DEMO_SUPABASE_URL || !env.DEMO_SUPABASE_SERVICE_ROLE_KEY) {
    if (env.DEMO_SUPABASE_URL || env.DEMO_SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error("Incomplete demo storage configuration");
    }
    return null;
  }
  return createClient(
    env.DEMO_SUPABASE_URL,
    env.DEMO_SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: { persistSession: false },
    },
  ).from("fisionova_demo_sessions");
};

async function load(id: string) {
  const scoped = scopedBackend();
  if (scoped) return (await scoped("load", id)) as DemoRecord | null;
  const table = backend();
  if (!table) {
    const record = sessions.get(id);
    return record && Date.parse(record.expires_at) > Date.now() ? record : null;
  }

  const { data, error } = await table
    .select("appointments, email_events, revision, expires_at")
    .eq("id", id)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw error;
  return data as DemoRecord | null;
}

async function create(id: string, record: DemoRecord) {
  const scoped = scopedBackend();
  if (scoped) {
    await scoped("create", id, record);
    return;
  }
  const table = backend();
  if (!table) {
    if (sessions.size >= MAX_MEMORY_SESSIONS) {
      for (const [key, value] of sessions) {
        if (Date.parse(value.expires_at) <= Date.now()) sessions.delete(key);
      }
    }
    if (sessions.size >= MAX_MEMORY_SESSIONS)
      throw new Error("Demo capacity reached");
    sessions.set(id, record);
    return;
  }

  const { error } = await table.insert({ id, ...record });
  if (error) throw error;
}

async function save(
  id: string,
  record: DemoRecord,
  appointments: Appointment[],
  emailEvents: DemoEmailEvent[],
) {
  const scoped = scopedBackend();
  if (scoped) {
    return (
      (await scoped("save", id, {
        appointments,
        email_events: emailEvents,
        revision: record.revision,
      })) === true
    );
  }
  const table = backend();
  const next = {
    ...record,
    appointments,
    email_events: emailEvents,
    revision: record.revision + 1,
  };
  if (!table) {
    if (sessions.get(id)?.revision !== record.revision) return false;
    sessions.set(id, next);
    return true;
  }

  const { data, error } = await table
    .update({
      appointments,
      email_events: next.email_events,
      revision: next.revision,
    })
    .eq("id", id)
    .eq("revision", record.revision)
    .gt("expires_at", new Date().toISOString())
    .select("id")
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export function withPublicAgenda(
  request: Request,
  handler: () => Promise<NextResponse>,
) {
  if (env.PUBLIC_BOOKING_MODE === "demo")
    return withDemoSession(request, handler);
  if (!hasPersistentAgenda() || !canUseDoctorAgenda()) {
    return Promise.resolve(
      NextResponse.json(
        { error: "No se puede usar la agenda en este momento." },
        { status: 503 },
      ),
    );
  }
  return handler();
}

export async function withDemoSession(
  request: Request,
  handler: () => Promise<NextResponse>,
) {
  try {
    const match = request.headers
      .get("cookie")
      ?.match(/(?:^|;\s*)fisionova_demo=([a-f0-9]{64})(?=;|$)/);
    let id = match?.[1] ?? "";
    let record = id ? await load(id) : null;
    const fresh = !record;
    if (!record) {
      id = randomBytes(32).toString("hex");
      record = {
        appointments: resetAgenda(),
        email_events: [],
        revision: 0,
        expires_at: new Date(Date.now() + SESSION_SECONDS * 1000).toISOString(),
      };
      await create(id, record);
    }

    const baselineEmailEvents = record.email_events ?? [];
    const context = {
      appointments: record.appointments,
      baseline: record.appointments,
      emailEvents: baselineEmailEvents,
    };
    const response = await demoContext.run(context, handler);
    if (
      response.ok &&
      (context.appointments !== context.baseline ||
        context.emailEvents !== baselineEmailEvents)
    ) {
      if (
        !(await save(id, record, context.appointments, context.emailEvents))
      ) {
        return NextResponse.json(
          {
            error:
              "La agenda ha cambiado. Actualiza los huecos y vuelve a intentarlo.",
          },
          { status: 409 },
        );
      }
    }

    if (fresh) {
      response.cookies.set(COOKIE, id, {
        httpOnly: true,
        sameSite: "strict",
        secure: new URL(request.url).protocol === "https:",
        path: "/",
        maxAge: SESSION_SECONDS,
      });
    }
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return NextResponse.json(
      { error: "La agenda de ejemplo no está disponible en este momento." },
      { status: 503 },
    );
  }
}
