import test from 'node:test';
import assert from 'node:assert/strict';
import {searchPlaces,nearbyPlaces,placeById,estimatedPlace,unambiguousNearest} from '../server/geography.mjs';
import {issueZoneToken,verifyZoneToken,ZONE_CONSENT_VERSION} from '../server/zone-consent.mjs';
import {coordinateCell,savedChoice,CHOICE_KEY,collectDeviceZone} from '../js/location-consent.mjs';
import {createZoneHandler} from '../api/visitor-zone.js';
import {regionName} from '../portal/region-names.mjs';

const env={VERCEL_ENV:'production',SUPABASE_SERVICE_ROLE_KEY:'unit-test-only-key',SUPABASE_URL:'https://database.example.test'};
const request=(body,headers={})=>({method:'POST',headers:{host:'bebepunt.com','sec-fetch-site':'same-origin','sec-fetch-dest':'empty','x-is-human':'test-proof','user-agent':'Mozilla/5.0',origin:'https://bebepunt.com','content-type':'application/json',...headers},body});
async function invoke(body,{headers={},environment=env,verify=async()=>({isHuman:true,isBot:false}),send=async()=>{throw Error('unexpected database access');}}={}){
 const response={headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(v){this.data=v;return this;},end(){return this;}};
 await createZoneHandler({env:environment,send,verify})(request(body,headers),response);return response;
}
test('device coordinates are reduced before transmission and poor accuracy is not accepted',()=>{
 assert.deepEqual(coordinateCell({latitude:39.0582123,longitude:-1.0563456,accuracy:17}),{latMilli:39058,lonMilli:-1056,accuracy:20});
 for(const c of [{latitude:91,longitude:1,accuracy:1},{latitude:39,longitude:1,accuracy:501},{latitude:NaN,longitude:1,accuracy:1},{latitude:39,longitude:Infinity,accuracy:1}])assert.equal(coordinateCell(c),null);
});
test('locality lookup handles a small Spanish town, accent folding and no-match cases',()=>{
 const p=searchPlaces('Ayora','ES')[0];assert.equal(p.id,2521451);assert.equal(p.country,'ES');
 assert.equal(nearbyPlaces(3906,-106,100)[0].id,p.id);
 assert.equal(nearbyPlaces(0,0,100).length,0);
 assert.equal(nearbyPlaces(3906,-106,5001).length,0);
 assert.equal(nearbyPlaces(39.06,-1.06,100).length,0);
 assert(searchPlaces('Malaga','ES').some(x=>x.city==='Málaga'));
 assert.equal(searchPlaces('a','ES').length,0);
 assert.equal(searchPlaces('Ayora','invalid').length,0);
 assert.deepEqual(Object.keys(p).sort(),['id','city','country','region','province'].sort());
 assert.equal(placeById(-1),null);
});
test('signed confirmation is scoped to returned localities, method and expiry',()=>{
 const token=issueZoneToken([{id:2521451}],'device',env.SUPABASE_SERVICE_ROLE_KEY,1000);
 assert.equal(verifyZoneToken(token,2521451,env.SUPABASE_SERVICE_ROLE_KEY,2000).method,'device');
 assert.equal(verifyZoneToken(token,123,env.SUPABASE_SERVICE_ROLE_KEY,2000),null);
 assert.equal(verifyZoneToken(token,2521451,'wrong-key',2000),null);
 assert.equal(verifyZoneToken(token,2521451,env.SUPABASE_SERVICE_ROLE_KEY,1000+16*60000),null);
 const [payload,sig]=token.split('.');const parsed=JSON.parse(Buffer.from(payload,'base64url'));parsed.method='selected';
 assert.equal(verifyZoneToken(Buffer.from(JSON.stringify(parsed)).toString('base64url')+'.'+sig,2521451,env.SUPABASE_SERVICE_ROLE_KEY,2000),null);
});
test('geolocation requires affirmative current-version consent and rejects extra personal fields',async()=>{
 for(const body of [
  {action:'nearby',latCell:3906,lonCell:-106,accuracy:100},
  {action:'nearby',consent:false,version:ZONE_CONSENT_VERSION,latCell:3906,lonCell:-106,accuracy:100},
  {action:'nearby',consent:true,version:'old',latCell:3906,lonCell:-106,accuracy:100},
  {action:'nearby',consent:true,version:ZONE_CONSENT_VERSION,latCell:3906,lonCell:-106,accuracy:100,email:'not-stored@example.test'}
 ])assert.equal((await invoke(body)).code,400);
 const result=await invoke({action:'nearby',consent:true,version:ZONE_CONSENT_VERSION,latCell:3906,lonCell:-106,accuracy:100});
 assert.equal(result.code,200);assert(result.data.places.some(p=>p.city==='Ayora'));assert(result.data.token);
});
test('records only confirmed administrative locality, consent version and a one-time receipt',async()=>{
 const found=(await invoke({action:'search',query:'Ayora',country:'ES'})).data;let sent;
 const result=await invoke({action:'record',consent:true,version:ZONE_CONSENT_VERSION,placeId:2521451,token:found.token},{send:async(url,options)=>{sent={url,options};return {ok:true};}});
 assert.equal(result.code,200);assert.equal(result.data.recorded,true);
 const payload=JSON.parse(sent.options.body);
 assert.equal(sent.url,'https://database.example.test/rest/v1/rpc/record_website_zone');
 assert.deepEqual(Object.keys(payload.p).sort(),['country','region','province','city','method','consent_version'].sort());
 assert.equal(payload.p.city,'Ayora');assert.equal(payload.p.method,'selected');assert.match(payload.receipt,/^[a-f0-9]{64}$/);
 assert(!JSON.stringify(payload).includes('latitude'));assert(!JSON.stringify(payload).includes('longitude'));
 for(const consent of [false,undefined])assert.equal((await invoke({action:'record',consent,version:ZONE_CONSENT_VERSION,placeId:2521451,token:found.token})).code,400);
});
test('respects origin, DNT/GPC, body limits and preview isolation',async()=>{
 assert.equal((await invoke({action:'search',query:'Ayora'},{headers:{origin:'https://untrusted.example'}})).code,403);
 for(const h of [{dnt:'1'},{'sec-gpc':'1'}])assert.equal((await invoke({action:'search',query:'Ayora'},{headers:h})).code,409);
 assert.equal((await invoke({action:'search',query:'x'.repeat(2500)})).code,413);
 assert.equal((await invoke({action:'search',query:'Ayora'},{headers:{'content-type':'text/plain'}})).code,415);
 const previewEnv={VERCEL_ENV:'preview'};
 const found=(await invoke({action:'search',query:'Ayora'},{environment:previewEnv})).data;
 const result=await invoke({action:'record',consent:true,version:ZONE_CONSENT_VERSION,placeId:2521451,token:found.token},{environment:previewEnv});
 assert.deepEqual(result.data,{recorded:false,preview:true});
 assert.equal((await invoke({action:'record',consent:true,version:ZONE_CONSENT_VERSION,placeId:2521451,token:found.token})).code,400);
});
test('does not turn network/database failures into a claimed successful contribution',async()=>{
 const found=(await invoke({action:'search',query:'Ayora'})).data;
 const body={action:'record',consent:true,version:ZONE_CONSENT_VERSION,placeId:2521451,token:found.token};
 assert.equal((await invoke(body,{send:async()=>({ok:false})})).code,503);
 assert.equal((await invoke(body,{send:async()=>{throw Error('offline');}})).code,503);
});
test('stored choice expires, contains no locality and older notices do not imply consent',()=>{
 const storage=value=>({getItem:key=>{assert.equal(key,CHOICE_KEY);return value;}});
 assert.equal(savedChoice(storage(JSON.stringify({choice:'declined',version:ZONE_CONSENT_VERSION,expires:2000})),1000),'declined');
 assert.equal(savedChoice(storage(JSON.stringify({choice:'shared',version:ZONE_CONSENT_VERSION,expires:500})),1000),null);
 assert.equal(savedChoice(storage(JSON.stringify({choice:'shared',version:'old',expires:2000})),1000),null);
 assert.equal(savedChoice(storage(JSON.stringify({choice:'accepted',version:ZONE_CONSENT_VERSION,expires:2000})),1000),'accepted');
 assert.equal(savedChoice(storage(JSON.stringify({choice:'declined',version:'2026-11-26',expires:2000})),1000),'declined');
 assert.equal(savedChoice(storage(JSON.stringify({choice:'shared',version:'2026-11-26',expires:2000})),1000),null);
 assert.equal(savedChoice(storage('broken'),1000),null);
 assert.equal(savedChoice({getItem(){throw Error('blocked storage');}},1000),null);
});
test('no geolocation calls or analytics requests occur when loading the consent module',async()=>{
 // Import itself must be inert. GPS is requested only by the explicit button handler.
 const oldNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{geolocation:{getCurrentPosition(){throw Error('GPS without user action');}}}});
 try{await import('../js/location-consent.mjs?inert-test');}finally{if(oldNavigator)Object.defineProperty(globalThis,'navigator',oldNavigator);else delete globalThis.navigator;}
});
test('region codes are named without inventing unknown regions',()=>{
 assert.equal(regionName('ES','VC'),'Comunitat Valenciana');assert.equal(regionName('US','CA'),'California');assert.equal(regionName('ZZ','123'),'123');
});

const accuratePosition={coords:{latitude:39.0582123,longitude:-1.0563456,accuracy:17}};
test('new device estimates enforce the same 150 m limit in the browser and on the server',async()=>{
 const good={...accuratePosition.coords,accuracy:150};
 assert.equal(coordinateCell(good).accuracy,150);
 assert.equal(coordinateCell({...good,accuracy:150.01}),null);
 const payload={action:'estimate',consent:true,version:ZONE_CONSENT_VERSION,...coordinateCell(good)};
 const accepted=await invoke(payload);
 assert.equal(accepted.data.places[0].city,'Ayora');
 assert.deepEqual((await invoke({...payload,accuracy:151})).data,{places:[],token:null});
 const result=await collectDeviceZone({geolocation:{getCurrentPosition(ok){ok({coords:{...good,accuracy:200}});}},
   isAllowed:()=>true,send:async()=>assert.fail('Location must stay on the device')});
 assert.equal(result,'imprecise');
});
const preciseGeo={getCurrentPosition(success,error,options){assert.equal(options.enableHighAccuracy,true);assert.equal(options.maximumAge,0);success(accuratePosition);}};
const estimateResponse={places:[{id:2521451}],token:'unit-token'};
test('automatic lookup requires a precise, unambiguous nearby settlement',()=>{
 assert.equal(estimatedPlace(39058,-1056,20).city,'Ayora');
 assert.equal(estimatedPlace(40416,-3704,20).city,'Madrid');
 for(const args of [[39058,-1056,501],[39058,-1056,NaN],[39058.5,-1056,20],[90001,0,20],[0,180001,20],[0,0,20]])assert.equal(estimatedPlace(...args),null);
 const town=(id,lat,lon)=>({id,lat,lon,city:'Town '+id,country:'ES',region:'Region',province:'Province',population:100});
 const places=[town(1,0,0),town(2,0,.01)];
 assert.equal(unambiguousNearest(places,0,.0045,200),null,'uncertainty could change nearest town');
 assert.equal(unambiguousNearest(places,0,0,20).id,1);
 assert.equal(unambiguousNearest([town(1,.1,0)],0,0,20),null,'no nearby town');
});
test('automatic endpoint binds consent and signs an estimate without recording coordinates',async()=>{
 const body={action:'estimate',consent:true,version:ZONE_CONSENT_VERSION,latMilli:39058,lonMilli:-1056,accuracy:20};
 for(const change of [{consent:false},{version:'2026-11-26'},{latitude:39.058}])assert.equal((await invoke({...body,...change})).code,400);
 const result=await invoke(body);assert.equal(result.code,200);assert.equal(result.data.places.length,1);
 assert.equal(verifyZoneToken(result.data.token,2521451,env.SUPABASE_SERVICE_ROLE_KEY).method,'device_estimate');
 assert.deepEqual((await invoke({...body,accuracy:501})).data,{places:[],token:null});
 let payload;
 await invoke({action:'record',consent:true,version:ZONE_CONSENT_VERSION,placeId:2521451,token:result.data.token},{send:async(url,options)=>{payload=JSON.parse(options.body);return {ok:true};}});
 assert.equal(payload.p.method,'device_estimate');assert.equal(payload.p.consent_version,ZONE_CONSENT_VERSION);
 assert.deepEqual(Object.keys(payload.p).sort(),['country','region','province','city','method','consent_version'].sort());
});
test('one acceptance completes device estimate and recording without manual confirmation',async()=>{
 const sent=[];
 const outcome=await collectDeviceZone({geolocation:preciseGeo,isAllowed:()=>true,send:async body=>{sent.push(body);return body.action==='estimate'?estimateResponse:{recorded:true};}});
 assert.equal(outcome,'recorded');assert.deepEqual(sent.map(b=>b.action),['estimate','record']);
 assert.deepEqual(sent[0],{action:'estimate',consent:true,version:ZONE_CONSENT_VERSION,latMilli:39058,lonMilli:-1056,accuracy:20});
 assert(!Object.keys(sent[1]).some(k=>/lat|lon|accuracy/.test(k)));
});
test('denial, unavailable or poor-accuracy positions do not transmit a location',async()=>{
 const send=async()=>assert.fail('unexpected location transmission');
 const never={getCurrentPosition(){assert.fail('GPS before consent');}};
 assert.equal(await collectDeviceZone({geolocation:never,send,isAllowed:()=>false}),'cancelled');
 assert.equal(await collectDeviceZone({send,isAllowed:()=>true}),'unavailable');
 assert.equal(await collectDeviceZone({geolocation:{getCurrentPosition(ok,fail){fail({code:1});}},send,isAllowed:()=>true}),'unavailable');
 assert.equal(await collectDeviceZone({geolocation:{getCurrentPosition(ok){ok({coords:{...accuratePosition.coords,accuracy:501}});}},send,isAllowed:()=>true}),'imprecise');
});
test('withdrawal while waiting for GPS discards a late result',async()=>{
 let allowed=true,resolve;const send=async()=>assert.fail('sent after withdrawal');
 const pending=collectDeviceZone({geolocation:{getCurrentPosition(ok){resolve=ok;}},send,isAllowed:()=>allowed});
 allowed=false;resolve(accuratePosition);assert.equal(await pending,'cancelled');
});
test('withdrawal during estimation prevents recording',async()=>{
 let allowed=true;const sent=[];
 const result=await collectDeviceZone({geolocation:preciseGeo,isAllowed:()=>allowed,send:async body=>{sent.push(body.action);allowed=false;return estimateResponse;}});
 assert.equal(result,'cancelled');assert.deepEqual(sent,['estimate']);
});
test('ambiguous towns, service failures and previews never claim a real contribution',async()=>{
 const options={geolocation:preciseGeo,isAllowed:()=>true};
 assert.equal(await collectDeviceZone({...options,send:async()=>({places:[],token:null})}),'imprecise');
 assert.equal(await collectDeviceZone({...options,send:async()=>{throw Error('offline');}}),'unavailable');
 assert.equal(await collectDeviceZone({...options,send:async body=>body.action==='estimate'?estimateResponse:{recorded:false,preview:true}}),'preview');
 assert.equal(await collectDeviceZone({...options,send:async body=>body.action==='estimate'?estimateResponse:{recorded:false}}),'unavailable');
});

test('a consented locality still cannot be recorded by a bot, a test host or an unverified request',async()=>{
 const found=(await invoke({action:'search',query:'Ayora',country:'ES'})).data;
 const record={action:'record',consent:true,version:ZONE_CONSENT_VERSION,placeId:2521451,token:found.token};
 for(const options of [{headers:{'x-is-human':''}},{headers:{host:'test.vercel.app'}},{headers:{'user-agent':'Googlebot'}},{verify:async()=>({isHuman:false,isBot:true})},{verify:async()=>({isHuman:true,isBot:false,bypassed:true})}]){
   const response=await invoke(record,options);
   assert.equal(response.code,200);assert.equal(response.data.recorded,false);
 }
});
