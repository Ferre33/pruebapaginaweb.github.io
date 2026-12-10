import {createHash} from 'node:crypto';
import {checkBotId} from 'botid/server';
import {audiencePage, audienceGeography, automatedAgent} from '../server/audience.mjs';

const productionHosts = new Set(['bebepunt.com', 'www.bebepunt.com']);
const fields = new Set(['path','operationId','startedAt','visibleMs','interacted','dryRun']);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

// A signed-in account is used only to exclude administrators, never saved in analytics.
async function administrator(headers, env, send) {
  if (!headers.authorization) return false;
  if (!/^Bearer [A-Za-z0-9_.-]+$/.test(headers.authorization)) return null;
  const base=env.SUPABASE_URL.replace(/\/$/,''), apikey=env.SUPABASE_SERVICE_ROLE_KEY;
  const userResponse=await send(base+'/auth/v1/user',{headers:{apikey,Authorization:headers.authorization},signal:AbortSignal.timeout(3000)});
  if(!userResponse.ok)return null;
  const user=await userResponse.json();
  if(!/^[a-f0-9-]{36}$/i.test(user.id||''))return null;
  const response=await send(base+'/rest/v1/profiles?select=role&id=eq.'+user.id,{headers:{apikey,Authorization:`Bearer ${apikey}`},signal:AbortSignal.timeout(3000)});
  if(!response.ok)return null;
  const rows=await response.json();
  return rows.length===1 ? rows[0].role==='admin' : null;
}

export function createAudienceHandler({env=process.env,send=fetch,verify=checkBotId,now=Date.now}={}) {
  return async (req,res) => {
    res.setHeader('Cache-Control','private, no-store');
    const skip=reason=>res.status(200).json({recorded:false,reason});
    const h=req.headers, host=h.host, origin=h.origin;
    const live=env.VERCEL_ENV==='production' && productionHosts.has(host);
    const preview=env.VERCEL_ENV==='preview' && typeof host==='string' && host.endsWith('.vercel.app');
    if((!live&&!preview)||origin!==`https://${host}`)return res.status(403).json({recorded:false});
    if(req.method!=='POST')return res.status(405).json({recorded:false});
    if(h.dnt==='1'||h['sec-gpc']==='1')return skip('privacy');
    if(h['x-vercel-protection-bypass'] || /(?:^|;\s*)__vercel_protection_bypass=/.test(h.cookie||''))return skip('test');
    if(automatedAgent(h['user-agent'])||/prefetch|prerender/i.test(`${h.purpose} ${h['sec-purpose']}`))return skip('automation');
    if(h['sec-fetch-site']!=='same-origin'||h['sec-fetch-dest']!=='empty')return skip('context');
    if(!/^application\/json(?:;|$)/i.test(h['content-type']||''))return res.status(415).json({recorded:false});
    let b;
    try {
      const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
      if(!raw||Buffer.byteLength(raw)>1200)return res.status(413).json({recorded:false});
      b=JSON.parse(raw);
      if(!b||Array.isArray(b)||Object.keys(b).some(k=>!fields.has(k)))throw Error();
      if(!audiencePage(b.path)||!uuid.test(b.operationId)||!Number.isSafeInteger(b.startedAt)||b.startedAt>now()+30000||b.startedAt<now()-300000)throw Error();
      if(b.interacted!==true||!Number.isFinite(b.visibleMs)||b.visibleMs<3000||b.visibleMs>300000)throw Error();
      if(b.dryRun!==undefined&&typeof b.dryRun!=='boolean')throw Error();
    }catch{return res.status(400).json({recorded:false});}
    if(preview&&b.dryRun!==true)return skip('preview');
    // Missing proof is never interpreted as human traffic. No navigation is blocked.
    if(!h['x-is-human'])return skip('unverified');
    try {
      const verdict=await verify({developmentOptions:{isDevelopment:false},advancedOptions:{checkLevel:'basic'}});
      if(verdict?.isHuman!==true||verdict.isBot!==false||verdict.isVerifiedBot===true||verdict.bypassed===true)return skip('automation');
      if(b.dryRun===true||!live)return skip('test_verified');
      if(!env.SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY)return res.status(503).json({recorded:false});
      const admin=await administrator(h,env,send);
      if(admin!==false)return skip(admin===true?'administrator':'unverified_account');
      const headers=new Headers();
      for(const name of ['x-vercel-ip-country','x-vercel-ip-country-region','x-vercel-ip-city'])if(typeof h[name]==='string')headers.set(name,h[name]);
      const p={page:audiencePage(b.path),...audienceGeography(headers)};
      const receipt=createHash('sha256').update(b.operationId).digest('hex');
      const key=env.SUPABASE_SERVICE_ROLE_KEY;
      const response=await send(env.SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/rpc/record_website_human_pageview',{
        method:'POST',headers:{'Content-Type':'application/json',apikey:key,Authorization:`Bearer ${key}`},
        body:JSON.stringify({p,receipt}),signal:AbortSignal.timeout(4000)
      });
      if(!response.ok)return res.status(503).json({recorded:false});
      return res.status(200).json({recorded:(await response.json())===true});
    }catch{
      // Never log tokens, browser signals, IPs, account data or request bodies.
      return res.status(503).json({recorded:false});
    }
  };
}
export default createAudienceHandler();
