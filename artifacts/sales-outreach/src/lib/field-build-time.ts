// Display-only. Keep the immutable build ID and diagnostic timestamps in UTC.
const centralBuildTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago',
  year: 'numeric', month: 'short', day: 'numeric',
  hour: 'numeric', minute: '2-digit', second: '2-digit',
  timeZoneName: 'short',
});
export function formatFieldBuildTimestamp(utcTimestamp: string): string {
  return centralBuildTime.format(new Date(utcTimestamp));
}
