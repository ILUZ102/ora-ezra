// אורה — Cloudflare Pages advanced mode (Direct Upload).
// Single _worker.js at the package root: handles the live-board API
// against the D1 binding named DB, and serves static files via ASSETS.
// Do not rename or delete this file — without it registration won't save.

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('גברים','נשים')),
  reg_type TEXT NOT NULL DEFAULT 'participants',
  participants INTEGER NOT NULL DEFAULT 1,
  phone TEXT NOT NULL,
  course TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`;

async function ensureTable(env) {
  if (!env.DB) throw new Error("missing-db-binding");
  await env.DB.prepare(CREATE_TABLE).run();
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

const clean = (v, max) => String(v ?? "").trim().slice(0, max);

async function handleRegister(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "bad-request" }, 400);
  }

  const name = clean(body.name, 120);
  const city = clean(body.city, 80);
  const phone = clean(body.phone, 30);
  const gender = clean(body.gender, 10);
  const type = body.type === "full" ? "full" : "participants";
  const course = clean(body.course, 120);
  const notes = clean(body.notes, 1000);
  const count = type === "full" ? 25 : Number(body.count);

  if (!name || !city || !phone) return json({ ok: false, error: "missing-fields" }, 400);
  if (gender !== "גברים" && gender !== "נשים") return json({ ok: false, error: "bad-gender" }, 400);
  if (phone.replace(/\D/g, "").length < 9) return json({ ok: false, error: "bad-phone" }, 400);
  if (!Number.isInteger(count) || count < 1 || count > 25)
    return json({ ok: false, error: "bad-count" }, 400);

  try {
    await ensureTable(env);
    await env.DB.prepare(
      `INSERT INTO registrations (name, city, gender, reg_type, participants, phone, course, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(name, city, gender, type, count, phone, course, notes)
      .run();
    return json({ ok: true });
  } catch (e) {
    return json({ ok: false, error: "save-failed" }, 500);
  }
}

async function handleBoard(env) {
  try {
    await ensureTable(env);
    const { results } = await env.DB.prepare(
      `SELECT city, gender, SUM(participants) AS total
         FROM registrations
        WHERE reg_type = 'participants'
        GROUP BY city, gender
        ORDER BY total DESC, city ASC`
    ).all();
    return json({ ok: true, board: results || [] });
  } catch (e) {
    return json({ ok: false, error: "board-unavailable" }, 500);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/register") {
      if (request.method !== "POST") return json({ ok: false, error: "method-not-allowed" }, 405);
      return handleRegister(request, env);
    }
    if (url.pathname === "/api/board") {
      if (request.method !== "GET") return json({ ok: false, error: "method-not-allowed" }, 405);
      return handleBoard(env);
    }
    if (url.pathname.startsWith("/api/")) {
      return json({ ok: false, error: "not-found" }, 404);
    }
    return env.ASSETS.fetch(request);
  },
};
