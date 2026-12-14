// Filtered page views stay separate from the optional device locality estimate.
(() => {
  try { localStorage.removeItem('bebepunt.analytics.choice.v1'); } catch {}
  try { sessionStorage.removeItem('bebepunt.analytics.session.v1'); } catch {}
  const source=document.currentScript?.src;
  if(source)import(new URL('location-consent.mjs?v=20261214-choice',source)).then(module=>module.startLocationConsent()).catch(()=>{});
  if(source)import(new URL('human-audience.mjs?v=20261214-choice',source)).then(module=>module.startHumanAudience()).catch(()=>{});
})();
