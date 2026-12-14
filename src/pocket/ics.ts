/**
 * A tiny iCalendar (RFC 5545) writer for the installed phone app, which has no
 * calendar connector. The phone opens the file and offers to add every event.
 * Times are "floating" (no time zone), so they land at the same clock time
 * wherever the phone is. Pure: no DOM, no network.
 */

export interface CalEvent {
  /** Stable id, so importing the same week again updates rather than duplicates where the calendar supports it. */
  uid: string;
  /** Local start, YYYY-MM-DDTHH:MM. */
  start: string;
  minutes: number;
  summary: string;
  description?: string;
  /** Minutes before the start to alert; 0 alerts at the start. */
  alarmMinutes?: number;
  /** An RRULE value without the "RRULE:" prefix, e.g. FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR. */
  rrule?: string;
  /** Show as free time (reminders that shouldn't block the calendar). */
  free?: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DDTHH:MM plus minutes, as a floating iCalendar date-time. */
export function icsTime(local: string, plusMinutes = 0): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) throw new Error(`Bad local time: ${local}`);
  // Date.UTC does the calendar arithmetic without the device's time zone getting involved.
  const t = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]! + plusMinutes));
  return `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}00`;
}

/** Escape a TEXT value: backslash, semicolon, comma and newlines. */
export function icsText(v: string): string {
  return v.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Fold a content line at 75 octets, never splitting a UTF-8 character. */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  const parts: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = parts.length ? 74 : 75; // continuation lines start with a space
    if (bytes + n > limit) {
      parts.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

/** A whole VCALENDAR with CRLF line ends. `stamp` is the creation time (UTC). */
export function toIcs(events: CalEvent[], stamp: Date, name = "Ride coach"): string {
  const dtstamp = `${stamp.getUTCFullYear()}${pad(stamp.getUTCMonth() + 1)}${pad(stamp.getUTCDate())}T${pad(stamp.getUTCHours())}${pad(stamp.getUTCMinutes())}${pad(stamp.getUTCSeconds())}Z`;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Personal coach//Ride coach//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${icsText(name)}`];
  for (const e of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART:${icsTime(e.start)}`,
      `DTEND:${icsTime(e.start, e.minutes)}`,
      `SUMMARY:${icsText(e.summary)}`,
    );
    if (e.description) lines.push(`DESCRIPTION:${icsText(e.description)}`);
    if (e.rrule) lines.push(`RRULE:${e.rrule}`);
    if (e.free) lines.push("TRANSP:TRANSPARENT");
    if (e.alarmMinutes !== undefined) {
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsText(e.summary)}`, `TRIGGER:${e.alarmMinutes ? `-PT${e.alarmMinutes}M` : "PT0M"}`, "END:VALARM");
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
