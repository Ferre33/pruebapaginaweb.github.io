export const EXCLUSION_KEY='bebepunt.audience.exclude.v1';
export const AUTH_KEY='sb-kjgeoigubsiwgtftwrrh-auth-token';
export function excludeThisBrowser(storage=localStorage) {
  try {storage.setItem(EXCLUSION_KEY,'1');return true;}catch{return false;}
}
export function browserExcluded(storage=localStorage) {
  try {return storage.getItem(EXCLUSION_KEY)==='1';}catch{return false;}
}
export function existingAccessToken(storage=localStorage,now=Date.now()) {
  try {
    const session=JSON.parse(storage.getItem(AUTH_KEY)||'null');
    if(session?.expires_at*1000>now && typeof session.access_token==='string')return session.access_token;
  }catch{}
  return null;
}
