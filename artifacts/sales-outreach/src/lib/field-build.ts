import type { LocateDiagnostic } from './field-navigation';
import { formatFieldBuildTimestamp } from './field-build-time';
declare const __FIELD_BUILD__: {version:string;timestamp:string;id:string};
export const FIELD_BUILD = __FIELD_BUILD__;
export const FIELD_BUILD_DISPLAY_TIMESTAMP = formatFieldBuildTimestamp(FIELD_BUILD.timestamp);
export function logFieldLocate(campaignId:number,event:LocateDiagnostic){
  const payload={...event,buildId:FIELD_BUILD.id,buildVersion:FIELD_BUILD.version,buildTimestamp:FIELD_BUILD.timestamp,campaignId};
  console.info('Georgia Field locate',payload);
  // Remote diagnostics deliberately exclude coordinates, addresses, and homeowner data.
  void fetch('/api/field-capture/locate-diagnostics',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),keepalive:true}).then(response=>{
    if(!response.ok)console.warn('Field locate diagnostic not accepted',response.status);
  }).catch(()=>console.warn('Field locate diagnostic unavailable while offline'));
}
