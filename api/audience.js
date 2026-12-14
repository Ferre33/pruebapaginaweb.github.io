import {createHash} from 'node:crypto';
import {audiencePage, audienceGeography} from '../server/audience.mjs';
import {ignoredRequest, humanCheck, liveHost} from '../server/audience-check.mjs';

const fields = new Set(['path','operationId','startedAt','visibleMs','interacted','dryRun','entry']);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

// A signed-in account is used only to exclude administrators, never saved in analytics.
async function administrator(headers, env, send) {
  if (!headers.authorization) return false;
  if (!/^Bearer [A-Za-z0-9_.-]+$/.test(headers.authorization)) return null;
  const base=env.SUPABASE_URL.replace(/\/$/,''), apikey=env.SUPABASE_SERVICE_ROLE_KEY;
  // Supabase validates the existing session; ask only for a boolean, never a user/profile.
  const response=await send(base+'/rest/v1/rpc/is_admin',{method:'POST',
    headers:{apikey,Authorization:headers.authorization,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(3000)});
  if(!response.ok)return null;
  const admin=await response.json();
  return typeof admin==='boolean'?admin:null;
}

export function createAudienceHandler({env=process.env,send=fetch,verify,now=Date.now}={}) {
  return async (req,res) => {
    res.setHeader('Cache-Control','private, no-store');
    const skip=reason=>res.status(200).json({recorded:false,reason});
    const h=req.headers, host=h.host, origin=h.origin;
    const live=env.VERCEL_ENV==='production' && liveHost(host);
    const preview=env.VERCEL_ENV==='preview' && typeof host==='string' && host.endsWith('.vercel.app');
    if((!live&&!preview)||origin!==`https://${host}`)return res.status(403).json({recorded:false});
    if(req.method!=='POST')return res.status(405).json({recorded:false});
    const ignored=ignoredRequest(h);
    if(ignored)return skip(ignored);
    if(!/^application\/json(?:;|$)/i.test(h['content-type']||''))return res.status(415).json({recorded:false});
    let b;
    try {
      const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
      if(!raw||Buffer.byteLength(raw)>1200)return res.status(413).json({recorded:false});
      b=JSON.parse(raw);
      if(!b||Array.isArray(b)||Object.keys(b).some(k=>!fields.has(k)))throw Error();
      if(!audiencePage(b.path)||!uuid.test(b.operationId)||!Number.isSafeInteger(b.startedAt)||b.startedAt>now()+30000||b.startedAt<now()-300000)throw Error();
      if(b.interacted!==true||!Number.isFinite(b.visibleMs)||b.visibleMs<3000||b.visibleMs>300000)throw Error();
      if(typeof b.dryRun!=='boolean'||typeof b.entry!=='boolean'||typeof b.operationId!=='string')throw Error();
    }catch{return res.status(400).json({recorded:false});}
    if(preview&&b.dryRun!==true)return skip('preview');
    // Missing proof is never interpreted as human traffic. No navigation is blocked.
    try {
      const reason=await humanCheck(h,verify);
      if(reason)return skip(reason);
      if(b.dryRun===true||!live)return skip('test_verified');
      if(!env.SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY)return res.status(503).json({recorded:false});
      const admin=await administrator(h,env,send);
      if(admin!==false)return skip(admin===true?'administrator':'unverified_account');
      const headers=new Headers();
      for(const name of ['x-vercel-ip-country','x-vercel-ip-country-region','x-vercel-ip-city'])if(typeof h[name]==='string')headers.set(name,h[name]);
      const p={page:audiencePage(b.path),...audienceGeography(headers),entry:b.entry};
      const receipt=createHash('sha256').update(b.operationId).digest('hex');
      const key=env.SUPABASE_SERVICE_ROLE_KEY;
      const response=await send(env.SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/rpc/record_website_human_pageview',{
        method:'POST',headers:{'Content-Type':'application/json',apikey:key,Authorization:`Bearer ${key}`},
        body:JSON.stringify({p,receipt}),signal:AbortSignal.timeout(4000)
      });
      if(!response.ok){console.warn('audience_write_failed');return res.status(503).json({recorded:false});}
      return res.status(200).json({recorded:(await response.json())===true});
    }catch{
      // Never log tokens, browser signals, IPs, account data or request bodies.
      console.warn('audience_check_unavailable');
      return res.status(503).json({recorded:false});
    }
  };
}
export default createAudienceHandler();
