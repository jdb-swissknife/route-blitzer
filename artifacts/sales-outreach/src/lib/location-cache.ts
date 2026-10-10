import { watchLocationBestFix, type LocationFix } from './geolocation';
export const LOCATION_CACHE_MS = 120_000;
const KEY = 'pulsia-field-location-v1';
let memory: LocationFix | null = null;
let pending: Promise<{fix:LocationFix;reused:boolean}> | null = null;
let generation=0;
function publish(fix:LocationFix){if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('pulsia-location-fix',{detail:{...fix}}));}
function valid(fix:LocationFix,now=Date.now()) {
 return Number.isFinite(fix?.latitude)&&Number.isFinite(fix?.longitude)&&Math.abs(fix.latitude)<=90&&Math.abs(fix.longitude)<=180&&
  !(fix.latitude===0&&fix.longitude===0)&&Number.isFinite(fix.accuracy)&&fix.accuracy>=0&&Number.isFinite(fix.timestamp)&&now-fix.timestamp>=-1000&&now-fix.timestamp<=LOCATION_CACHE_MS;
}
export function clearLocationCache() {
 generation++;memory=null;pending=null;
 try{sessionStorage.removeItem(KEY);}catch{/* Private/blocked storage: memory-only is fine. */}
}
// Passive read: no permission query and no geolocation call. A cache is never a confirmed door.
export function cachedLocation(): LocationFix | null {
 try{if(!memory){memory=JSON.parse(sessionStorage.getItem(KEY)||'null');}}catch{memory=null;}
 if(!memory||!valid(memory)){memory=null;try{sessionStorage.removeItem(KEY);}catch{}return null;}
 return {...memory};
}
export async function requestLocationFromGesture(): Promise<{fix:LocationFix;reused:boolean}> {
 if(typeof window!=='undefined'&&window.top!==window.self) throw new Error('Open Georgia Field directly in its own tab before using Locate Me.');
 // Respect a known denial, even if an earlier fix is cached. Querying permission never prompts.
 const permission=await navigator.permissions?.query({name:'geolocation'}).catch(()=>null);
 if(permission?.state==='denied'){clearLocationCache();throw {code:1};}
 const cached=cachedLocation();if(cached){publish(cached);return {fix:cached,reused:true};}
 if(pending)return pending;
 const version=generation;
 const request=watchLocationBestFix({maximumAgeMs:0,targetAccuracyMeters:20,convergenceMs:3000}).then(fix=>{
  if(version===generation&&valid(fix)){memory={...fix};try{sessionStorage.setItem(KEY,JSON.stringify(memory));}catch{}}
  if(version===generation)publish(fix);
  return {fix,reused:false};
 },error=>{if(version===generation)clearLocationCache();throw error;});
 pending=request;
 try{return await request;}finally{if(pending===request)pending=null;}
}
export function locationFixLabel(fix:LocationFix,reused:boolean) {
 const age=Math.max(0,Math.round((Date.now()-fix.timestamp)/1000));
 return `${reused?'Recent GPS':'GPS'} ±${Math.round(fix.accuracy)} m${reused?` (${age}s old)` : ''}${fix.accuracy>20?' — approximate; tap the actual roof':''}`;
}
// MapLibre circle-radius is pixels: scale reported meters by latitude and map zoom.
export function accuracyRadiusExpression(latitude:number,meters:number): any {
 const atZero=meters*512/(2*Math.PI*6378137*Math.cos(latitude*Math.PI/180));
 return ['interpolate',['exponential',2],['zoom'],0,atZero,22,atZero*2**22];
}
