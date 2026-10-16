import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appointmentAttention,appointmentAttentionCounts,type AppointmentTiming } from '../../../lib/appointment-attention';
const start=Date.parse('2026-10-07T18:54:00Z');
const appt:AppointmentTiming={scheduledAt:new Date(start),durationMinutes:90,status:'scheduled',closerUserId:2};
test('Absolute ISO timezone comparison preserves Georgia scheduled instant',()=>{
 assert.equal(appointmentAttention({...appt,scheduledAt:'2026-10-07T14:54:00-04:00'},start)?.state,'late');
 assert.equal(appointmentAttention(appt,start-2*3600000-1)?.state,'upcoming');
 assert.equal(appointmentAttention(appt,start-2*3600000)?.state,'due_soon');
 assert.equal(appointmentAttention(appt,start-1)?.state,'due_soon');
 assert.equal(appointmentAttention(appt,start)?.state,'late');
 assert.equal(appointmentAttention(appt,start+90*60000-1)?.state,'late');
 assert.equal(appointmentAttention(appt,start+90*60000)?.state,'overdue');
});
test('Overdue persists beyond24h, weeks and months without changing lifecycle',()=>{
 for(const days of [1,2,8,60,365])assert.equal(appointmentAttention(appt,start+days*86400000)?.state,'overdue');
 assert.equal(appt.status,'scheduled');assert.match(appointmentAttention(appt,start+86400000)!.label,/outcome not recorded/);
});
test('All terminal/replaced statuses have no clock-driven alerts',()=>{
 for(const status of ['completed','cancelled','no_show','rescheduled','closed_won','lost'])assert.equal(appointmentAttention({...appt,status},start+86400000),null);
});
test('Real duration controls overdue; invalid legacy duration fails to conservative90m',()=>{
 assert.equal(appointmentAttention({...appt,durationMinutes:30},start+30*60000)?.state,'overdue');
 assert.equal(appointmentAttention({...appt,durationMinutes:480},start+90*60000)?.state,'late');
 for(const durationMinutes of [0,-1,NaN,1000])assert.equal(appointmentAttention({...appt,durationMinutes},start+90*60000-1)?.state,'late');
 assert.equal(appointmentAttention({...appt,scheduledAt:'not-a-time'},start)?.state,'invalid_time');
});
test('Unassigned overdue is one needs-attention appointment, not two',()=>{
 const r=appointmentAttentionCounts([{...appt,closerUserId:null},appt,{...appt,status:'cancelled'}],start+86400000);
 assert.deepEqual({...r,asOf:''},{overdue:2,late:0,dueSoon:0,unassigned:1,needsAttention:2,invalidTime:0,asOf:''});
});
test('DST repeated wall time preserves distinct absolute appointments',()=>{
 const a={...appt,scheduledAt:'2026-11-01T01:30:00-04:00',durationMinutes:30};
 const b={...a,scheduledAt:'2026-11-01T01:30:00-05:00'};
 const now=Date.parse('2026-11-01T06:15:00Z');assert.equal(appointmentAttention(a,now)?.state,'overdue');assert.equal(appointmentAttention(b,now)?.state,'due_soon');
});
