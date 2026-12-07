// Fügt der Projektseite ein anonymes Besuchsprotokoll hinzu (Zeit, Aktion, Datei, eigener Browser; keine IP, keine Cookies).
const HOOK = `(function(){var OWN=false;try{OWN=localStorage.getItem('portal_owner')==='1'}catch(e){}
function hit(e,item){try{var b=JSON.stringify({e:e,item:item||'',own:OWN,page:'xwzhgeyiox'});if(navigator.sendBeacon)navigator.sendBeacon('/api/portal',new Blob([b],{type:'application/json'}));else fetch('/api/portal',{method:'POST',body:b,keepalive:true})}catch(x){}}
hit('view');
var f=document.getElementById('files'),L=document.getElementById('list'),un=false;
if(f)new MutationObserver(function(){if(!un&&f.style.display==='block'){un=true;hit('unlock')}}).observe(f,{attributes:true,attributeFilter:['style']});
if(L)L.addEventListener('click',function(ev){var b=ev.target.closest('button');if(!b)return;var row=b.closest('.it');if(!row)return;
var s=row.querySelector('.t span'),nm=s?s.textContent.split(' \\u00b7 ')[0]:'',ic=row.querySelector('.i');
var mode=b.classList.contains('s')?(ic&&ic.textContent.indexOf('\\ud83c\\udfac')>=0?'play':'open'):'dl';hit(mode,nm)},true);})();`;

export async function onRequest(ctx) {
  const res = await ctx.next();
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('text/html')) return res;
  return new HTMLRewriter()
    .on('body', { element(el) { el.append('<script>' + HOOK + '</script>', { html: true }); } })
    .transform(res);
}
