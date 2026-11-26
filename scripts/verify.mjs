// Runs two suites against the API:
//   "naive"  - what a quickly prompted AI tends to write (status codes, shapes)
//   "strict" - tests derived from the business rules in openapi.yaml
// Usage: node scripts/verify.mjs [baseUrl]
const BASE = process.argv[2] || process.env.BASE_URL || "http://localhost:8787";

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const newEvent = (capacity = 2) =>
  call("POST", "/events", { title: "Demo", capacity, starts_at: "2026-11-28T18:30:00+03:00" });
const rsvp = (id, email, name = "Test") => call("POST", `/events/${id}/rsvp`, { email, name });

const results = [];
async function test(suite, name, fn) {
  try {
    await fn();
    results.push({ suite, name, ok: true });
  } catch (e) {
    results.push({ suite, name, ok: false, why: e.message });
  }
}
function expect(cond, msg) {
  if (!cond) throw new Error(msg);
}

// ---------- naive suite ----------
await test("naive", "create event returns 201", async () => {
  const r = await newEvent();
  expect(r.status === 201, `got ${r.status}`);
  expect(typeof r.body.id === "string", "id missing");
});
await test("naive", "missing title returns 400", async () => {
  const r = await call("POST", "/events", { capacity: 2, starts_at: "2026-11-28T18:30:00Z" });
  expect(r.status === 400, `got ${r.status}`);
});
await test("naive", "rsvp returns 201", async () => {
  const ev = (await newEvent()).body;
  const r = await rsvp(ev.id, "a@example.com");
  expect(r.status === 201, `got ${r.status}`);
  expect(["confirmed", "waitlisted"].includes(r.body.status), "bad status");
});
await test("naive", "rsvp without email returns 400", async () => {
  const ev = (await newEvent()).body;
  const r = await call("POST", `/events/${ev.id}/rsvp`, { name: "x" });
  expect(r.status === 400, `got ${r.status}`);
});
await test("naive", "cancel returns 204", async () => {
  const ev = (await newEvent()).body;
  await rsvp(ev.id, "a@example.com");
  const r = await call("DELETE", `/events/${ev.id}/rsvp/a%40example.com`);
  expect(r.status === 204, `got ${r.status}`);
});
await test("naive", "unknown event returns 404", async () => {
  const r = await call("GET", "/events/evt_000000000000");
  expect(r.status === 404, `got ${r.status}`);
});

// ---------- strict suite (one test per business rule) ----------
await test("strict", "BUG#1 full event waitlists instead of overbooking", async () => {
  const ev = (await newEvent(2)).body;
  await rsvp(ev.id, "a@example.com");
  await rsvp(ev.id, "b@example.com");
  const third = await rsvp(ev.id, "c@example.com");
  expect(third.body.status === "waitlisted", `third RSVP status = ${third.body.status}`);
  expect(third.body.waitlist_position === 1, `waitlist_position = ${third.body.waitlist_position}`);
  const after = (await call("GET", `/events/${ev.id}`)).body;
  expect(after.confirmed_count <= after.capacity, `confirmed ${after.confirmed_count} > capacity ${after.capacity}`);
});
await test("strict", "BUG#2 same email cannot RSVP twice", async () => {
  const ev = (await newEvent(5)).body;
  await rsvp(ev.id, "dup@example.com");
  const again = await rsvp(ev.id, "DUP@example.com");
  expect(again.status === 409, `second RSVP got ${again.status}`);
});
await test("strict", "BUG#3 cancelling frees the seat", async () => {
  const ev = (await newEvent(2)).body;
  await rsvp(ev.id, "a@example.com");
  const before = (await call("GET", `/events/${ev.id}`)).body.remaining;
  await call("DELETE", `/events/${ev.id}/rsvp/a%40example.com`);
  const after = (await call("GET", `/events/${ev.id}`)).body.remaining;
  expect(after === before + 1, `remaining before=${before} after=${after}`);
});
await test("strict", "BUG#4 invalid email is rejected", async () => {
  const ev = (await newEvent()).body;
  const r = await rsvp(ev.id, "not-an-email");
  expect(r.status === 400 && r.body.error?.code === "INVALID_EMAIL", `got ${r.status}`);
});
await test("strict", "cancelling promotes first waitlisted person", async () => {
  const ev = (await newEvent(1)).body;
  await rsvp(ev.id, "a@example.com");
  await rsvp(ev.id, "b@example.com");
  const before = (await call("GET", `/events/${ev.id}`)).body;
  expect(before.waitlist_count === 1, `waitlist_count before cancel = ${before.waitlist_count}`);
  await call("DELETE", `/events/${ev.id}/rsvp/a%40example.com`);
  const after = (await call("GET", `/events/${ev.id}`)).body;
  expect(after.confirmed_count === 1 && after.waitlist_count === 0, JSON.stringify(after));
});

// ---------- report ----------
const health = (await call("GET", "/health")).body;
console.log(`\nTarget: ${BASE}  (BUGS=${health.bugs})\n`);
for (const suite of ["naive", "strict"]) {
  const rs = results.filter((r) => r.suite === suite);
  const pass = rs.filter((r) => r.ok).length;
  console.log(`${suite.toUpperCase()} suite: ${pass}/${rs.length} passed`);
  for (const r of rs) console.log(`  ${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.ok ? "" : "  -> " + r.why}`);
  console.log();
}
