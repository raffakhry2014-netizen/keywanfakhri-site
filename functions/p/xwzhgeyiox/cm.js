// Kommentare zu Entwürfen im Projektportal. Nur hinter Cloudflare Access erreichbar.
// Autor = verifizierte E-Mail aus dem Access-Token. Gespeichert in D1 (Tabelle portal_comments).
const TEAM = "https://sparkling-sun-4b4a.cloudflareaccess.com";
const AUD = "4efa32b531aac9bade76745b0b669d8e1254929d9719fb2b8963ded1cc024427";
let CERTS = null, CERTS_AT = 0;
const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
function cookie(req, name) {
  const m = (req.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? m[1] : "";
}
async function accessEmail(req) {
  const direct = (req.headers.get("cf-access-authenticated-user-email") || "").toLowerCase();
  const jwt = req.headers.get("cf-access-jwt-assertion") || cookie(req, "CF_Authorization");
  if (!jwt) return direct;
  try {
    const [h, p, sig] = jwt.split(".");
    const head = JSON.parse(new TextDecoder().decode(b64u(h)));
    const body = JSON.parse(new TextDecoder().decode(b64u(p)));
    const aud = Array.isArray(body.aud) ? body.aud : [body.aud];
    if (!aud.includes(AUD) || body.iss !== TEAM || !(body.exp > Date.now() / 1000)) return "";
    if (!CERTS || Date.now() - CERTS_AT > 3600e3) { CERTS = (await (await fetch(TEAM + "/cdn-cgi/access/certs")).json()).keys; CERTS_AT = Date.now(); }
    const jwk = CERTS.find((k) => k.kid === head.kid);
    if (!jwk) return "";
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(sig), new TextEncoder().encode(h + "." + p));
    return ok ? String(body.email || "").toLowerCase() : "";
  } catch { return ""; }
}


const OWNER = "raf.fakhry2014@gmail.com";
const NAMES = { "juergen.wahl@dachser.com": "Jürgen Wahl", "egzon.imeri@dachser.com": "Egzon Imeri", "raf.fakhry2014@gmail.com": "Keywan" };
const DOCS = new Set(["pm", "ws"]);
const nameOf = (e) => NAMES[e] || e.split("@")[0].split(/[._-]/).map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

async function ensure(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS portal_comments (id INTEGER PRIMARY KEY AUTOINCREMENT, doc TEXT NOT NULL, el TEXT, ell TEXT, author TEXT NOT NULL, text TEXT NOT NULL, created TEXT NOT NULL, done INTEGER DEFAULT 0, done_by TEXT)").run();
}

export async function onRequest(ctx) {
  const { request, env } = ctx;
  if (!env.DB) return json({ error: "NO_DB" }, 500);
  const email = await accessEmail(request);
  if (!email) return json({ error: "NO_AUTH" }, 401);
  await ensure(env.DB);
  const url = new URL(request.url);
  if (request.method === "GET") {
    const doc = url.searchParams.get("doc") || "";
    if (!DOCS.has(doc)) return json({ error: "BAD_DOC" }, 400);
    const r = await env.DB.prepare("SELECT id, el, ell, author, text, created, done, done_by FROM portal_comments WHERE doc = ? ORDER BY id").bind(doc).all();
    const list = (r.results || []).map((c) => ({ ...c, name: nameOf(c.author), mine: c.author === email, done: !!c.done }));
    return json({ me: email, name: nameOf(email), owner: email === OWNER, list });
  }
  if (request.method === "POST") {
    let b; try { b = await request.json(); } catch { return json({ error: "BAD_JSON" }, 400); }
    if (b.action === "add") {
      if (!DOCS.has(b.doc)) return json({ error: "BAD_DOC" }, 400);
      const text = String(b.text || "").trim().slice(0, 2000);
      if (!text) return json({ error: "EMPTY" }, 400);
      await env.DB.prepare("INSERT INTO portal_comments (doc, el, ell, author, text, created) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(b.doc, String(b.el || "").slice(0, 60), String(b.ell || "").slice(0, 200), email, text, new Date().toISOString()).run();
      return json({ ok: true });
    }
    const id = parseInt(b.id, 10);
    const row = await env.DB.prepare("SELECT author FROM portal_comments WHERE id = ?").bind(id).first();
    if (!row) return json({ error: "NOT_FOUND" }, 404);
    if (b.action === "done") {
      await env.DB.prepare("UPDATE portal_comments SET done = ?, done_by = ? WHERE id = ?").bind(b.done ? 1 : 0, b.done ? email : null, id).run();
      return json({ ok: true });
    }
    if (b.action === "del") {
      if (row.author !== email && email !== OWNER) return json({ error: "FORBIDDEN" }, 403);
      await env.DB.prepare("DELETE FROM portal_comments WHERE id = ?").bind(id).run();
      return json({ ok: true });
    }
    return json({ error: "BAD_ACTION" }, 400);
  }
  return json({ error: "METHOD" }, 405);
}
