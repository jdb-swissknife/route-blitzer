// Camera context is not a GPS fix or a confirmed door. Origin/tab-local, short-lived.
const PREFIX='pulsia-field-camera-v1:';
export type MapView={center:[number,number];zoom:number};
export function readMapView(key:string):MapView|null {
 try{const v=JSON.parse(sessionStorage.getItem(PREFIX+key)||'null');if(v&&Date.now()-v.at>=0&&Date.now()-v.at<=120_000&&Array.isArray(v.center)&&v.center.length===2&&v.center.every(Number.isFinite)&&Math.abs(v.center[0])<=180&&Math.abs(v.center[1])<=90&&Number.isFinite(v.zoom)&&v.zoom>=0&&v.zoom<=24)return {center:v.center,zoom:v.zoom};sessionStorage.removeItem(PREFIX+key);}catch{}return null;
}
export function saveMapView(key:string,view:MapView){try{sessionStorage.setItem(PREFIX+key,JSON.stringify({...view,at:Date.now()}));}catch{}}
export function clearMapViews(){try{for(let i=sessionStorage.length-1;i>=0;i--){const k=sessionStorage.key(i);if(k?.startsWith(PREFIX))sessionStorage.removeItem(k);}}catch{}}
