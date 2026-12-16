export const TIMELINE_DAYS = 30;
export const DAY_MS = 86_400_000;

const UTC_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function parseTimestampMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.length > 0) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function clampDayOffset(dayOffset) {
  if (typeof dayOffset !== 'number' || !Number.isFinite(dayOffset)) return 0;
  const clamped = Math.max(-TIMELINE_DAYS, Math.min(0, Math.round(dayOffset)));
  return clamped === 0 ? 0 : clamped;
}

export function computeTimelineBounds(sessions, nowMs = Date.now()) {
  const maxMs = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const minMs = maxMs - TIMELINE_DAYS * DAY_MS;

  let earliestSessionMs = null;
  let latestSessionMs = null;

  if (Array.isArray(sessions)) {
    for (const session of sessions) {
      if (!session || typeof session !== 'object') continue;
      const start = parseTimestampMs(session.started_at);
      const end = parseTimestampMs(session.ended_at);
      for (const ts of [start, end]) {
        if (ts === null) continue;
        if (earliestSessionMs === null || ts < earliestSessionMs) earliestSessionMs = ts;
        if (latestSessionMs === null || ts > latestSessionMs) latestSessionMs = ts;
      }
    }
  }

  return { minMs, maxMs, days: TIMELINE_DAYS, earliestSessionMs, latestSessionMs };
}

export function dayOffsetToMs(maxMs, dayOffset) {
  const base = typeof maxMs === 'number' && Number.isFinite(maxMs) ? maxMs : Date.now();
  const clamped = clampDayOffset(dayOffset);
  return base + clamped * DAY_MS;
}

export function formatDayLabel(dayOffset, targetMs) {
  const clamped = clampDayOffset(dayOffset);
  if (clamped === 0) return 'Live';
  const safeMs = typeof targetMs === 'number' && Number.isFinite(targetMs) ? targetMs : 0;
  const date = new Date(safeMs);
  const month = UTC_MONTHS[date.getUTCMonth()] ?? 'Jan';
  const day = date.getUTCDate();
  return `${month} ${day} (${clamped}d)`;
}
