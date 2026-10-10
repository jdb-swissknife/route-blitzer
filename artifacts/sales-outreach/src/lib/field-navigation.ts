import type { LocationFix } from './geolocation';

export type FieldCamera = { lat: number; lng: number; zoom: number; key: number };
export type FieldNavigation = {
  camera: FieldCamera | null;
  location: { lat: number; lng: number; accuracy: number } | null;
  following: boolean;
  notice: string;
};
export type LocateDiagnostic = { attemptId: string; reason: 'open' | 'recenter'; phase: 'attempt' | 'fix' | 'error' | 'timeout'; accuracy: number | null; timestamp: string; code?: number };
export function accuracyZoom(accuracy: number): number {
  return Math.max(16, Math.min(20, 16 + Math.log2(160 / Math.max(accuracy, 1))));
}
export function validGeorgiaPoint(lat: unknown, lng: unknown): boolean {
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && lat >= 30.3 && lat <= 35.1 && lng >= -85.7 && lng <= -80.7;
}
export function validMapPoint(lat: unknown, lng: unknown): boolean {
  return typeof lat==='number' && typeof lng==='number' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat)<=85 && Math.abs(lng)<=180 && !(lat===0 && lng===0);
}
export function movementMeters(a: LocationFix, b: LocationFix): number {
  const rad = Math.PI / 180;
  return 6371000 * 2 * Math.asin(Math.min(1, Math.sqrt(Math.sin((b.latitude-a.latitude)*rad/2)**2 + Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin((b.longitude-a.longitude)*rad/2)**2)));
}
// A saved orientation is never a selected door. Scoped to the authenticated rep/campaign.
export function readFieldPosition(key: string): { lat: number; lng: number } | null {
  try { const p = JSON.parse(localStorage.getItem('pulsia-field-position:'+key) ?? 'null'); return p && validGeorgiaPoint(p.lat,p.lng) ? {lat:p.lat,lng:p.lng} : null; } catch { return null; }
}
export function saveFieldPosition(key: string, fix: LocationFix) {
  try { localStorage.setItem('pulsia-field-position:'+key, JSON.stringify({lat:fix.latitude,lng:fix.longitude,at:fix.timestamp})); } catch { /* storage is optional */ }
}

// Input comes from the authenticated, campaign-scoped homes API. Orientation only.
export function mappedHomeOrientation(homes: {latitude:number|null;longitude:number|null;lastVisitedAt:string|null}[]): {lat:number;lng:number}|null {
  const valid=homes.filter(h=>validGeorgiaPoint(h.latitude,h.longitude));
  const time=(h:typeof homes[number])=>{const t=Date.parse(h.lastVisitedAt ?? '');return Number.isFinite(t)?t:0;};
  const home=[...valid].sort((a,b)=>time(b)-time(a))[0];
  return home?{lat:home.latitude!,lng:home.longitude!}:null;
}

/** One watch per map session; GPS can only publish camera/dot state, never a door. */
export class FieldNavigator {
  state: FieldNavigation;
  private watch: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private zoomTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private first = true;
  private sequence = 0;
  private generation = 0;
  private latest: LocationFix | null = null;
  private pausedAt = 0;
  private pausedFix: LocationFix | null = null;
  private interacting = false;
  private selectionHeld = false;
  private bestZoom = 16;
  private attemptPending = false;
  private fallbackLabel = 'your saved position or campaign zone';
  constructor(private fallback: {lat:number;lng:number} | null, private publish: (state:FieldNavigation)=>void,
    private diagnostic: (event:LocateDiagnostic)=>void, private save: (fix:LocationFix)=>void = ()=>{},
    private geo: Geolocation | undefined = typeof navigator === 'undefined' ? undefined : navigator.geolocation,
    private now: ()=>number = Date.now, private deadlineMs = 15000) {
    this.state = {camera:fallback ? {...fallback,zoom:16,key:0}:null,location:null,following:true,notice:'Finding your location… GPS only orients; tap a roof to select a door.'};
  }
  private emit() { this.publish({...this.state}); }
  private camera(fix:LocationFix, zoom:number) { this.state.camera={lat:fix.latitude,lng:fix.longitude,zoom,key:++this.sequence}; }
  start(reason:'open'|'recenter'='open') {
    this.stopWatch(); this.stopped=false;
    this.attemptPending=true;
    const generation=++this.generation;
    const attemptId = `${this.now()}-${generation}`;
    const log=(phase:LocateDiagnostic['phase'],accuracy:number|null,code?:number)=>this.diagnostic({attemptId,reason,phase,accuracy,timestamp:new Date(this.now()).toISOString(),...(code===undefined?{}:{code})});
    log('attempt',this.latest?.accuracy ?? null);
    this.state.notice='Finding your location… GPS only orients; tap a roof to select a door.'; this.emit();
    const fail=(phase:'error'|'timeout',code?:number)=>{
      if(this.stopped || generation!==this.generation)return;
      this.attemptPending=false;
      log(phase,this.latest?.accuracy ?? null,code);
      this.state.notice = this.latest ? 'GPS updates unavailable. Your selected roof is unchanged.' : this.fallback ? `GPS unavailable — showing ${this.fallbackLabel}. This is map orientation, not your current GPS position or a selected door. Tap a roof.` : 'GPS unavailable and no saved position or mapped campaign zone. Open My zones to choose a working area, then recenter.';
      this.emit();
      if(code===1){this.generation++;this.stopWatch();}
    };
    if(!this.geo){fail('error',2);return;}
    this.timer=setTimeout(()=>fail('timeout',3),this.deadlineMs);
    try {
      const id=this.geo.watchPosition(position=>{
        if(this.stopped || generation!==this.generation)return;
        const {latitude,longitude,accuracy}=position.coords;
        const age=this.now()-position.timestamp;
        if(!validMapPoint(latitude,longitude)||!Number.isFinite(accuracy)||accuracy<0||age < -1000||age>10000)return;
        if(this.timer){clearTimeout(this.timer);this.timer=null;}
        const fix={latitude,longitude,accuracy,timestamp:position.timestamp};
        this.attemptPending=false;
        log('fix',accuracy); this.latest=fix;if(validGeorgiaPoint(latitude,longitude))this.save(fix);
        this.state.location={lat:latitude,lng:longitude,accuracy};
        if(!this.state.following && !this.pausedFix){this.pausedFix=fix;this.pausedAt=this.now();}
        // Resume only after real walking, not GPS drift, and never during a gesture or door review.
        if(!this.state.following && !this.interacting && !this.selectionHeld && this.pausedFix && this.now()-this.pausedAt>=15000 &&
          movementMeters(this.pausedFix,fix)>Math.max(120,2*(this.pausedFix.accuracy+accuracy))) this.state.following=true;
        if(this.state.following && !this.interacting && !this.selectionHeld){
          const zoom=this.first ? 16 : Math.max(this.bestZoom,accuracyZoom(accuracy));
          this.bestZoom=zoom; this.camera(fix,zoom);
          if(this.first && accuracy<=80){
            // A browser may emit only one excellent stationary fix. Show neighborhood context first,
            // then its accuracy-appropriate detail; a pan/tap always wins over this staged zoom.
            this.zoomTimer=setTimeout(()=>{
              const latest=this.latest;
              if(!this.stopped && latest && this.state.following && !this.interacting && !this.selectionHeld && this.now()-latest.timestamp<=15000){
                this.bestZoom=Math.max(this.bestZoom,accuracyZoom(latest.accuracy));this.camera(latest,this.bestZoom);this.emit();
              }
              this.zoomTimer=null;
            },700);
          }
        }
        this.first=false;
        this.state.notice=validGeorgiaPoint(latitude,longitude) ? `GPS ±${Math.round(accuracy)} m · ${this.state.following?'Following':'Follow paused — recenter to resume'}. Tap a roof to log; GPS never selects a door.` : `GPS ±${Math.round(accuracy)} m · You are outside Georgia. Choose Show Georgia campaign area to test the map. Logging still requires a tapped Georgia roof.`;
        this.emit();
      },error=>fail('error',error.code),{enableHighAccuracy:true,maximumAge:0,timeout:this.deadlineMs});
      // Permission-denied callbacks can be synchronous in tests/embedded browsers.
      if(this.stopped || generation!==this.generation)this.geo.clearWatch(id);else this.watch=id;
    }catch{fail('error',2);}
  }
  setFallback(fallback:{lat:number;lng:number}|null,label='your saved position or campaign zone'){
    this.fallback=fallback;
    this.fallbackLabel=label;
    if(!this.latest && !this.state.camera && fallback){
      this.state.camera={...fallback,zoom:16,key:++this.sequence};
      this.state.notice=this.state.notice.startsWith('GPS unavailable') ? `GPS unavailable — showing ${label}. This is map orientation, not your current GPS position or a selected door. Tap a roof.` : `Finding your location… Showing ${label} while GPS connects. Tap a roof to select a door.`;
      this.emit();
    }
  }
  pause(interacting=false){this.interacting=interacting;this.state.following=false;this.pausedAt=this.now();this.pausedFix=this.latest;this.emit();}
  endInteraction(){this.interacting=false;}
  holdSelection(held:boolean){this.selectionHeld=held;if(held)this.pause();}
  showCampaignArea(area=this.fallback){
    if(!area)return;
    this.pause();this.state.camera={...area,zoom:16,key:++this.sequence};
    this.state.notice='Showing Georgia campaign area. Follow paused. Tap a Georgia roof to select a door.';this.emit();
  }
  showAddress(area:{lat:number;lng:number}){
    if(!validGeorgiaPoint(area.lat,area.lng))return;
    this.pause();this.state.camera={...area,zoom:18,key:++this.sequence};
    this.state.notice='Showing the searched address area, not your GPS position. Tap the actual roof to select a door; no visit has been logged.';this.emit();
  }
  recenter(){
    this.interacting=false;this.selectionHeld=false;this.state.following=true;
    if(this.latest){this.bestZoom=Math.max(this.bestZoom,accuracyZoom(this.latest.accuracy));this.camera(this.latest,this.bestZoom);this.state.notice=`GPS ±${Math.round(this.latest.accuracy)} m · Following. Tap a roof to select a door.`;this.emit();}
    if(this.watch===null || (!this.attemptPending && (!this.latest || this.now()-this.latest.timestamp>15000)))this.start('recenter');
    else this.diagnostic({attemptId:`${this.now()}-recenter`,reason:'recenter',phase:'attempt',accuracy:this.latest?.accuracy ?? null,timestamp:new Date(this.now()).toISOString()});
  }
  private stopWatch(){if(this.timer)clearTimeout(this.timer);this.timer=null;if(this.zoomTimer)clearTimeout(this.zoomTimer);this.zoomTimer=null;if(this.watch!==null)this.geo?.clearWatch(this.watch);this.watch=null;}
  stop(){this.stopped=true;this.generation++;this.stopWatch();}
}

/** Synchronous lock prevents even two clicks in the same React render from racing. */
export class RoofLookupLock {
  private pending=false;
  async run<T>(lookup:()=>Promise<T>):Promise<T|undefined>{
    if(this.pending)return undefined;
    this.pending=true;
    try{return await lookup();}finally{this.pending=false;}
  }
}
