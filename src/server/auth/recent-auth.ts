// Only use claims returned by getClaims. A token refresh is not a new login.
export function verifiedAuthenticationTime(claims?:Record<string,unknown>){
 const seconds=(v:unknown)=>typeof v==="number"||typeof v==="string" ? (/^\d{1,12}$/.test(String(v))?Number(v):NaN) : NaN;
 if(claims?.auth_time!=null)return seconds(claims.auth_time);
 if(!Array.isArray(claims?.amr))return NaN;
 return Math.max(...claims.amr.filter(a=>a?.method==="oauth").map(a=>seconds(a.timestamp)).filter(Number.isFinite));
}
