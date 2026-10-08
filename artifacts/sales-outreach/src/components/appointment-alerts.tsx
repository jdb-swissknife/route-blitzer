import type { Appointment } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
export function AppointmentAlerts({appointments,onOpen,isError}: {appointments:Appointment[];onOpen:(a:Appointment)=>void;isError:boolean}) {
  const unresolved = appointments.filter(a => a.attention && ['late','overdue','invalid_time'].includes(a.attention.state));
  const reminders = appointments.filter(a => a.attention?.state === 'due_soon');
  if (!unresolved.length && !reminders.length && !isError) return null;
  return <section aria-label="Appointment alerts" className="space-y-2">
    {isError && <p role="alert" className="text-sm text-rose-800">Could not refresh appointment alerts. Reconnect before relying on this list; previously loaded alerts may be out of date.</p>}
    {[{title:'Needs attention',rows:unresolved,urgent:true},{title:'Starting soon',rows:reminders,urgent:false}].filter(g=>g.rows.length).map(group =>
      <Card key={group.title} className={group.urgent ? 'border-rose-300 bg-rose-50' : 'border-amber-300 bg-amber-50'}>
        <CardContent className="space-y-2 p-3">
          <h2 className="text-sm font-bold">{group.title} ({group.rows.length})</h2>
          {group.urgent && <p className="text-xs">These appointments still need an outcome update, reschedule or cancellation. A passed time does not prove a no-show.</p>}
          {group.rows.map(a=><button key={a.id} type="button" onClick={()=>onOpen(a)} aria-label={`Review appointment ${a.id}`} className="block min-h-11 w-full rounded border bg-white p-2 text-left">
            <p className={group.urgent ? 'text-xs font-bold text-rose-800' : 'text-xs font-bold text-amber-900'}>{a.attention!.label}</p>
            <p className="text-xs">{new Date(a.scheduledAt).toLocaleString([], {weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})} · {a.closerName ?? 'Unassigned'}</p>
            <p className="text-xs text-slate-600">{a.locationAddress ?? 'Address unavailable'}</p>
          </button>)}
        </CardContent>
      </Card>)}
  </section>;
}
