function part(
  iso: string,
  zone: string,
  type: Intl.DateTimeFormatPartTypes,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: zone, ...options })
    .formatToParts(new Date(iso))
    .find((p) => p.type === type)!.value;
}
export function calendarDateKey(iso: string, zone: string): string {
  const options = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  } as const;
  return `${part(iso, zone, "year", options)}-${part(iso, zone, "month", options)}-${part(iso, zone, "day", options)}`;
}
export function calendarHour(iso: string, zone: string): number {
  return Number(part(iso, zone, "hour", { hour: "2-digit", hourCycle: "h23" }));
}
export function calendarTimeLabel(iso: string, zone: string): string {
  return new Date(iso).toLocaleTimeString("en-US", {
    timeZone: zone,
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}
