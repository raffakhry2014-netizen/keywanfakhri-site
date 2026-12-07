// Protokoll der Projektseite /p/xwzhgeyiox/ in D1 (Binding "DB"); Name = E-Mail aus Cloudflare Access.
// Gespeichert wird nur: Zeit, Aktion, Datei, eigener Browser ja/nein, Gerätetyp, Name des persönlichen Links. Keine IP, keine Cookies.
import { detectAI } from "./track.js";

export const PORTAL_SCHEMA = `CREATE TABLE IF NOT EXISTS portal_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, page TEXT NOT NULL DEFAULT '',
  event TEXT NOT NULL, item TEXT NOT NULL DEFAULT '', own INTEGER NOT NULL DEFAULT 0, dev TEXT NOT NULL DEFAULT '')`;
const LINKS_SCHEMA = `CREATE TABLE IF NOT EXISTS portal_links (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT NOT NULL UNIQUE, name TEXT NOT NULL, created TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, last TEXT NOT NULL DEFAULT '', uses INTEGER NOT NULL DEFAULT 0)`;
const CFG_SCHEMA = `CREATE TABLE IF NOT EXISTS portal_cfg (k TEXT PRIMARY KEY, v TEXT NOT NULL)`;
const one = s => s.replace(/\n\s*/g, " ");

export async function ensurePortal(env) {
  await env.DB.exec(one(PORTAL_SCHEMA));
  await env.DB.exec(LINKS_SCHEMA);
  await env.DB.exec(CFG_SCHEMA);
  try { await env.DB.exec("ALTER TABLE portal_events ADD COLUMN who TEXT NOT NULL DEFAULT ''"); } catch {}
}
export async function linkByToken(env, token) {
  if (!env.DB || !/^[A-Za-z0-9_-]{20,64}$/.test(token || "")) return null;
  try { return await env.DB.prepare("SELECT id,name,active FROM portal_links WHERE token=? AND active=1").bind(token).first(); } catch { return null; }
}
export async function getKey(env) {
  try { const r = await env.DB.prepare("SELECT v FROM portal_cfg WHERE k='key'").first(); return r ? r.v : null; } catch { return null; }
}

const EVENTS = new Set(["view", "unlock", "open", "play", "dl"]);
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|curl|wget|python|monitor/i;
const clean = (v, max) => String(v || "").replace(/[\u0000-\u001f]/g, "").slice(0, max);

export async function onRequestPost({ request, env }) {
  const ok = new Response(null, { status: 204 });
  if (!env.DB) return ok;
  const ua = request.headers.get("user-agent") || "";
  if (!ua || BOT.test(ua) || detectAI(request)) return ok;
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(request.url).host) return ok;
  let d;
  try { d = JSON.parse(await request.text() || "{}"); } catch { return ok; }
  if (!EVENTS.has(d.e)) return ok;
  const L = d.k ? await linkByToken(env, String(d.k)) : null;
  const W = /^[^@\s]{1,64}@[^@\s]{1,120}$/.test(String(d.w || "")) ? String(d.w).toLowerCase() : "";
  const row = [new Date().toISOString(), clean(d.page, 40), d.e, clean(d.item, 80), d.own ? 1 : 0,
    /Mobi|Android|iPhone|iPad/i.test(ua) ? "mobile" : "desktop", L ? clean(L.name, 60) : clean(W, 120)];
  const sql = "INSERT INTO portal_events (ts,page,event,item,own,dev,who) VALUES (?,?,?,?,?,?,?)";
  try { await env.DB.prepare(sql).bind(...row).run(); }
  catch (e) { try { await ensurePortal(env); await env.DB.prepare(sql).bind(...row).run(); } catch {} }
  if (L && d.e === "view") { try { await env.DB.prepare("UPDATE portal_links SET last=?, uses=uses+1 WHERE id=?").bind(row[0], L.id).run(); } catch {} }
  return ok;
}

export const onRequest = () => new Response(null, { status: 405 });
