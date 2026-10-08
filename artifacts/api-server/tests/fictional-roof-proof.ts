// Explicitly synthetic signed tap proof for disposable persistence/role fixtures.
// Never used by application code or against a live pilot database.
import { signParcel } from '../src/lib/parcel-confirmation';
import type { ParcelPrefill } from '../../../lib/parcel-prefill';
export async function withFictionalRoofProof(base:string,cookie:string,value:unknown):Promise<unknown>{
  if(!process.env.DATABASE_URL?.includes('/pulsia_ga_disposable?'))throw new Error('Disposable roof fixtures only');
  const body=value as Record<string,any> | undefined;
  if(!body?.streetAddress || body.appointmentId || body.parcelSelection!==undefined)return value;
  const response=await fetch(base+'/api/auth/me',{headers:{cookie}});
  if(!response.ok)return value;
  const session=await response.json() as {userId:number;teamId:number};
  const parcel:ParcelPrefill={countyId:'fulton_ga',source:'fulton_arcgis',parcelId:' FICTIONAL '+body.streetAddress,
    situsAddress:body.streetAddress,addressNumber:String(body.streetAddress).split(' ')[0],completeAddress:body.streetAddress,
    ownerRaw:'',ownerDisplay:'',ownerGreeting:'',ownerAmbiguous:false,isEntity:false,badges:[],restrictions:{noAdvertisingMail:true},
    confidence:'inside',distanceM:0,lookupMode:'tap',fetchedAt:new Date().toISOString()};
  const confirmationToken=signParcel(parcel,{userId:session.userId,teamId:session.teamId,campaignId:body.campaignId,point:{lat:body.latitude,lon:body.longitude}});
  return {...body,parcelSelection:{confirmationToken,confirmed:true,ownerDisplay:'',ownerGreeting:''}};
}
