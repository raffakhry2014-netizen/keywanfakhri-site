// Projektseite hinter Cloudflare Access: nach dem E-Mail-Login öffnet sich die Seite ohne Passwort.
// Protokoll: Zeit, Aktion, Datei, eigener Browser, Gerätetyp, E-Mail aus Access. Keine IP, keine Cookies.
import { getKey } from "../../api/portal.js";

const HOOK = `(function(){var OWN=false;try{OWN=localStorage.getItem('portal_owner')==='1'}catch(e){}
var W=window.__PN||'';
function hit(e,item){try{var b=JSON.stringify({e:e,item:item||'',own:OWN,page:'xwzhgeyiox',w:W});if(navigator.sendBeacon)navigator.sendBeacon('/api/portal',new Blob([b],{type:'application/json'}));else fetch('/api/portal',{method:'POST',body:b,keepalive:true})}catch(x){}}
hit('view');
var f=document.getElementById('files'),L=document.getElementById('list'),un=false;
if(f){var chk=function(){if(!un&&f.style.display==='block'){un=true;hit('unlock')}};new MutationObserver(chk).observe(f,{attributes:true,attributeFilter:['style']});setTimeout(chk,1500);}
if(L)L.addEventListener('click',function(ev){var b=ev.target.closest('button');if(!b)return;var row=b.closest('.it');if(!row)return;
var s=row.querySelector('.t span'),nm=s?s.textContent.split(' \\u00b7 ')[0]:'',ic=row.querySelector('.i');
var mode=b.classList.contains('s')?(ic&&ic.textContent.indexOf('\\ud83c\\udfac')>=0?'play':'open'):'dl';hit(mode,nm)},true);})();`;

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

export async function onRequest(ctx) {
  const res = await ctx.next();
  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("text/html")) return res;
  const email = await accessEmail(ctx.request);
  let inject = "";
  if (email && ctx.env.DB) {
    const key = await getKey(ctx.env);
    inject = (key ? "window.__PK=" + JSON.stringify(key) + ";" : "") + "window.__PN=" + JSON.stringify(email).replace(/</g, "\\u003c") + ";";
  }
  const out = new HTMLRewriter()
    .on("head", { element(el) { if (inject) el.prepend("<script>" + inject + "</script>", { html: true }); } })
    .on("body", { element(el) { el.append("<script>" + HOOK + "</script>", { html: true }); } })
    .transform(res);
  const h = new Headers(out.headers);
  h.set("Cache-Control", "no-store");
  h.set("Referrer-Policy", "no-referrer");
  return new Response(out.body, { status: out.status, headers: h });
}
