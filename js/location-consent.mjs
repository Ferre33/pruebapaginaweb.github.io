import {browserExcluded,EXCLUSION_KEY,testMode,protectCounters} from './audience-preferences.mjs';
export const CHOICE_KEY='bebepunt.zone.preference.v1';
export const CONSENT_VERSION='2026-11-29';
export function coordinateCell(coords) {
  // Ask for high accuracy, but transmit only thousandths of a degree (not raw GPS).
  if(!coords||!Number.isFinite(coords.latitude)||Math.abs(coords.latitude)>90||!Number.isFinite(coords.longitude)||Math.abs(coords.longitude)>180||!Number.isFinite(coords.accuracy)||coords.accuracy<0||coords.accuracy>150)return null;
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
export function startLocationConsent({rootURL=new URL('../',import.meta.url)}={}) {
  if(document.getElementById('zone-panel'))return;
  const production=['bebepunt.com','www.bebepunt.com'].includes(location.hostname);
  const preview=location.hostname.endsWith('.vercel.app');
  if(!production&&!preview)return;
  // A shareable visual preview must never ask for GPS, update consent or post a report.
  const demo=testMode()&&new URL(location.href).searchParams.get('zone_preview')==='1';
  const excluded=()=>navigator.webdriver||browserExcluded()||testMode();
  if(!demo&&excluded())return;
  if(['admin','estadisticas','recuperar','ultimas-tallas','simulacion'].includes(document.body.dataset.page))return;
  const privacySignal=()=>navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1';
  const blocked=()=>excluded()||privacySignal();
  const tr=(es,en)=>(window.BEBEPUNT_I18N?.lang||document.documentElement.lang)==='en'?en:es;
  const policy=new URL('politica-privacidad-bebepunt/privacidad/index.html#section-14',rootURL);
  const isLegal=location.pathname.includes('/politica-privacidad-bebepunt/');
  const entry=document.querySelector('[data-zone-preferences]')||document.createElement('a');
  entry.id='zone-preferences';
  entry.href=policy.href;
  entry.setAttribute('aria-haspopup','dialog');
  const panel=document.createElement('dialog');
  if(typeof panel.showModal!=='function')return; // Static footer link still opens the policy.
  panel.id='zone-panel';
  panel.setAttribute('aria-labelledby','zone-title');
  panel.setAttribute('aria-describedby','zone-question zone-detail');
  document.body.append(panel);
  let epoch=0,controller=null,manual=false,memoryChoice=null,outcome='';
  const choice=()=>{if(demo)return null;try{return savedChoice(localStorage)||memoryChoice;}catch{return memoryChoice;}};
  const remember=value=>{memoryChoice=value;try{localStorage.setItem(CHOICE_KEY,JSON.stringify({version:CONSENT_VERSION,choice:value,expires:Date.now()+90*86400000}));}catch{}};
  const cancelPending=()=>{epoch++;controller?.abort();controller=null;};
  function visibility(){
    document.documentElement.classList.toggle('zone-open',panel.open);
    document.dispatchEvent(new Event('bebepunt:zone-visibility'));
  }
  function close(){
    if(!panel.open)return;
    panel.close();
    visibility();
    if(manual)entry.focus({preventScroll:true});
  }
  function decline(){
    cancelPending();
    if(!demo)remember('declined');
    outcome='';
    close();
  }
  function accept(){
    if(demo)return close();
    if(blocked())return;
    cancelPending();
    remember('accepted');
    outcome='';
    const current=epoch;
    close();
    // Only the explicit consent action can trigger a single browser permission request.
    collectDeviceZone({geolocation:navigator.geolocation,send:request,
      isAllowed:()=>current===epoch&&choice()==='accepted'&&!blocked()})
      .then(result=>{if(current===epoch)outcome=result;});
  }
  function open(fromFooter=false){
    if(panel.open)return;
    manual=fromFooter;
    renderPanel();
    panel.showModal();
    panel.scrollTop=0;
    visibility();
  }
  function renderEntry() {
    if(!entry.isConnected)(document.querySelector('footer')||document.body).append(entry);
    entry.textContent=tr('Cookies y ubicación','Cookies and location');
  }
  function renderPanel() {
    const disabled=!demo&&blocked();
    let status='';
    if(demo)status=tr('Vista previa: no se pedirá tu ubicación ni se guardará tu elección.','Preview: your location will not be requested and your choice will not be saved.');
    else if(disabled)status=tr('Respetamos la señal de privacidad de tu navegador. No solicitaremos tu ubicación.','Your browser’s privacy signal is active. We will not ask for your location.');
    else if(['unavailable','imprecise'].includes(outcome))status=tr('No se pudo registrar una localidad. Si quieres volver a intentarlo, pulsa «Aceptar y continuar».','No town could be recorded. To try again, choose “Accept and continue”.');
    else if(choice()==='accepted')status=tr('Ya aceptaste. Puedes retirar el permiso con «Rechazar y continuar». Si aceptas de nuevo, pediremos otra lectura.','You previously accepted. Choose “Reject and continue” to withdraw. Accepting again requests a new reading.');
    else if(choice()==='declined')status=tr('Elegiste no compartir tu ubicación.','You chose not to share your location.');
    panel.innerHTML=`
      <div class="zone-head"><img src="${new URL('img/optimized/logo-bebepunt-largo.webp',rootURL).href}" width="156" alt="BEBEPUNT">
        <button type="button" class="zone-language" lang="${tr('en','es')}">${tr('English','Español')}</button>
      </div>
      <h2 id="zone-title" tabindex="-1" autofocus>${tr('Cookies y ubicación','Cookies and location')}</h2>
      <p id="zone-question">${tr('Para continuar, elige si nos permites usar tu ubicación una vez para estimar tu localidad. Solo la usaremos para estadísticas por zonas.','To continue, choose whether we may use your location once to estimate your town. We use it only for regional statistics.')}</p>
      <p id="zone-detail">${tr('Si aceptas, el navegador puede pedirte permiso. Solo guardamos recuentos por localidad, sin conservar tus coordenadas.','If you accept, your browser may ask for permission. We keep only counts by town, not your coordinates.')}</p>
      ${status?`<p id="zone-status" role="status">${status}</p>`:''}
      <div class="zone-actions">
        <button type="button" id="zone-accept" ${disabled?'disabled':''}>${tr('Aceptar y continuar','Accept and continue')}</button>
        <button type="button" id="zone-decline">${tr('Rechazar y continuar','Reject and continue')}</button>
      </div>
      <p class="zone-note">${tr('Ambas opciones dan acceso a la web. Recordamos tu elección 90 días. La zona aproximada de conexión se estima por separado, sin cookies de medición.','Both choices give you full access. We remember your choice for 90 days. We estimate the approximate area of your connection separately, without analytics cookies.')}
        <a href="${policy.href}" target="_blank" rel="noopener noreferrer">${tr('Más información','Learn more')}</a>
      </p>`;
    panel.querySelector('#zone-decline').onclick=decline;
    panel.querySelector('#zone-accept').onclick=accept;
    const language=panel.querySelector('.zone-language');
    if(!window.BEBEPUNT_I18N?.set)language.hidden=true;
    else language.onclick=()=>{
      const lang=tr('en','es');
      const link=demo&&document.querySelector('[data-language-link="'+lang+'"]');
      if(link){
        const destination=new URL(link.href);
        destination.searchParams.set('audience_test','1');
        destination.searchParams.set('zone_preview','1');
        location.assign(destination);
      }else window.BEBEPUNT_I18N.set(lang);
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
  entry.onclick=event=>{event.preventDefault();open(true);};
  panel.addEventListener('cancel',event=>{
    event.preventDefault();
    if(manual)close();else decline();
  });
  window.addEventListener('bebepunt:language',()=>{
    renderEntry();
    if(panel.open){renderPanel();panel.querySelector('#zone-title')?.focus();}
  });
  window.addEventListener('pagehide',cancelPending);
  function stopCollection(){cancelPending();close();entry.hidden=true;}
  window.addEventListener('bebepunt-audience-excluded',stopCollection);
  function syncChoice(){
    if(demo)return;
    if(excluded())return stopCollection();
    memoryChoice=null;
    cancelPending();
    if(choice()||privacySignal())close();
    else if(!isLegal)open();
  }
  window.addEventListener('storage',event=>{
    if(event.key===EXCLUSION_KEY||event.key===CHOICE_KEY||event.key===null)syncChoice();
  });
  window.addEventListener('pageshow',event=>{if(event.persisted)syncChoice();});
  renderEntry();
  if(!isLegal&&(demo||(!blocked()&&!choice())))open();
}
