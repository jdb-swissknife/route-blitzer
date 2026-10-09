export function visitDraftKey(userId:number,campaignId:number|undefined,neighborhoodId:number,homeId:number|undefined,fieldCapture:boolean,lat?:number,lng?:number) {
  return `route-blitzer:visit-draft:${userId}:${campaignId ?? 'active'}:${neighborhoodId}:${homeId ?? (fieldCapture ? `pin-${lat}:${lng}` : 'new')}`;
}
export interface ProvisionalDraft {
  lat:number;lng:number;address:string;parcelKey:string;dirty:boolean;left:boolean;leaseId?:string;visitSaved?:boolean;updatedAt:number;
}
export const provisionalDraftKey=(userId:number,campaignId:number)=>`pulsia-field-draft:${userId}:${campaignId}`;
export function readProvisionalDraft(key:string):ProvisionalDraft|null {
  try{const p=JSON.parse(localStorage.getItem(key)||'null');
    if(!p||!Number.isFinite(p.lat)||p.lat<30.3||p.lat>35.1||!Number.isFinite(p.lng)||p.lng<-85.7||p.lng>-80.7||typeof p.address!=='string'||typeof p.parcelKey!=='string'||!Number.isFinite(p.updatedAt)||p.updatedAt>Date.now()+60000||Date.now()-p.updatedAt>7*86400000)return null;
    return p;
  }catch{return null;}
}
