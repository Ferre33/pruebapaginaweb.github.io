import {checkBotId} from 'botid/server';
import {automatedAgent} from './audience.mjs';

export const liveHost = host => host === 'bebepunt.com' || host === 'www.bebepunt.com';

export function ignoredRequest(h) {
  if (h.dnt==='1'||h['sec-gpc']==='1') return 'privacy';
  if (h['x-vercel-protection-bypass'] || /(?:^|;\s*)__vercel_protection_bypass=/.test(h.cookie||'')) return 'test';
  if (automatedAgent(h['user-agent'])||/prefetch|prerender/i.test(`${h.purpose} ${h['sec-purpose']}`)) return 'automation';
  if (h['sec-fetch-site']!=='same-origin'||h['sec-fetch-dest']!=='empty') return 'context';
  return null;
}

export async function humanCheck(headers, verify=checkBotId) {
  if (!headers['x-is-human']) return 'unverified';
  const result=await verify({developmentOptions:{isDevelopment:false},advancedOptions:{checkLevel:'basic'}});
  if (result?.isHuman!==true || result.isBot!==false || result.isVerifiedBot===true || result.bypassed===true) return 'automation';
  return null;
}
