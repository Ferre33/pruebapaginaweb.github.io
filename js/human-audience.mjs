import {browserExcluded,existingAccessToken,excludeThisBrowser,EXCLUSION_KEY,testMode,startsVisit,rememberView,protectCounters} from './audience-preferences.mjs';

const eligiblePath=path=>/^\/(?:en\/)?(?:index\.html)?$/.test(path)||/^\/(?:en\/)?(?:about|contacto|para-tiendas|puntos-de-venta|colecciones(?:\/(?:ceremonia|verano-2027))?)\/(?:index\.html)?$/.test(path)||/^\/portal\/(?:index|inicio|catalogo|colecciones|producto|perfil)\.html$/.test(path)||/^\/politica-privacidad-bebepunt\/privacidad\/(?:index\.html)?$/.test(path);

function testStatus(doc) {
  const el=doc.createElement('output');
  el.style.cssText='position:fixed;top:8px;left:8px;z-index:9999;max-width:90vw;font:14px/1.45 system-ui;background:#45413e;color:white;padding:8px 14px;border-radius:12px;pointer-events:none';
  doc.body.append(el);
  return (es,en)=>{el.textContent=doc.documentElement.lang==='en'?'Test mode · No visits counted. '+en:'Modo de prueba · No se suman visitas. '+es;};
}

export function startHumanAudience({win=window,doc=document,nav=navigator,clock=()=>performance.now(),now=Date.now,protect=protectCounters}={}) {
  const url=new URL(win.location.href);
  const dryRun=testMode(win);
  const production=['bebepunt.com','www.bebepunt.com'].includes(url.hostname);
  if(!production&&!(dryRun&&url.hostname.endsWith('.vercel.app')))return;
  if(!eligiblePath(url.pathname))return;
  const status=dryRun?testStatus(doc):()=>{};
  if(nav.doNotTrack==='1'||win.doNotTrack==='1'||nav.globalPrivacyControl===true)return status('Señal de privacidad activa.','Privacy signal enabled.');
  const excluded=()=>!dryRun&&browserExcluded(win.localStorage);
  if(excluded())return;
  if(nav.webdriver||/bot|crawler|spider|headless|lighthouse|pagespeed|preview|playwright|puppeteer|selenium/i.test(nav.userAgent||''))return status('Automatización excluida.','Automation excluded.');
  if(doc.prerendering){
    doc.addEventListener('prerenderingchange',()=>startHumanAudience({win,doc,nav,clock,now,protect}),{once:true});
    return;
  }
  status('Interactúa con la página para comprobar el filtro.','Interact with this page to test the filter.');
  const pageVisible=()=>doc.visibilityState==='visible'&&!doc.getElementById?.('zone-panel')?.open;
  let visible=0,since=pageVisible()?clock():null,interacted=false,sent=false,stopped=false,timeout;
  const startedAt=now(),operationId=win.crypto.randomUUID();
  const controller=new AbortController();
  const duration=()=>visible+(since===null?0:clock()-since);
  const events=['pointerdown','keydown','wheel','touchstart'];
  const cancel=()=>{stopped=true;controller.abort();cleanup();};
  function cleanup(){win.clearInterval(timer);if(timeout)win.clearTimeout(timeout);events.forEach(e=>doc.removeEventListener(e,interaction));doc.removeEventListener('visibilitychange',visibility);doc.removeEventListener('bebepunt:zone-visibility',visibility);win.removeEventListener('pagehide',cancel);win.removeEventListener('storage',storage);win.removeEventListener('bebepunt-audience-excluded',cancel);}
  // Reading the notice or making a privacy choice is not engagement with the site.
  function interaction(e){if(e.isTrusted && pageVisible() && !e.target?.closest?.('#zone-preferences, #zone-panel')){interacted=true;attempt();}}
  function visibility(){if(since!==null){visible+=clock()-since;since=null;}if(pageVisible())since=clock();attempt();}
  function storage(e){if(e.key===EXCLUSION_KEY&&excluded())cancel();}
  async function attempt(){
    if(stopped||sent)return;
    if(excluded()||now()-startedAt>300000){cancel();return;}
    if(!pageVisible()||!interacted||duration()<3000)return;
    sent=true; // No retry on another page or repeated interactions; no sendBeacon on exit.
    status('Comprobando…','Checking…');
    timeout=win.setTimeout(()=>{status('Comprobación sin respuesta.','Check timed out.');cancel();},15000);
    try{
      await protect();
      if(stopped||excluded()||!pageVisible())return;
      const token=dryRun?null:existingAccessToken(win.localStorage);
      const headers={'Content-Type':'application/json'};
      if(token)headers.Authorization='Bearer '+token;
      const response=await win.fetch('/api/audience',{
        method:'POST',credentials:production?'omit':'same-origin',referrerPolicy:'no-referrer',headers,signal:controller.signal,
        body:JSON.stringify({path:url.pathname,operationId,startedAt,visibleMs:Math.round(duration()),interacted:true,dryRun,entry:!dryRun&&startsVisit(win,now())})
      });
      const result=await response.json();
      if(result.reason==='administrator')excludeThisBrowser(win.localStorage);
      if(!dryRun&&result.recorded===true)rememberView(win,now());
      if(dryRun){
        if(result.reason==='test_verified')status('Verificación superada.','Check passed.');
        else if(result.reason==='automation')status('Automatización excluida.','Automation excluded.');
        else status('Comprobación no completada.','Check not completed.');
        win.dispatchEvent(new CustomEvent('bebepunt-audience-test',{detail:result}));
      }
    }catch{if(!stopped)status('Comprobación no disponible.','Check unavailable.');}finally{cleanup();}
  }
  const timer=win.setInterval(attempt,1000);
  events.forEach(e=>doc.addEventListener(e,interaction,{passive:true}));
  doc.addEventListener('visibilitychange',visibility);
  doc.addEventListener('bebepunt:zone-visibility',visibility);
  win.addEventListener('pagehide',cancel,{once:true});
  win.addEventListener('storage',storage);
  if(!dryRun)win.addEventListener('bebepunt-audience-excluded',cancel);
  return cancel;
}
