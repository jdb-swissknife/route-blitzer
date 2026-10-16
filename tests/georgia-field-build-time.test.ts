import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatFieldBuildTimestamp } from '../artifacts/sales-outreach/src/lib/field-build-time';
const cases=[
  ['2026-10-09T13:08:26.311Z','Oct 9, 2026, 8:08:26 AM CDT'],
  ['2026-01-09T13:08:26.311Z','Jan 9, 2026, 7:08:26 AM CST'],
  ['2026-11-01T06:30:00.000Z','Nov 1, 2026, 1:30:00 AM CDT'],
  ['2026-11-01T07:30:00.000Z','Nov 1, 2026, 1:30:00 AM CST'],
];
for(const [utc,expected] of cases)test(`Central build stamp: ${utc}`,()=>{
  assert.equal(formatFieldBuildTimestamp(utc).replace(/\s+/g,' '),expected);
  assert.equal(new Date(utc).toISOString(),utc); // Display must not mutate the source instant.
});
test('Central display does not follow the device/server timezone',()=>{
  const previous=process.env.TZ;
  try{for(const zone of ['UTC','America/New_York','Asia/Tokyo']){process.env.TZ=zone;assert.equal(formatFieldBuildTimestamp(cases[0][0]).replace(/\s+/g,' '),cases[0][1]);}}
  finally{if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous;}
});
