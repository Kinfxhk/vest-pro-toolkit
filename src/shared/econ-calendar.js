// Red Folder economic calendar logic (pure). Source JSON times are HKT (UTC+08:00).

const TZ_OFFSETS = { HKT: '+08:00', UTC: '+00:00', GMT: '+00:00' };

function offsetFor(tz) {
  if (typeof tz !== 'string' || !tz) return '+08:00';
  const key = tz.trim().toUpperCase();
  if (TZ_OFFSETS[key]) return TZ_OFFSETS[key];
  const m = key.match(/^(?:UTC|GMT)?([+-])(\d{1,2})(?::?(\d{2}))?$/);
  if (m) return `${m[1]}${m[2].padStart(2, '0')}:${m[3] || '00'}`;
  return '+08:00'; // contract says HKT
}

/** "2026-12-04" + "21:30" (HKT) -> UTC epoch ms, or null if invalid. */
export function parseEventEpochMs(date, time, tz = 'HKT') {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const tm = typeof time === 'string' ? time.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/) : null;
  if (!tm) return null;
  const [y, mo, d] = date.split('-').map(Number);
  const probe = new Date(Date.UTC(y, mo - 1, d)); // reject rollovers such as 2026-02-30
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
  if (Number(tm[1]) > 23 || Number(tm[2]) > 59 || Number(tm[3] || 0) > 59) return null;
  const hh = tm[1].padStart(2, '0');
  const ss = tm[3] || '00';
  const ms = Date.parse(`${date}T${hh}:${tm[2]}:${ss}${offsetFor(tz)}`);
  return Number.isNaN(ms) ? null : ms;
}

/** Normalise raw calendar JSON into sorted events with UTC epoch times. */
export function normalizeEvents(calendar) {
  const rawEvents = Array.isArray(calendar?.events) ? calendar.events : [];
  const tz = calendar?.tz || 'HKT';
  const out = [];
  for (const ev of rawEvents) {
    if (!ev || typeof ev !== 'object') continue;
    const startMs = parseEventEpochMs(ev.date, ev.time, tz);
    if (startMs === null) continue;
    const impact = typeof ev.impact === 'string' ? ev.impact.toLowerCase() : 'low';
    const durationMin = Number.isFinite(Number(ev.duration_min)) && Number(ev.duration_min) >= 0 ? Number(ev.duration_min) : 0;
    const nameEn = typeof ev.name_en === 'string' ? ev.name_en : '';
    const nameZh = typeof ev.name_zh === 'string' ? ev.name_zh : '';
    out.push({
      id: `${ev.date}T${ev.time}|${nameEn || nameZh}`,
      startMs,
      endMs: startMs + durationMin * 60_000,
      durationMin,
      impact,
      nameEn,
      nameZh,
      sourceUrl: typeof ev.source_url === 'string' ? ev.source_url : '',
    });
  }
  out.sort((a, b) => a.startMs - b.startMs);
  return out;
}

/**
 * Danger/alert status of an event at `nowMs`.
 * phase: 'upcoming' | 'alert_before' | 'active' | 'alert_after' | 'past'
 * isCritical: true when the event starts in <= criticalMin minutes (default 5 min) or is currently active.
 */
export function getEventStatus(event, nowMs, { beforeMin = 15, afterMin = 15, criticalMin = 5 } = {}) {
  const before = Math.max(0, beforeMin) * 60_000;
  const after = Math.max(0, afterMin) * 60_000;
  const critical = Math.max(0, criticalMin) * 60_000;
  const dangerStart = event.startMs - before;
  const dangerEnd = Math.max(event.endMs, event.startMs + after);
  let phase;
  if (nowMs < dangerStart) phase = 'upcoming';
  else if (nowMs < event.startMs) phase = 'alert_before';
  else if (nowMs < event.endMs) phase = 'active';
  else if (nowMs <= dangerEnd) phase = 'alert_after';
  else phase = 'past';
  const msUntilStart = event.startMs - nowMs;
  const isCritical = phase === 'active' || (msUntilStart > 0 && msUntilStart <= critical);
  return {
    phase,
    msUntilStart,
    msSinceStart: nowMs - event.startMs,
    inDanger: phase === 'alert_before' || phase === 'active' || phase === 'alert_after',
    isCritical,
  };
}

/**
 * High-impact events starting within the next `windowHours`, or still active / inside the
 * post-release alert window.
 */
export function selectRedFolderEvents(events, nowMs, { windowHours = 24, beforeMin = 15, afterMin = 15, impact = 'high' } = {}) {
  const horizon = nowMs + windowHours * 3_600_000;
  return events.filter((ev) => {
    if (ev.impact !== impact) return false;
    if (ev.startMs > horizon) return false;
    return getEventStatus(ev, nowMs, { beforeMin, afterMin }).phase !== 'past';
  });
}

/** Most relevant event: one currently in danger/active first, otherwise the soonest upcoming. */
export function pickPrimaryEvent(events, nowMs, opts = {}) {
  if (!events.length) return null;
  const sorted = [...events].sort((a, b) => a.startMs - b.startMs);
  // A just-released event should never hide a live or imminent warning.
  const phase = (ev) => getEventStatus(ev, nowMs, opts).phase;
  return sorted.find((ev) => phase(ev) === 'active') ||
    sorted.find((ev) => phase(ev) === 'alert_before') ||
    sorted.find((ev) => phase(ev) === 'alert_after') ||
    sorted.find((ev) => ev.startMs >= nowMs) || null;
}

/** Format a non-negative millisecond span as "HH:MM:SS" (or "Nd HH:MM:SS" for >= 1 day). */
export function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(Math.abs(ms) / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (n) => String(n).padStart(2, '0');
  return d > 0 ? `${d}d ${p(h)}:${p(m)}:${p(s)}` : `${p(h)}:${p(m)}:${p(s)}`;
}

/** Display an epoch in the user's local timezone (or an explicit IANA zone for tests). */
export function formatLocalTime(ms, locale = 'en', timeZone) {
  const tag =
    locale === 'zh-HK' ? 'zh-HK' :
    locale === 'zh-TW' ? 'zh-TW' :
    locale === 'zh-CN' ? 'zh-CN' :
    locale === 'ja' ? 'ja-JP' :
    locale === 'ko' ? 'ko-KR' : 'en-GB';
  const opts = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false };
  if (timeZone) opts.timeZone = timeZone;
  return new Intl.DateTimeFormat(tag, opts).format(new Date(ms));
}

/** Locale-aware event title. zh-* => Chinese name (+ English as secondary); en/ja/ko => English. */
export function localizedEventName(event, locale) {
  const zh = event.nameZh;
  const en = event.nameEn;
  const isChinese = typeof locale === 'string' && locale.toLowerCase().startsWith('zh');
  if (!isChinese) return { primary: en || zh, secondary: '' };
  return { primary: zh || en, secondary: zh && en ? en : '' };
}

/** High-impact events that start within (now, now + leadMin] and were not notified yet. */
export function selectNotifiable(events, nowMs, leadMin, alreadyNotified = []) {
  const seen = new Set(alreadyNotified);
  const lead = Math.max(0, leadMin) * 60_000;
  return events.filter((ev) => ev.impact === 'high' && ev.startMs > nowMs && ev.startMs - nowMs <= lead && !seen.has(ev.id));
}
