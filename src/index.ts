/**
 * Meetup RSVP API
 * Demo for "Green Tests, Broken APIs: Can We Trust AI-Written API Tests?"
 *
 * BUGS = "on"  -> four planted bugs are active (see BUG #1..#4 below)
 * BUGS = "off" -> behaviour matches openapi.yaml
 */

export interface Env {
  DB: D1Database;
  BUGS?: string;
}

type RsvpStatus = "confirmed" | "waitlisted" | "cancelled";

interface EventRow {
  id: string;
  title: string;
  capacity: number;
  starts_at: string;
  created_at: string;
}

interface RsvpRow {
  id: number;
  event_id: string;
  email: string;
  name: string;
  status: RsvpStatus;
  created_at: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// ---------- helpers ----------

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function error(status: number, code: string, message: string): Response {
  return json({ error: { code, message } }, status);
}

async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function newEventId(): string {
  return "evt_" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}

async function getEvent(env: Env, id: string): Promise<EventRow | null> {
  return env.DB.prepare("SELECT * FROM events WHERE id = ?").bind(id).first<EventRow>();
}

async function countByStatus(env: Env, eventId: string, status: RsvpStatus): Promise<number> {
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM rsvps WHERE event_id = ? AND status = ?",
  )
    .bind(eventId, status)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

async function countAll(env: Env, eventId: string): Promise<number> {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM rsvps WHERE event_id = ?")
    .bind(eventId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

async function eventView(env: Env, ev: EventRow, bugs: boolean) {
  const confirmed = await countByStatus(env, ev.id, "confirmed");
  const waitlisted = await countByStatus(env, ev.id, "waitlisted");

  let remaining: number;
  if (bugs) {
    // BUG #3: cancelled RSVPs are still counted, so seats never come back.
    remaining = Math.max(0, ev.capacity - (await countAll(env, ev.id)));
  } else {
    remaining = Math.max(0, ev.capacity - confirmed);
  }

  return {
    id: ev.id,
    title: ev.title,
    capacity: ev.capacity,
    starts_at: ev.starts_at,
    confirmed_count: confirmed,
    waitlist_count: waitlisted,
    remaining,
  };
}

async function waitlistPosition(env: Env, eventId: string, rsvpId: number): Promise<number> {
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM rsvps WHERE event_id = ? AND status = 'waitlisted' AND id <= ?",
  )
    .bind(eventId, rsvpId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

// ---------- handlers ----------

async function createEvent(req: Request, env: Env, bugs: boolean): Promise<Response> {
  const body = await readJson(req);
  if (!body) return error(400, "INVALID_BODY", "Request body must be a JSON object.");

  const { title, capacity, starts_at } = body;

  if (typeof title !== "string" || title.trim().length === 0 || title.trim().length > 120) {
    return error(400, "INVALID_TITLE", "title must be a non-empty string of at most 120 characters.");
  }
  if (typeof capacity !== "number" || !Number.isInteger(capacity) || capacity < 1 || capacity > 1000) {
    return error(400, "INVALID_CAPACITY", "capacity must be an integer between 1 and 1000.");
  }
  if (typeof starts_at !== "string" || Number.isNaN(Date.parse(starts_at))) {
    return error(400, "INVALID_STARTS_AT", "starts_at must be an ISO 8601 date-time string.");
  }

  const ev: EventRow = {
    id: newEventId(),
    title: title.trim(),
    capacity,
    starts_at: new Date(starts_at).toISOString(),
    created_at: nowIso(),
  };

  await env.DB.prepare(
    "INSERT INTO events (id, title, capacity, starts_at, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(ev.id, ev.title, ev.capacity, ev.starts_at, ev.created_at)
    .run();

  return json(await eventView(env, ev, bugs), 201);
}

async function getEventHandler(id: string, env: Env, bugs: boolean): Promise<Response> {
  const ev = await getEvent(env, id);
  if (!ev) return error(404, "EVENT_NOT_FOUND", `No event with id '${id}'.`);
  return json(await eventView(env, ev, bugs));
}

async function createRsvp(id: string, req: Request, env: Env, bugs: boolean): Promise<Response> {
  const ev = await getEvent(env, id);
  if (!ev) return error(404, "EVENT_NOT_FOUND", `No event with id '${id}'.`);

  const body = await readJson(req);
  if (!body) return error(400, "INVALID_BODY", "Request body must be a JSON object.");

  const { email, name } = body;

  if (typeof name !== "string" || name.trim().length === 0) {
    return error(400, "INVALID_NAME", "name must be a non-empty string.");
  }
  if (typeof email !== "string" || email.trim().length === 0) {
    return error(400, "INVALID_EMAIL", "email is required.");
  }
  const normEmail = email.trim().toLowerCase();

  // BUG #4: any non-empty string is accepted as an email.
  if (!bugs && !EMAIL_RE.test(normEmail)) {
    return error(400, "INVALID_EMAIL", "email must be a valid email address.");
  }

  // BUG #2: duplicate check is skipped, the same email can register twice.
  if (!bugs) {
    const existing = await env.DB.prepare(
      "SELECT id FROM rsvps WHERE event_id = ? AND email = ? AND status IN ('confirmed','waitlisted')",
    )
      .bind(id, normEmail)
      .first();
    if (existing) {
      return error(409, "ALREADY_REGISTERED", "This email is already registered for the event.");
    }
  }

  let status: RsvpStatus = "confirmed";
  if (!bugs) {
    const confirmed = await countByStatus(env, id, "confirmed");
    if (confirmed >= ev.capacity) status = "waitlisted";
  }
  // BUG #1: capacity is never checked, every RSVP is "confirmed" (overbooking).

  const created_at = nowIso();
  const result = await env.DB.prepare(
    "INSERT INTO rsvps (event_id, email, name, status, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(id, normEmail, name.trim(), status, created_at)
    .run();

  const rsvpId = Number(result.meta.last_row_id);
  const response: Record<string, unknown> = {
    event_id: id,
    email: normEmail,
    name: name.trim(),
    status,
    created_at,
  };
  if (status === "waitlisted") {
    response.waitlist_position = await waitlistPosition(env, id, rsvpId);
  }
  return json(response, 201);
}

async function cancelRsvp(id: string, rawEmail: string, env: Env, bugs: boolean): Promise<Response> {
  const ev = await getEvent(env, id);
  if (!ev) return error(404, "EVENT_NOT_FOUND", `No event with id '${id}'.`);

  const email = decodeURIComponent(rawEmail).trim().toLowerCase();
  const rsvp = await env.DB.prepare(
    "SELECT * FROM rsvps WHERE event_id = ? AND email = ? AND status IN ('confirmed','waitlisted') ORDER BY id LIMIT 1",
  )
    .bind(id, email)
    .first<RsvpRow>();
  if (!rsvp) return error(404, "RSVP_NOT_FOUND", "No active RSVP for this email.");

  await env.DB.prepare("UPDATE rsvps SET status = 'cancelled' WHERE id = ?").bind(rsvp.id).run();

  // When a confirmed attendee cancels, the first person on the waitlist is promoted.
  if (!bugs && rsvp.status === "confirmed") {
    const next = await env.DB.prepare(
      "SELECT id FROM rsvps WHERE event_id = ? AND status = 'waitlisted' ORDER BY id LIMIT 1",
    )
      .bind(id)
      .first<{ id: number }>();
    if (next) {
      await env.DB.prepare("UPDATE rsvps SET status = 'confirmed' WHERE id = ?").bind(next.id).run();
    }
  }

  return new Response(null, { status: 204 });
}

// ---------- router ----------

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const bugs = (env.BUGS ?? "on").toLowerCase() !== "off";
    const { pathname } = new URL(req.url);
    const parts = pathname.split("/").filter(Boolean);
    const method = req.method.toUpperCase();

    try {
      // GET /health
      if (parts.length === 1 && parts[0] === "health" && method === "GET") {
        return json({ ok: true, bugs: bugs ? "on" : "off" });
      }

      // POST /events
      if (parts.length === 1 && parts[0] === "events") {
        if (method === "POST") return await createEvent(req, env, bugs);
        return error(405, "METHOD_NOT_ALLOWED", "Use POST /events.");
      }

      // GET /events/:id
      if (parts.length === 2 && parts[0] === "events") {
        if (method === "GET") return await getEventHandler(parts[1], env, bugs);
        return error(405, "METHOD_NOT_ALLOWED", "Use GET /events/{eventId}.");
      }

      // POST /events/:id/rsvp
      if (parts.length === 3 && parts[0] === "events" && parts[2] === "rsvp") {
        if (method === "POST") return await createRsvp(parts[1], req, env, bugs);
        return error(405, "METHOD_NOT_ALLOWED", "Use POST /events/{eventId}/rsvp.");
      }

      // DELETE /events/:id/rsvp/:email
      if (parts.length === 4 && parts[0] === "events" && parts[2] === "rsvp") {
        if (method === "DELETE") return await cancelRsvp(parts[1], parts[3], env, bugs);
        return error(405, "METHOD_NOT_ALLOWED", "Use DELETE /events/{eventId}/rsvp/{email}.");
      }

      return error(404, "NOT_FOUND", "Route not found.");
    } catch (e) {
      console.error(e);
      return error(500, "INTERNAL_ERROR", "Unexpected server error.");
    }
  },
} satisfies ExportedHandler<Env>;
