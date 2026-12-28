// אורה — Worker עם לוח קבוצות מתגבשות חי ודף ניהול.
// מטפל ב-/api/register וב-/api/board מול D1 binding DB,
// מגיש קבצים סטטיים דרך env.ASSETS,
// ומוסיף דף ניהול ב-/admin (סיסמה מ-env.ADMIN_PASSWORD).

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

async function handleAdmin(request, env) {
  if (!env.ADMIN_PASSWORD) {
    return json({ ok: false, error: "admin-password-not-set" }, 500);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "bad-request" }, 400);
  }
  if (String(body.password ?? "") !== String(env.ADMIN_PASSWORD)) {
    return json({ ok: false, error: "wrong-password" }, 401);
  }
  try {
    await ensureTable(env);
    const { results } = await env.DB.prepare(
      `SELECT id, name, city, gender, reg_type, participants, phone, course, notes, created_at
         FROM registrations
        ORDER BY id DESC`
    ).all();
    return json({ ok: true, registrations: results || [] });
  } catch (e) {
    return json({ ok: false, error: "admin-unavailable" }, 500);
  }
}

const ADMIN_HTML = `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>אורה — ניהול רישומים</title>
<style>
  body { font-family: system-ui, Arial, sans-serif; margin: 0; background: #f7f7f5; color: #222; }
  .wrap { max-width: 1100px; margin: 0 auto; padding: 20px 14px 40px; }
  h1 { font-size: 24px; margin: 10px 0 4px; }
  .sub { color: #666; margin: 0 0 18px; }
  .card { background: #fff; border: 1px solid #e3e3de; border-radius: 12px; padding: 18px; }
  label { display: block; font-weight: 600; margin-bottom: 6px; }
  input[type=password], input[type=search] {
    width: 100%; box-sizing: border-box; padding: 12px; font-size: 17px;
    border: 1px solid #ccc; border-radius: 8px; margin-bottom: 12px;
  }
  button {
    background: #b91c1c; color: #fff; border: 0; border-radius: 8px;
    padding: 12px 26px; font-size: 17px; font-weight: 700; cursor: pointer;
  }
  button:hover { background: #991b1b; }
  .err { color: #b91c1c; font-weight: 600; margin-top: 10px; display: none; }
  .bar { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
  .bar input[type=search] { flex: 1; min-width: 200px; margin-bottom: 0; }
  .count { color: #555; font-weight: 600; }
  .tablewrap { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; background: #fff; font-size: 15px; }
  th, td { border: 1px solid #e3e3de; padding: 8px 10px; text-align: right; vertical-align: top; }
  th { background: #0f766e; color: #fff; white-space: nowrap; }
  tr:nth-child(even) td { background: #fafaf8; }
  td.phone { direction: ltr; text-align: left; white-space: nowrap; }
  td.date { white-space: nowrap; color: #555; }
  .empty { padding: 26px; text-align: center; color: #666; }
  #panel { display: none; }
</style>
</head>
<body>
<div class="wrap">
  <h1>אורה — ניהול רישומים</h1>
  <p class="sub">כל מי שנרשם באתר, מהחדש לישן.</p>

  <div class="card" id="login">
    <label for="pw">סיסמת ניהול</label>
    <input type="password" id="pw" autocomplete="current-password">
    <button id="go">כניסה</button>
    <div class="err" id="err"></div>
  </div>

  <div id="panel">
    <div class="bar">
      <input type="search" id="q" placeholder="חיפוש לפי שם, עיר או טלפון">
      <span class="count" id="count"></span>
      <button id="refresh">רענון</button>
    </div>
    <div class="tablewrap">
      <table>
        <thead>
          <tr>
            <th>תאריך</th><th>שם</th><th>עיר</th><th>גברים/נשים</th>
            <th>סוג</th><th>משתתפים</th><th>טלפון</th><th>קורס</th><th>הערות</th>
          </tr>
        </thead>
        <tbody id="rows"></tbody>
      </table>
      <div class="empty" id="empty" style="display:none">אין רישומים עדיין.</div>
    </div>
  </div>
</div>

<script>
var all = [];
var pw = "";

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtDate(s) {
  if (!s) return "";
  var d = new Date(String(s).replace(" ", "T") + "Z");
  if (isNaN(d)) return esc(s);
  return d.toLocaleString("he-IL", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function render() {
  var q = document.getElementById("q").value.trim();
  var list = all.filter(function (r) {
    if (!q) return true;
    return (r.name + " " + r.city + " " + r.phone).indexOf(q) !== -1;
  });
  var html = "";
  list.forEach(function (r) {
    html += "<tr>"
      + '<td class="date">' + fmtDate(r.created_at) + "</td>"
      + "<td>" + esc(r.name) + "</td>"
      + "<td>" + esc(r.city) + "</td>"
      + "<td>" + esc(r.gender) + "</td>"
      + "<td>" + (r.reg_type === "full" ? "קבוצה פרטית מלאה" : "קבוצה מתגבשת") + "</td>"
      + "<td>" + esc(r.participants) + "</td>"
      + '<td class="phone">' + esc(r.phone) + "</td>"
      + "<td>" + esc(r.course) + "</td>"
      + "<td>" + esc(r.notes) + "</td>"
      + "</tr>";
  });
  document.getElementById("rows").innerHTML = html;
  document.getElementById("empty").style.display = list.length ? "none" : "block";
  document.getElementById("count").textContent = list.length + " רישומים";
}

function load() {
  var err = document.getElementById("err");
  err.style.display = "none";
  fetch("/api/admin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: pw })
  }).then(function (res) { return res.json(); }).then(function (data) {
    if (!data.ok) {
      err.textContent = data.error === "wrong-password"
        ? "סיסמה שגויה, נסה שוב."
        : data.error === "admin-password-not-set"
          ? "סיסמת הניהול עדיין לא הוגדרה בהגדרות האתר."
          : "משהו השתבש, נסה שוב.";
      err.style.display = "block";
      return;
    }
    all = data.registrations || [];
    document.getElementById("login").style.display = "none";
    document.getElementById("panel").style.display = "block";
    render();
  }).catch(function () {
    err.textContent = "אין חיבור, נסה שוב.";
    err.style.display = "block";
  });
}

document.getElementById("go").addEventListener("click", function () {
  pw = document.getElementById("pw").value;
  load();
});
document.getElementById("pw").addEventListener("keydown", function (e) {
  if (e.key === "Enter") { pw = e.target.value; load(); }
});
document.getElementById("refresh").addEventListener("click", load);
document.getElementById("q").addEventListener("input", render);
</script>
</body>
</html>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/admin") {
      if (request.method !== "GET") return json({ ok: false, error: "method-not-allowed" }, 405);
      return new Response(ADMIN_HTML, {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    if (url.pathname === "/api/admin") {
      if (request.method !== "POST") return json({ ok: false, error: "method-not-allowed" }, 405);
      return handleAdmin(request, env);
    }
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
