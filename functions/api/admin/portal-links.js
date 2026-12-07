// Admin: persönliche Links für die Projektseite verwalten (gleiche Anmeldung wie /admin).
import { ensurePortal } from "../portal.js";

const COOKIE = "keyone_admin";
const enc = new TextEncoder();
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function isAuthed(request, env) {
  const m = (request.headers.get("cookie") || "").match(new RegExp(COOKIE + "=([0-9]+)\\.([0-9a-f]{64})"));
  if (!m || Number(m[1]) < Date.now()) return false;
  return safeEqual(m[2], await hmac(env.ADMIN_PASSWORD, "session:" + m[1]));
}

const tok = () => { const b = crypto.getRandomValues(new Uint8Array(24)); return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };

export async function onRequestGet({ request, env }) {
  if (!env.ADMIN_PASSWORD || !(await isAuthed(request, env))) return json({ error: "unauthorized" }, 401);
  if (!env.DB) return json({ configured: false, links: [] });
  await ensurePortal(env);
  const key = await env.DB.prepare("SELECT v FROM portal_cfg WHERE k='key'").first();
  const r = await env.DB.prepare("SELECT id,token,name,created,active,last,uses FROM portal_links ORDER BY id DESC").all();
  return json({ configured: true, keySet: !!key, links: r.results });
}

export async function onRequestPost({ request, env }) {
  if (!env.ADMIN_PASSWORD || !(await isAuthed(request, env))) return json({ error: "unauthorized" }, 401);
  if (!env.DB) return json({ error: "no db" }, 500);
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(request.url).host) return json({ error: "origin" }, 403);
  await ensurePortal(env);
  let d; try { d = await request.json(); } catch { return json({ error: "bad json" }, 400); }
  const now = new Date().toISOString();
  if (d.action === "setkey") {
    if (!/^[A-Za-z0-9+/]{43}=$/.test(d.key || "")) return json({ error: "bad key" }, 400);
    await env.DB.prepare("INSERT INTO portal_cfg (k,v) VALUES ('key',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(d.key).run();
    return json({ ok: true });
  }
  if (d.action === "create") {
    const name = String(d.name || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60);
    if (!name) return json({ error: "name" }, 400);
    const t = tok();
    await env.DB.prepare("INSERT INTO portal_links (token,name,created) VALUES (?,?,?)").bind(t, name, now).run();
    return json({ ok: true, token: t });
  }
  const id = Number(d.id);
  if (!Number.isInteger(id)) return json({ error: "id" }, 400);
  if (d.action === "revoke") await env.DB.prepare("UPDATE portal_links SET active=0 WHERE id=?").bind(id).run();
  else if (d.action === "activate") await env.DB.prepare("UPDATE portal_links SET active=1 WHERE id=?").bind(id).run();
  else if (d.action === "delete") await env.DB.prepare("DELETE FROM portal_links WHERE id=?").bind(id).run();
  else return json({ error: "action" }, 400);
  return json({ ok: true });
}
