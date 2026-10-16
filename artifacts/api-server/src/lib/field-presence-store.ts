import { randomUUID } from 'node:crypto';
import { PRESENCE_TTL_MS, PRESENCE_MAX_MS, type FieldPresence } from '../../../../lib/field-presence';
type Lease = FieldPresence & { teamId: number; startedAt: number };
export class PresenceConflict extends Error {}
// Transient, single-process activity leases. A restart deliberately clears presence;
// no visit/home rows or schema changes. Deploy only on the existing single API worker.
export class FieldPresenceStore {
  private leases = new Map<string, Lease>();
  constructor(private now: () => number = Date.now) {}
  private sweep() { const now = this.now(); for (const [id,p] of this.leases) if(p.expiresAt <= now || p.startedAt + PRESENCE_MAX_MS <= now)this.leases.delete(id); }
  private public(p: Lease): FieldPresence { const {teamId: _team,startedAt: _started,...out} = p;return {...out}; }
  list(teamId: number,campaignId: number) { this.sweep();return [...this.leases.values()].filter(p=>p.teamId===teamId&&p.campaignId===campaignId).map(p=>this.public(p)); }
  claim(input: Omit<FieldPresence,'id'|'expiresAt'> & {teamId: number},operationId?:string) {
    this.sweep();
    const conflict=[...this.leases.values()].find(p=>p.teamId===input.teamId&&p.campaignId===input.campaignId&&p.parcelKey===input.parcelKey&&p.userId!==input.userId);
    if(conflict)throw new PresenceConflict(`${conflict.repName} is already working this home.`);
    const prior=[...this.leases.values()].find(p=>p.teamId===input.teamId&&p.userId===input.userId);
    const requested=operationId?this.leases.get(operationId):undefined;
    if(requested&&(requested.userId!==input.userId||requested.teamId!==input.teamId||requested.campaignId!==input.campaignId||requested.parcelKey!==input.parcelKey))throw new PresenceConflict('Activity identity belongs to a different selection.');
    if(this.leases.size>=1000&&!prior)throw new Error('Activity service is busy; try again.');
    if(prior)this.leases.delete(prior.id);
    const same=prior?.campaignId===input.campaignId&&prior?.parcelKey===input.parcelKey;
    const now=this.now(),startedAt=same?prior!.startedAt:now;
    const p:Lease={...input,lat:same?prior!.lat:input.lat,lng:same?prior!.lng:input.lng,id:same?prior!.id:operationId??randomUUID(),startedAt,expiresAt:Math.min(now+PRESENCE_TTL_MS,startedAt+PRESENCE_MAX_MS)};
    this.leases.set(p.id,p);return this.public(p);
  }
  renew(teamId: number,campaignId: number,userId: number,id: string) {
    this.sweep();const p=this.leases.get(id);if(!p||p.teamId!==teamId||p.campaignId!==campaignId||p.userId!==userId)return null;
    p.expiresAt=Math.min(this.now()+PRESENCE_TTL_MS,p.startedAt+PRESENCE_MAX_MS);return this.public(p);
  }
  leave(teamId: number,campaignId: number,userId: number,id: string) {
    this.sweep();const p=this.leases.get(id);if(p&&p.teamId===teamId&&p.campaignId===campaignId&&p.userId===userId)this.leases.delete(id);
  }
  saved(teamId: number,campaignId: number,userId: number,parcelKey: string) {
    for(const [id,p] of this.leases)if(p.teamId===teamId&&p.campaignId===campaignId&&p.userId===userId&&p.parcelKey===parcelKey)this.leases.delete(id);
  }
}
export const fieldPresenceStore = new FieldPresenceStore();
