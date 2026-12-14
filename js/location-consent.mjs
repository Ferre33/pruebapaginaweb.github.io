import {browserExcluded,EXCLUSION_KEY,testMode,protectCounters} from './audience-preferences.mjs';
export const CHOICE_KEY='bebepunt.zone.preference.v1';
export const CONSENT_VERSION='2026-11-29';
export function coordinateCell(coords) {
  // Ask for high accuracy, but transmit only thousandths of a degree (not raw GPS).
  if(!coords||!Number.isFinite(coords.latitude)||Math.abs(coords.latitude)>90||!Number.isFinite(coords.longitude)||Math.abs(coords.longitude)>180||!Number.isFinite(coords.accuracy)||coords.accuracy<0||coords.accuracy>500)return null;
  return {latMilli:Math.round(coords.latitude*1000),lonMilli:Math.round(coords.longitude*1000),accuracy:Math.ceil(coords.accuracy/10)*10};
}
export function savedChoice(storage, now=Date.now()) {
  try {
    const p=JSON.parse(storage.getItem(CHOICE_KEY));
    if(!Number.isFinite(p?.expires)||p.expires<=now)return null;
    // An earlier refusal remains a refusal. Earlier sharing is not consent to this new flow.
    if(p.choice==='declined'&&['2026-11-26',CONSENT_VERSION].includes(p.version))return 'declined';
    return p.version===CONSENT_VERSION&&p.choice==='accepted'?'accepted':null;
  }catch{return null;}
}
// Invoked only by the accept button. No location access on import or later page loads.
export async function collectDeviceZone({geolocation,send,isAllowed}) {
  if(!isAllowed())return 'cancelled';
  if(!geolocation)return 'unavailable';
  try {
    const position=await new Promise((resolve,reject)=>geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:15000,maximumAge:0}));
    if(!isAllowed())return 'cancelled';
    const cell=coordinateCell(position.coords);
    if(!cell)return 'imprecise';
    const result=await send({action:'estimate',consent:true,version:CONSENT_VERSION,...cell});
    if(!isAllowed())return 'cancelled';
    if(result.places?.length!==1||!result.token)return 'imprecise';
    const response=await send({action:'record',consent:true,version:CONSENT_VERSION,placeId:result.places[0].id,token:result.token});
    if(!isAllowed())return 'cancelled';
    return response.recorded?'recorded':response.preview?'preview':'unavailable';
  }catch{return isAllowed()?'unavailable':'cancelled';}
}
export function startLocationConsent({rootURL=new URL('../',import.meta.url),delay=6000}={}) {
  if(document.getElementById('zone-preferences'))return;
  const production=['bebepunt.com','www.bebepunt.com','pruebapaginawebgithubio.vercel.app'].includes(location.hostname);
  const preview=location.hostname.endsWith('.vercel.app');
  if(!production&&!preview)return;
  const excluded=()=>navigator.webdriver||browserExcluded()||testMode();
  if(excluded())return;
  if(['admin','estadisticas','recuperar','ultimas-tallas','simulacion'].includes(document.body.dataset.page))return;
  const blocked=()=>excluded()||navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1';
  const tr=(es,en)=>(window.BEBEPUNT_I18N?.lang||document.documentElement.lang)==='en'?en:es;
  const stylesheet=document.createElement('link');stylesheet.rel='stylesheet';stylesheet.href=new URL('css/location-consent.css?v=20261129',rootURL).href;document.head.append(stylesheet);
  const entry=document.createElement('button');entry.id='zone-preferences';entry.type='button';entry.className='zone-preferences';
  (document.querySelector('footer')||document.body).append(entry);
  const panel=document.createElement('section');panel.id='zone-panel';panel.hidden=true;panel.setAttribute('aria-labelledby','zone-title');panel.setAttribute('role','region');document.body.append(panel);
  let epoch=0,controller=null,timer,openedBy=null,memoryChoice=null,outcome='';
  const choice=()=>{try{return savedChoice(localStorage)||memoryChoice;}catch{return memoryChoice;}};
  const remember=value=>{memoryChoice=value;try{localStorage.setItem(CHOICE_KEY,JSON.stringify({version:CONSENT_VERSION,choice:value,expires:Date.now()+90*86400000}));}catch{}};
  const cancelPending=()=>{epoch++;controller?.abort();controller=null;};
  function close(){clearTimeout(timer);panel.hidden=true;openedBy?.focus();}
  function decline(){cancelPending();remember('declined');outcome='';close();}
  function open(manual=false){clearTimeout(timer);cancelPending();openedBy=manual?entry:null;panel.hidden=false;render();if(manual)panel.querySelector('button')?.focus();}
  function render() {
    if(!entry.isConnected)(document.querySelector('footer')||document.body).append(entry);
    entry.textContent=tr('Preferencias de ubicación','Location preferences');
    if(panel.hidden)return;
    let status='';
    if(blocked())status=tr('Respetamos la señal de privacidad de tu navegador y no solicitamos tu ubicación.','We respect your browser’s privacy signal and do not request your location.');
    else if(['unavailable','imprecise'].includes(outcome))status=tr('No se ha registrado una localidad: el dispositivo no pudo facilitar una ubicación suficientemente precisa. Puedes reintentarlo al aceptar.','No town was recorded: the device could not provide a sufficiently accurate location. Accept to try again.');
    else if(choice()==='accepted')status=tr('Ya aceptaste. Rechazar retira el consentimiento para futuros envíos; aceptar solicita una nueva lectura.','You previously accepted. Reject withdraws consent for future submissions; accept requests a new reading.');
    panel.innerHTML=`<h2 id="zone-title">${tr('Privacidad y ubicación','Privacy and location')}</h2>
      <p>${tr('¿Nos permites usar la ubicación precisa de tu dispositivo para conocer desde qué localidad se visita BEBEPUNT? Solo la usaremos para estadísticas por zonas.','May we use your device’s precise location to understand which towns visit BEBEPUNT? We will only use it for statistics by area.')}</p>
      <p class="zone-detail">${tr('Al aceptar, el navegador puede pedirte permiso. Calcularemos la localidad cercana sin más pasos; no guardaremos las coordenadas ni las vincularemos a tu cuenta. Puedes rechazar y seguir navegando.','After you accept, your browser may ask for permission. We will estimate the nearby town without further steps; we will not store coordinates or link them to your account. You can reject and keep browsing.')} <a href="${new URL('politica-privacidad-bebepunt/privacidad/index.html#section-14',rootURL).href}">${tr('Política de privacidad','Privacy policy')}</a></p>
      <div class="zone-actions"><button type="button" id="zone-accept" ${blocked()?'disabled':''}>${tr('Aceptar y continuar','Accept and continue')}</button><button type="button" id="zone-decline">${tr('Rechazar y cerrar','Reject and close')}</button></div>
      <p class="zone-detail">${tr('Recordamos tu decisión 90 días, sin cookies de medición. Puedes cambiarla en «Preferencias de ubicación», al pie de la página.','We remember your choice for 90 days, without analytics cookies. You can change it in “Location preferences” at the bottom of the page.')}</p>
      ${status?`<p id="zone-status" role="status">${status}</p>`:''}`;
    panel.querySelector('#zone-decline').onclick=decline;
    panel.querySelector('#zone-accept').onclick=()=>{
      if(blocked())return render();
      cancelPending();remember('accepted');outcome='';const current=epoch;close();
      // Keep the geolocation request in this explicit user gesture. The notice stays closed.
      collectDeviceZone({geolocation:navigator.geolocation,send:request,isAllowed:()=>current===epoch&&choice()==='accepted'&&!blocked()})
        .then(result=>{if(current===epoch)outcome=result;});
    };
  }
  async function request(body) {
    const pending=new AbortController();controller=pending;
    const timeout=setTimeout(()=>pending.abort(),12000);
    try{
      if(production)await protectCounters();
      if(blocked()||pending.signal.aborted)throw Error('cancelled');
      // Protected previews use their existing session; public requests never send cookies.
      const response=await fetch(new URL('api/visitor-zone',rootURL),{method:'POST',credentials:preview&&!production?'same-origin':'omit',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:pending.signal});
      const result=await response.json();if(!response.ok)throw Error(result.error||'unavailable');return result;
    }finally{clearTimeout(timeout);if(controller===pending)controller=null;}
  }
  entry.onclick=()=>open(true);
  panel.addEventListener('keydown',event=>{if(event.key==='Escape')decline();});
  window.addEventListener('bebepunt:language',render);
  window.addEventListener('pagehide',cancelPending);
  function stopCollection(){cancelPending();close();entry.hidden=true;}
  window.addEventListener('bebepunt-audience-excluded',stopCollection);
  window.addEventListener('storage',event=>{
    if(event.key===EXCLUSION_KEY&&browserExcluded())stopCollection();
    if(event.key===CHOICE_KEY||event.key===null){memoryChoice=null;cancelPending();if(choice()==='declined')close();else render();}
  });
  render();
  if(!blocked()&&!choice()&&!location.pathname.includes('politica-privacidad'))timer=setTimeout(()=>{if(!blocked()&&!choice())open();},delay);
}
