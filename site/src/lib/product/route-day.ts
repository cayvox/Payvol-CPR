/** `2026-08-31` or an RFC 3339 time as the site prints a day: `31 Aug 2026`. */
export function dayShown(date: string): string {
  const at = new Date(date.length === 10 ? `${date}T00:00:00Z` : date);
  if (Number.isNaN(at.getTime())) throw new Error(`dayShown: "${date}" is not a date.`);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(at);
  return `${part({ day: 'numeric' })} ${part({ month: 'short' })} ${part({ year: 'numeric' })}`;
}
