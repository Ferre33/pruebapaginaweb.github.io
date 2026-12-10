import {browserExcluded,existingAccessToken,excludeThisBrowser} from './audience-preferences.mjs';

const eligiblePath=path=>/^\/(?:en\/)?(?:index\.html)?$/.test(path)||/^\/(?:en\/)?(?:about|contacto|para-tiendas|puntos-de-venta|colecciones(?:\/(?:ceremonia|verano-2027))?)\/(?:index\.html)?$/.test(path)||/^\/portal\/(?:index|inicio|catalogo|colecciones|producto|perfil)\.html$/.test(path)||/^\/politica-privacidad-bebepunt\/privacidad\/(?:index\.html)?$/.test(path);

// Count qualified page loads, not people or persistent browser sessions.
export function startHumanAudience({win=window,doc=document,nav=navigator,clock=()=>performance.now(),now=Date.now,loadBot=()=>import('./vendor/botid.mjs')}={}) {
  const url=new URL(win.location.href);
  let dryRun=url.searchParams.get('audience_test')==='1';
  try{
    if(dryRun)win.sessionStorage.setItem('bebepunt.audience.test.v1','1');
    dryRun=dryRun||win.sessionStorage.getItem('bebepunt.audience.test.v1')==='1';
  }catch{}
  const production=['bebepunt.com','www.bebepunt.com'].includes(url.hostname);
  if(!production&&!(dryRun&&url.hostname.endsWith('.vercel.app')))return;
  if(!eligiblePath(url.pathname)||nav.webdriver||nav.doNotTrack==='1'||nav.globalPrivacyControl===true||browserExcluded(win.localStorage))return;
  if(/bot|crawler|spider|headless|lighthouse|pagespeed|preview|playwright|puppeteer|selenium/i.test(nav.userAgent||''))return;
  if(doc.prerendering)return; // A prerender is never counted automatically.
  let visible=0,since=doc.visibilityState==='visible'?clock():null,interacted=false,sent=false,stopped=false,timeout;
  const startedAt=now(),operationId=win.crypto.randomUUID();
  const controller=new AbortController();
  const duration=()=>visible+(since===null?0:clock()-since);
  const events=['pointerdown','keydown','wheel','touchstart'];
  const cancel=()=>{stopped=true;controller.abort();cleanup();};
  function cleanup(){win.clearInterval(timer);if(timeout)win.clearTimeout(timeout);events.forEach(e=>doc.removeEventListener(e,interaction));doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('pagehide',cancel);win.removeEventListener('storage',storage);win.removeEventListener('bebepunt-audience-excluded',cancel);}
  function interaction(e){if(e.isTrusted){interacted=true;attempt();}}
  function visibility(){if(since!==null){visible+=clock()-since;since=null;}if(doc.visibilityState==='visible')since=clock();attempt();}
  function storage(e){if(e.key==='bebepunt.audience.exclude.v1'&&browserExcluded(win.localStorage))cancel();}
  async function attempt(){
    if(stopped||sent)return;
    if(browserExcluded(win.localStorage)||now()-startedAt>300000){cancel();return;}
    if(doc.visibilityState!=='visible'||!interacted||duration()<3000)return;
    sent=true; // No retry on another page or repeated interactions; no sendBeacon on exit.
    timeout=win.setTimeout(cancel,15000);
    try{
      const {initBotId}=await loadBot();
      if(stopped||browserExcluded(win.localStorage))return;
      initBotId({protect:[{path:'/api/audience',method:'POST',advancedOptions:{checkLevel:'basic'}}]});
      const token=existingAccessToken(win.localStorage);
      const headers={'Content-Type':'application/json'};
      if(token)headers.Authorization='Bearer '+token;
      const response=await win.fetch('/api/audience',{
        method:'POST',credentials:'same-origin',referrerPolicy:'no-referrer',headers,signal:controller.signal,
        body:JSON.stringify({path:url.pathname,operationId,startedAt,visibleMs:Math.round(duration()),interacted:true,dryRun})
      });
      const result=await response.json();
      if(result.reason==='administrator')excludeThisBrowser(win.localStorage);
      if(dryRun)win.dispatchEvent(new CustomEvent('bebepunt-audience-test',{detail:result}));
    }catch{}finally{cleanup();}
  }
  const timer=win.setInterval(attempt,1000);
  events.forEach(e=>doc.addEventListener(e,interaction,{passive:true}));
  doc.addEventListener('visibilitychange',visibility);
  win.addEventListener('pagehide',cancel,{once:true});
  win.addEventListener('storage',storage);
  win.addEventListener('bebepunt-audience-excluded',cancel);
  return cancel;
}
