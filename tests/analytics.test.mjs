import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {audiencePage,audienceGeography} from '../server/audience.mjs';
import {createAudienceHandler} from '../api/audience.js';
import {startHumanAudience} from '../js/human-audience.mjs';
import {EXCLUSION_KEY,excludeThisBrowser,startsVisit,rememberView,testMode} from '../js/audience-preferences.mjs';
const timestamp=1796922000000;
const env={VERCEL_ENV:'production',SUPABASE_URL:'https://example.test',SUPABASE_SERVICE_ROLE_KEY:'test-only'};
const proof={isHuman:true,isBot:false,isVerifiedBot:false,bypassed:false};
const body=()=>({path:'/',operationId:'d25866ef-a0da-4bae-80b1-e9b081dc2897',startedAt:timestamp,visibleMs:3200,interacted:true,dryRun:false,entry:true});
const headers=()=>({host:'bebepunt.com',origin:'https://bebepunt.com','content-type':'application/json','user-agent':'Mozilla/5.0','sec-fetch-site':'same-origin','sec-fetch-dest':'empty','x-is-human':'test-proof','x-vercel-ip-country':'ES','x-vercel-ip-country-region':'VC','x-vercel-ip-city':'Ayora'});
async function request({h={},b={},method='POST',verification=proof,environment=env,send=async()=>({ok:true,json:async()=>true}),verify}={}){
 let code,result,checks=0,writes=0;
 const handler=createAudienceHandler({env:environment,now:()=>timestamp,verify:verify|| (async options=>{checks++;assert.equal(options.advancedOptions.checkLevel,'basic');assert.equal(options.developmentOptions.isDevelopment,false);return verification;}),send:async(...args)=>{writes++;return send(...args);}});
 const res={setHeader(){},status(n){code=n;return this;},json(v){result=v;return this;}};
 await handler({method,headers:{...headers(),...h},body:typeof b==='string'?b:{...body(),...b}},res);
 return {code,result,checks,writes};
}
test('only whitelisted page buckets and sanitized geography enter aggregates',()=>{
 assert.equal(audiencePage('/en/colecciones/ceremonia/index.html'),'/colecciones/index.html');
 assert.equal(audiencePage('/en/'),'/index.html');
 for(const path of ['/portal/admin.html','/portal/estadisticas.html','/portal/ultimas-tallas.html','/portal/recuperar.html','/img/a.png','/missing','/?email=private@example.test'])assert.equal(audiencePage(path),null);
 assert.deepEqual(audienceGeography(new Headers({'x-vercel-ip-country':'invalid','x-vercel-ip-city':'person@example.test','x-vercel-ip-country-region':'%E0%A4%A'})),{country:'Unknown',region:'Unknown',city:'Unknown'});
 assert.equal(audienceGeography(new Headers({'x-vercel-ip-city':'Val%C3%A8ncia'})).city,'València');
});
test('qualified human page sends only aggregate geography and an unlinked operation hash',async()=>{
 const r=await request({h:{cookie:'unrelated=secret','x-forwarded-for':'203.0.113.1',referer:'https://search.test/?q=private'},send:async(url,options)=>{
  assert.equal(url,'https://example.test/rest/v1/rpc/record_website_human_pageview');
  const data=JSON.parse(options.body);assert.deepEqual(data.p,{page:'/index.html',country:'ES',region:'VC',city:'Ayora',entry:true});assert.match(data.receipt,/^[a-f0-9]{64}$/);assert.deepEqual(Object.keys(data),['p','receipt']);assert(options.signal);return {ok:true,json:async()=>true};
 }});
 assert.equal(r.result.recorded,true);assert.equal(r.checks,1);assert.equal(r.writes,1);
});
test('detected, verified, bypassed, unknown and failed bot checks never write',async()=>{
 for(const verification of [{isHuman:false,isBot:true},{...proof,isVerifiedBot:true},{...proof,bypassed:true},{},null]){
  const r=await request({verification});assert.equal(r.result.recorded,false);assert.equal(r.writes,0);
 }
 const r=await request({verify:async()=>{throw Error('offline');}});assert.equal(r.code,503);assert.equal(r.writes,0);
});
test('missing proof, bots, privacy signals, precrawls, test bypasses and wrong origins do not count',async()=>{
 for(const h of [{'x-is-human':''},{'user-agent':'Googlebot'},{'user-agent':'Mozilla/5.0 HeadlessChrome'},{dnt:'1'},{'sec-gpc':'1'},{purpose:'prefetch'},{'x-vercel-protection-bypass':'test'},{cookie:'__vercel_protection_bypass=test'},{origin:'https://evil.test'},{'sec-fetch-site':'cross-site'},{'sec-fetch-dest':'document'},{host:'deployment.vercel.app',origin:'https://deployment.vercel.app'}]){
  const r=await request({h});assert.equal(r.result.recorded,false,JSON.stringify(h));assert.equal(r.writes,0);assert.equal(r.checks,0);
 }
 assert.equal((await request({method:'GET'})).code,405);
});
test('rejects forged geography, unknown fields, no interaction, short/expired events and large bodies',async()=>{
 for(const b of [{country:'US'},{email:'someone@example.test'},{path:'/admin'},{interacted:false},{visibleMs:1000},{startedAt:timestamp-300001},{startedAt:timestamp+30001},{operationId:'not-a-uuid'},{dryRun:'false'},{entry:1},{entry:'true'}]){
  const r=await request({b});assert.equal(r.code,400,JSON.stringify(b));assert.equal(r.writes,0);
 }
 assert.equal((await request({b:'a'.repeat(1201)})).code,413);
});
test('previews and explicit test events can verify but never write production totals',async()=>{
 const r=await request({b:{dryRun:true}});assert.equal(r.result.reason,'test_verified');assert.equal(r.checks,1);assert.equal(r.writes,0);
 const h={host:'preview.vercel.app',origin:'https://preview.vercel.app'};
 const p=await request({environment:{...env,VERCEL_ENV:'preview'},h,b:{dryRun:true}});assert.equal(p.result.reason,'test_verified');assert.equal(p.writes,0);
 const p2=await request({environment:{...env,VERCEL_ENV:'preview'},h});assert.equal(p2.checks,0);assert.equal(p2.writes,0);
});
test('authenticated administrators are excluded using a verified account, clients can count without storing identity',async()=>{
 for(const role of ['admin','shop']){
  const calls=[];
  const r=await request({h:{authorization:'Bearer test-token'},send:async(url,options)=>{
   calls.push(url);
   if(url.endsWith('/rpc/is_admin')){assert.equal(options.headers.Authorization,'Bearer test-token');return {ok:true,json:async()=>role==='admin'};}
   assert(!JSON.stringify(options).includes('test-token'));return {ok:true,json:async()=>true};
  }});
  assert.equal(r.result.recorded,role==='shop');assert.equal(calls.length,role==='admin'?1:2);
 }
 const r=await request({h:{authorization:'Bearer invalid'},send:async()=>({ok:false})});assert.equal(r.result.reason,'unverified_account');assert.equal(r.writes,1);
});
test('database duplicates remain false and outages do not become successful measurements',async()=>{
 assert.equal((await request({send:async()=>({ok:true,json:async()=>false})})).result.recorded,false);
 for(const send of [async()=>({ok:false}),async()=>{throw Error('unavailable');}])assert.equal((await request({send})).code,503);
 assert.equal((await request({environment:{VERCEL_ENV:'production'}})).code,503);
});
function browser({host='bebepunt.com',path='/',webdriver=false,excluded=false,dnt=false}={}){
 let time=0,tick,callbacks=new Map(),eventListeners=new Map(),calls=[];const saved=new Map(excluded?[[EXCLUSION_KEY,'1']]:[]);
 const storage={getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
 const modal={open:false};
 const doc={visibilityState:'visible',prerendering:false,getElementById:id=>id==='zone-panel'?modal:null,addEventListener:(k,fn)=>callbacks.set(k,fn),removeEventListener:k=>callbacks.delete(k)};
 const win={location:{href:`https://${host}${path}`},crypto:{randomUUID:()=>body().operationId},localStorage:storage,sessionStorage:storage,setTimeout:()=>2,clearTimeout(){},setInterval:fn=>{tick=fn;return 1;},clearInterval(){},addEventListener:(k,fn)=>eventListeners.set(k,fn),removeEventListener:k=>eventListeners.delete(k),fetch:async(url,options)=>{calls.push(JSON.parse(options.body));return {json:async()=>({recorded:true})};}};
 startHumanAudience({win,doc,nav:{webdriver,doNotTrack:dnt?'1':'0',userAgent:'Mozilla/5.0'},clock:()=>time,now:()=>timestamp+time,protect:async()=>{}});
 return {calls,storage,advance:n=>{time+=n;tick?.();},event:(type,trusted=true)=>callbacks.get(type)?.({isTrusted:trusted}),hidden:v=>{doc.visibilityState=v?'hidden':'visible';callbacks.get('visibilitychange')?.();},notice:open=>{modal.open=open;callbacks.get('bebepunt:zone-visibility')?.();}};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('reading or using the location dialog is not a page view or a navigation gesture',async()=>{
 const b=browser();b.notice(true);b.advance(6000);b.event('pointerdown');b.event('keydown');
 b.notice(false);b.advance(3000);await settle();assert.equal(b.calls.length,0);
 const c=browser();c.notice(true);c.advance(8000);c.notice(false);
 c.event('wheel');c.advance(2999);await settle();assert.equal(c.calls.length,0);
 c.advance(1);await settle();assert.equal(c.calls.length,1);assert.equal(c.calls[0].visibleMs,3000);
});
test('browser waits for visible time AND a trusted interaction, then sends only once',async()=>{
 const b=browser();b.advance(5000);await settle();assert.equal(b.calls.length,0);
 b.event('pointerdown',false);await settle();assert.equal(b.calls.length,0);
 b.event('keydown');await settle();assert.equal(b.calls.length,1);
 b.event('wheel');b.advance(5000);await settle();assert.equal(b.calls.length,1);
 assert.equal(b.calls[0].visibleMs,5000);
});
test('hidden time, webdriver, DNT, admin browsers and non-production hosts cannot count',async()=>{
 for(const config of [{host:'preview.vercel.app'},{path:'/portal/admin.html'},{webdriver:true},{excluded:true},{dnt:true}]){const b=browser(config);b.event('pointerdown');b.advance(10000);await settle();assert.equal(b.calls.length,0);}
 const b=browser();b.hidden(true);b.event('wheel');b.advance(20000);b.hidden(false);b.event('touchstart');b.advance(2999);await settle();assert.equal(b.calls.length,0);b.advance(1);await settle();assert.equal(b.calls.length,1);
});
test('new browser exclusions are checked again before sending',async()=>{
 const b=browser();b.event('pointerdown');excludeThisBrowser(b.storage);b.advance(4000);await settle();assert.equal(b.calls.length,0);
});
test('legacy tracking remains retired on unsupported pages',()=>{
 const removed=[];vm.runInNewContext(fs.readFileSync(new URL('../js/analytics.js',import.meta.url),'utf8'),{document:{currentScript:null},localStorage:{removeItem:k=>removed.push(k)},sessionStorage:{removeItem:k=>removed.push(k)}});
 assert.deepEqual(removed,['bebepunt.analytics.choice.v1','bebepunt.analytics.session.v1']);
});
test('ceremony compositions preserve both materials on both Alma sets',()=>{
 const c={window:{}};vm.runInNewContext(fs.readFileSync(new URL('../portal/catalogo-ejemplo.js',import.meta.url),'utf8'),c);
 const ps=c.window.BEBEPUNT_GET_DEMO_CATALOG().products;
 for(const ref of ['27.907','27.908'])assert.equal(ps.find(p=>p.reference===ref).composition,'100 % poliéster · 100 % algodón');
 assert.equal(ps.find(p=>p.name==='Conjunto Avellana').composition,'100 % poliéster');
 assert.equal(ps.find(p=>p.name==='Conjunto Magnolia').composition,'90 % poliéster · 10 % algodón');
});

test('verified views share an anonymous tab visit, renewing the 30-minute deadline only on success',()=>{
 const win={sessionStorage:browser().storage,location:{href:'https://bebepunt.com/'}};
 assert.equal(startsVisit(win,timestamp),true);
 assert.equal(startsVisit(win,timestamp+5000),true);
 rememberView(win,timestamp);
 assert.equal(startsVisit(win,timestamp+29*60000),false);
 rememberView(win,timestamp+29*60000);
 assert.equal(startsVisit(win,timestamp+31*60000),false);
 assert.equal(startsVisit(win,timestamp+59*60000),true);
 assert.equal(startsVisit({get sessionStorage(){throw Error('disabled')}},timestamp),false);
});
test('test mode persists across pages in the same tab, not for other tabs',()=>{
 const win={sessionStorage:browser().storage,location:{href:'https://bebepunt.com/?audience_test=1'}};
 assert.equal(testMode(win),true);
 win.location.href='https://bebepunt.com/colecciones/';
 assert.equal(testMode(win),true);
 assert.equal(testMode({...win,sessionStorage:browser().storage}),false);
});
