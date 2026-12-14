import {regionName} from './region-names.mjs';
import {browserExcluded,excludeThisBrowser} from '../js/audience-preferences.mjs';
export async function show({db,root,tr,esc}) {
 let days=30,lastDays=30,data=null,zones=null,busy=false,query='',source='human';
 const num=n=>new Intl.NumberFormat().format(n||0);
 const countries=new Intl.DisplayNames([tr('es','en')],{type:'region'});
 const countryName=code=>{try{return code==='Unknown'?tr('Desconocido','Unknown'):countries.of(code)||code;}catch{return code;}};
 const value=(key,v,row)=>key==='country'?countryName(v):v==='Unknown'?tr('Desconocido','Unknown'):key==='region'?regionName(row.country,v):v??0;
 const table=(rows,columns)=>'<div style="overflow:auto"><table><thead><tr>'+columns.map(([k,t])=>'<th scope="col">'+esc(t)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+columns.map(([k])=>'<td>'+esc(value(k,r[k],r))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const exportRows=(headers,rows,name)=>{
  const cell=v=>'"'+String(v??'').replace(/^[\s\u0000-\u001f]*[=+@-]/,"'").replaceAll('"','""')+'"';
  const csv=[headers,...rows].map(row=>row.map(cell).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=name+'-'+days+'-dias.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 function render() {
  const d=data,human=source==='human',metric=human?'visits':'views';
  const trend=d.daily.filter(x=>human?x.day_label>=d.measurement_from:x.day_label>='2026-11-20'&&x.day_label<='2026-12-10');
  const max=Math.max(1,...trend.map(x=>Number(x[metric])));
  const cards=human?[
   [tr('Visitas estimadas','Estimated visits'),d.visits],
   [tr('Visitas de hoy','Visits today'),d.today_visits],
   [tr('Páginas vistas','Page views'),d.views],
   [tr('Países de origen','Countries of origin'),d.countries]
  ]:[[tr('Solicitudes históricas','Historical requests'),d.views],[tr('Países estimados','Estimated countries'),d.countries]];
  const areaCols=[['country',tr('País','Country')],['region',tr('Región','Region')],['city',tr('Localidad estimada','Estimated town')],[metric,human?tr('Visitas','Visits'):tr('Solicitudes','Requests')]];
  const pageCols=[['page',tr('Página','Page')],['views',human?tr('Vistas','Views'):tr('Solicitudes','Requests')]];
  if(human)pageCols.push(['visits',tr('Entradas','Entrances')]);
  const locale=tr('es-ES','en-GB');
  const controlsOpen=root.querySelector('#stats-controls')?.open;
  root.innerHTML=`<p class="eyebrow">BEBEPUNT · ${tr('ADMINISTRACIÓN','ADMINISTRATION')}</p>
  <h1>${tr('Estadísticas de la web','Website analytics')}</h1>
  <div class="toolbar">
    <label>${tr('Datos','Data')} <select id="stats-source">
      <option value="human" ${human?'selected':''}>${tr('Visitas filtradas','Filtered visits')}</option>
      <option value="historical" ${!human?'selected':''}>${tr('Histórico sin filtrar','Unfiltered history')}</option>
    </select></label>
    <label>${tr('Periodo','Period')} <select id="stats-period">${[1,7,30,90].map(n=>`<option value="${n}" ${n===days?'selected':''}>${n===1?tr('Hoy','Today'):n+tr(' días',' days')}</option>`).join('')}</select></label>
    <button id="stats-refresh">${tr('Actualizar','Refresh')}</button>
  </div>
  <p>${human?tr('Desde el 14 de diciembre de 2026 · Todos los canales de llegada. El primer día solo incluye las horas posteriores a la activación.','From 14 December 2026 · All traffic sources. The first day includes only the time after activation.'):tr('Del 20 de noviembre al 10 de diciembre de 2026. Estas solicitudes pueden incluir robots y pruebas. No se puede determinar cuáles fueron visitas humanas.','20 November to 10 December 2026. These requests may include bots and tests. Human visits cannot be identified retrospectively.')}</p>
  <div class="grid stats-cards">${cards.map(([label,n])=>`<section class="panel"><p>${label}</p><strong>${num(n)}</strong></section>`).join('')}</div>
  <p class="note">${human?tr('Las páginas vistas en la misma pestaña forman una visita hasta que pasan 30 minutos sin otra vista registrada. Una persona puede generar varias visitas.','Page views in one tab count as a visit until 30 minutes pass without another counted view. One person can account for several visits.'):tr('El histórico se conserva aparte. No hubo medición de audiencia entre la retirada del contador anterior el 10 de diciembre y la activación del nuevo el 14.','History is kept separate. No audience figures were collected between retirement of the old counter on 10 December and launch of the new one on 14 December.')}</p>
  <p class="note" id="stats-status" role="status">${tr('Actualizado','Updated')}: ${esc(new Date(d.updated_at).toLocaleString(locale,{timeZone:'Europe/Madrid'}))} · ${tr('Cada 30 segundos · Hora de Madrid','Every 30 seconds · Madrid time')}</p>
  <details class="panel" id="stats-controls" ${controlsOpen?'open':''}>
    <summary>${browserExcluded()?tr('Este navegador está excluido · Opciones de prueba','This browser is excluded · Test options'):tr('Excluir este navegador de las estadísticas','Exclude this browser from analytics')}</summary>
    <p>${tr('Inicia sesión como administrador en cada navegador de trabajo. La exclusión se conserva al cerrar sesión hasta que borres los datos del sitio. Para hacer pruebas en otro dispositivo, abre el enlace de prueba y sigue navegando en esa pestaña.','Sign in as an administrator in each work browser. The exclusion remains after sign-out until you clear site data. To test on another device, open the test link and stay in the same tab.')}</p>
    <p id="exclusion-status" role="status"></p><button type="button" class="secondary" id="exclude-browser">${tr('Excluir este navegador','Exclude this browser')}</button>
    <a class="button" href="../?audience_test=1" target="_blank" rel="noopener">${tr('Abrir web en modo de prueba','Open website in test mode')}</a>
  </details>
  ${!Number(d.views)?`<p class="empty">${human?tr('Aún no se han registrado vistas que superen los filtros en este periodo.','No views have passed the filters in this period yet.'):tr('No hay solicitudes históricas en el periodo elegido.','No historical requests in this period.')}</p>`:''}
  <section class="panel"><h2>${human?tr('Procedencia de las visitas','Where visits came from'):tr('Procedencia de las solicitudes','Where requests came from')}</h2>
  <p class="note">${tr('La conexión permite estimar la zona. La localidad puede corresponder al operador o a una VPN, y no al lugar donde está la persona.','The connection provides an approximate area. The town may reflect the network provider or a VPN rather than the person’s physical location.')}</p>
  ${human&&d.visits?`<p>${tr('Visitas con país conocido','Visits with a known country')}: ${num(d.located_visits)} / ${num(d.visits)}</p>`:''}
  ${d.locations.length?table(d.locations,areaCols):`<p>${tr('Sin datos de procedencia en este periodo.','No location data for this period.')}</p>`}
  <p class="note">${tr('Zonas mostradas','Areas shown')}: ${num(d.locations.length)} / ${num(d.locations_total)}</p>
  <button id="stats-csv" class="secondary" ${d.locations.length?'':'disabled'}>${tr('Exportar estas zonas (CSV)','Export these areas (CSV)')}</button></section>
  ${trend.length?`<section class="panel"><h2>${human?tr('Visitas por día','Visits by day'):tr('Solicitudes por día','Requests by day')}</h2><div class="stats-chart">${trend.map(x=>`<div><span>${esc(x.day_label)}</span><span aria-hidden="true"><i style="width:${100*x[metric]/max}%"></i></span><span>${num(x[metric])}</span></div>`).join('')}</div></section>`:''}
  ${d.pages.length?`<section class="panel"><h2>${tr('Páginas más visitadas','Top pages')}</h2>${human?`<p class="note">${tr('Una entrada es la primera página contabilizada en una visita.','An entrance is the first page counted in a visit.')}</p>`:''}${table(d.pages,pageCols)}</section>`:''}
  <section class="panel"><h2>${tr('Zonas compartidas con permiso','Areas shared with permission')}</h2>
  <p>${human?tr('Solo se aceptan nuevas lecturas con un margen de error declarado de hasta 150 m y una localidad cercana sin ambigüedades. Esto puede reducir el número de aportaciones. El nombre es una estimación del núcleo cercano, no una dirección ni un límite municipal verificado.','New readings must have a reported margin of error of 150 m or less and one unambiguous nearby town. This may reduce the number of reports. The result is a nearby settlement estimate, not an address or a verified municipal boundary.'):tr('Las estimaciones anteriores admitían un margen declarado de hasta 500 m. Se distinguen de las localidades elegidas o confirmadas manualmente.','Historical estimates allowed a reported margin of up to 500 m and are shown separately from manually selected or confirmed towns.')}</p>
  <div class="grid">${[[tr('Aportaciones de localidad','Town contributions'),zones.reports],[tr('Estimadas con alta precisión','Estimated with high accuracy'),zones.estimated_reports],[tr('Confirmadas anteriormente','Previously confirmed'),zones.device_reports],[tr('Selección manual anterior','Previous manual selection'),zones.selected_reports]].slice(0,human?2:4).map(([name,n])=>`<div><p>${name}</p><strong style="font-size:28px">${num(n)}</strong></div>`).join('')}</div>
  <p class="note">${tr('Son aportaciones, no personas únicas ni páginas vistas. No se suman al contador general. Una persona puede aportar más de una vez y quienes no comparten su zona no aparecen en esta muestra. Las cifras antiguas no se pueden precisar retroactivamente.','These are contributions, not unique people or page views. They are not added to the general counter. A person can contribute more than once; people who do not share an area are absent from this sample. Historical figures cannot be made more precise retrospectively.')}</p>
  <label for="zone-filter">${tr('Filtrar por localidad, provincia o país','Filter by town, province or country')}</label><input id="zone-filter" type="search" style="width:100%;max-width:460px;margin:10px 0" placeholder="${tr('Por ejemplo, Ayora o Valencia','For example, Ayora or Valencia')}">
  <div id="zone-table"></div><p class="note">${tr('Zonas en el periodo','Locations in period')}: ${num(zones.locations_total)}. ${tr('Se muestran hasta 1.000 zonas. Solo administradores; conservación de 90 días.','Up to 1,000 locations shown. Administrators only; retained for 90 days.')}</p>
  <button type="button" id="zone-csv" class="secondary">${tr('Exportar zonas compartidas (CSV)','Export shared areas (CSV)')}</button></section>
  <p class="note">${tr('Para contar una vista se requieren tres segundos de visibilidad, interacción y comprobación contra robots. Pueden faltar visitas muy breves, sin interacción o con bloqueadores, y algunos robots avanzados pueden pasar el filtro. Se excluyen las pruebas identificadas, los administradores reconocidos y las señales de privacidad DNT y GPC. Solo se conservan totales diarios durante 90 días.','A view requires three seconds of visibility, an interaction and a bot check. Short or passive visits and visits with blockers may be missed; advanced bots may pass. Identified tests, recognised administrators and browsers signalling DNT or GPC are excluded. Only daily totals are retained for 90 days.')}</p>`;
  root.querySelector('#exclude-browser').onclick=()=>{const ok=excludeThisBrowser();root.querySelector('#exclusion-status').textContent=ok?tr('Este navegador está excluido.','This browser is excluded.'):tr('Permite el almacenamiento local para recordar la exclusión.','Allow local storage to remember the exclusion.');if(ok)window.dispatchEvent(new Event('bebepunt-audience-excluded'));};
  root.querySelector('#stats-source').onchange=e=>{source=e.target.value;refresh();};
  root.querySelector('#stats-period').onchange=e=>{days=+e.target.value;refresh();};
  root.querySelector('#stats-refresh').onclick=refresh;
  root.querySelector('#stats-csv').onclick=()=>exportRows(areaCols.map(([,title])=>title),d.locations.map(r=>areaCols.map(([key])=>value(key,r[key],r))),'bebepunt-'+(human?'visitas':'historico')+'-zonas');
  const cols=[['country',tr('País','Country')],['region',tr('Región','Region')],['province',tr('Provincia / área','Province / area')],['city',tr('Localidad','Town')],['estimated_reports',tr('Estimación del dispositivo','Device estimate')],['device_reports',tr('Confirmación anterior','Previous confirmation')],['selected_reports',tr('Manual','Manual')],['reports',tr('Aportaciones','Contributions')]];
  if(human)cols.splice(5,2);
  let filtered=zones.locations;
  root.querySelector('#zone-filter').value=query;
  const filter=()=>{query=root.querySelector('#zone-filter').value;const q=query.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase();filtered=zones.locations.filter(r=>[countryName(r.country),r.region,r.province,r.city].join(' ').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase().includes(q));root.querySelector('#zone-table').innerHTML=filtered.length?table(filtered,cols):`<p class="empty">${tr('No hay aportaciones para esta selección.','There are no contributions for this selection.')}</p>`;};
  root.querySelector('#zone-filter').oninput=filter;filter();
  root.querySelector('#zone-csv').onclick=()=>exportRows(cols.map(([,title])=>title),filtered.map(r=>cols.map(([k])=>value(k,r[k],r))),'bebepunt-'+(human?'visitas':'historico')+'-zonas-compartidas');
 }
 async function refresh() {
  if(busy)return;busy=true;
  const requestedSource=source,requestedDays=days;
  try {const [r,z]=await Promise.all([db.rpc(requestedSource==='human'?'website_human_dashboard':'website_audience_dashboard',{days:requestedDays}),db.rpc('website_zone_series',{days:requestedDays,filtered:requestedSource==='human'})]);if(r.error||z.error)throw r.error||z.error;if(source!==requestedSource||days!==requestedDays)return;data=r.data;lastDays=requestedDays;zones=z.data;render();}
  catch {if(source!==requestedSource||days!==requestedDays)return;const msg=tr('No se han podido actualizar las estadísticas. Reintenta actualizando la página.','Statistics could not be updated. Refresh the page to retry.');const status=root.querySelector('#stats-status');if(status){status.textContent=msg;root.querySelector('#stats-csv').disabled=true;root.querySelector('#zone-csv').disabled=true;root.querySelector('#stats-source').value=data.series==='human_v1'?'human':'historical';source=root.querySelector('#stats-source').value;days=lastDays;root.querySelector('#stats-period').value=String(days);}else root.innerHTML='<p role="alert">'+msg+'</p>';}
  finally {busy=false;if(source!==requestedSource||days!==requestedDays)refresh();}
 }
 await refresh();clearInterval(window.bebepuntStatsTimer);
 window.bebepuntStatsTimer=setInterval(()=>{if(!document.hidden&&document.activeElement?.id!=='zone-filter')refresh();},30000);
}
