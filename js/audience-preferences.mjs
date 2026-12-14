export const EXCLUSION_KEY='bebepunt.audience.exclude.v1';
export const AUTH_KEY='sb-kjgeoigubsiwgtftwrrh-auth-token';
const TEST_KEY='bebepunt.audience.test.v1';
const LAST_VIEW='bebepunt.audience.last-view.v1';
const visitTimeout=30*60*1000;
export function testMode(win=window) {
  const requested=new URL(win.location.href).searchParams.get('audience_test')==='1';
  try{
    if(requested)win.sessionStorage.setItem(TEST_KEY,'1');
    return requested || win.sessionStorage.getItem(TEST_KEY)==='1';
  }catch{return requested;}
}
// Only an inactivity deadline, stored in the tab. No ID or path; never sent.
export function startsVisit(win,now) {
  try{
    const until=Number(win.sessionStorage.getItem(LAST_VIEW));
    if(!until || now>=until || until>now+visitTimeout){
      win.sessionStorage.removeItem(LAST_VIEW);
      return true;
    }
    return false;
  }catch{return false;}
}
export function rememberView(win,now) {
  try{win.sessionStorage.setItem(LAST_VIEW,String(now+visitTimeout));}catch{}
}
let protection;
export function protectCounters() {
  return protection??=import('./vendor/botid.mjs').then(({initBotId})=>initBotId({
    protect:['/api/audience','/api/visitor-zone'].map(path=>({path,method:'POST',advancedOptions:{checkLevel:'basic'}}))
  }));
}
export function excludeThisBrowser(storage) {
  try {(storage??localStorage).setItem(EXCLUSION_KEY,'1');return true;}catch{return false;}
}
export function browserExcluded(storage) {
  try {return (storage??localStorage).getItem(EXCLUSION_KEY)==='1';}catch{return false;}
}
export function existingAccessToken(storage=localStorage,now=Date.now()) {
  try {
    const session=JSON.parse(storage.getItem(AUTH_KEY)||'null');
    if(session?.expires_at*1000>now && typeof session.access_token==='string')return session.access_token;
  }catch{}
  return null;
}
