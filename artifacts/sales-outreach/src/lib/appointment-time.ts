// Interpret a datetime-local value in the operating timezone, not the phone's
// timezone. Reject nonexistent DST wall times rather than shifting a booking.
export function wallClockToIso(value: string, timeZone: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error("Choose a valid appointment date and time");
  const [y,m,d,h,minute] = value.split(/[-T:]/).map(Number);
  const wall = Date.UTC(y,m-1,d,h,minute);
  const formatter = new Intl.DateTimeFormat("en-US", {timeZone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  const parts = (instant: number) => Object.fromEntries(formatter.formatToParts(new Date(instant)).map(p=>[p.type,p.value]));
  let instant=wall;
  for(let i=0;i<3;i++) {const p=parts(instant);instant+=wall-Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute));}
  const p=parts(instant);
  if (`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`!==value) throw new Error("This appointment time does not exist in the operating timezone. Choose another time.");
  return new Date(instant).toISOString();
}
