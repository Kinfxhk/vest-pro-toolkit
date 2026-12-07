// Discipline Cooldown & Trading Lock engine (pure, zero DOM / chrome.* dependencies).
//
// HARD SAFETY INVARIANT:
//   Discipline Lock ONLY blocks new entry / scale-in actions (`open`, `append`, `entry`, `new_order`).
//   It NEVER blocks exit, risk-reduction, or protective actions:
//   `close`, `reduce`, `flatten`, `flatten_all`, `be`, `all_be`, `modify_sl`, `modify_tp`, `cancel`.

export const DISCIPLINE_LOCK_MODES = Object.freeze(['off', 'cooldown', 'manual', 'ny_day_end']);

export const ENTRY_ACTIONS = Object.freeze(['open', 'append', 'entry', 'new_order']);

export const ALWAYS_ALLOWED_ACTIONS = Object.freeze([
  'close',
  'reduce',
  'flatten',
  'flatten_all',
  'be',
  'all_be',
  'modify_sl',
  'modify_tp',
  'cancel',
]);

export const DEFAULT_DISCIPLINE_CONFIG = Object.freeze({
  enabled: false,
  maxConsecutiveLosses: 3, // 0 = disable auto-cooldown on losses
  cooldownMinutes: 30,
  nyCutoffHour: 17, // 17:00 America/New_York (5:00 PM ET forex/futures rollover)
});

const clampInt = (v, min, max, fallback) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

export function sanitizeDisciplineConfig(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: r.enabled === true,
    maxConsecutiveLosses: clampInt(r.maxConsecutiveLosses, 0, 20, DEFAULT_DISCIPLINE_CONFIG.maxConsecutiveLosses),
    cooldownMinutes: clampInt(r.cooldownMinutes, 1, 720, DEFAULT_DISCIPLINE_CONFIG.cooldownMinutes),
    nyCutoffHour: clampInt(r.nyCutoffHour, 0, 23, DEFAULT_DISCIPLINE_CONFIG.nyCutoffHour),
  };
}

/**
 * Resolve a wall-clock date/time in `America/New_York` to UTC epoch ms, DST-safely.
 * Uses native `Temporal.ZonedDateTime` when available (Chrome 144+ / Firefox 139+),
 * with a zero-dependency `Intl.DateTimeFormat` iterative fallback for older runtimes.
 */
function nyWallClockToEpochMs(year, month, day, hour, minute = 0) {
  if (typeof globalThis.Temporal?.ZonedDateTime?.from === 'function') {
    const pad = (n) => String(n).padStart(2, '0');
    const iso = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:00[America/New_York]`;
    return globalThis.Temporal.ZonedDateTime.from(iso, { disambiguation: 'compatible' }).epochMilliseconds;
  }

  // Fallback: start from UTC guess (EST = UTC-5) and refine using America/New_York parts.
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  let guess = targetAsUtc + 5 * 3_600_000;
  for (let i = 0; i < 3; i += 1) {
    const parts = Object.fromEntries(fmt.formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
    const observedAsUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    const diff = targetAsUtc - observedAsUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return guess;
}

/**
 * Extract current calendar date/hour in `America/New_York` for `nowMs`.
 */
function getNyDateParts(nowMs) {
  if (typeof globalThis.Temporal?.Instant?.fromEpochMilliseconds === 'function') {
    const zdt = globalThis.Temporal.Instant.fromEpochMilliseconds(nowMs).toZonedDateTimeISO('America/New_York');
    return { year: zdt.year, month: zdt.month, day: zdt.day, hour: zdt.hour, minute: zdt.minute };
  }
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(fmt.formatToParts(new Date(nowMs)).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

/**
 * Compute UTC epoch ms of the next NY trading day cutoff (default 17:00 America/New_York).
 * If `nowMs` is already at or past today's cutoff in NY, advances to tomorrow's cutoff.
 */
export function computeNextNyDayEndMs(nowMs = Date.now(), cutoffHour = DEFAULT_DISCIPLINE_CONFIG.nyCutoffHour) {
  const safeNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const hr = clampInt(cutoffHour, 0, 23, DEFAULT_DISCIPLINE_CONFIG.nyCutoffHour);
  const ny = getNyDateParts(safeNow);
  let targetMs = nyWallClockToEpochMs(ny.year, ny.month, ny.day, hr, 0);
  if (targetMs <= safeNow) {
    // Advance calendar day safely via UTC noon arithmetic
    const nextDate = new Date(Date.UTC(ny.year, ny.month - 1, ny.day + 1, 12, 0, 0));
    targetMs = nyWallClockToEpochMs(
      nextDate.getUTCFullYear(),
      nextDate.getUTCMonth() + 1,
      nextDate.getUTCDate(),
      hr,
      0,
    );
  }
  return targetMs;
}

/** Create a clean initial discipline lock state. */
export function createDisciplineLockState(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    mode: DISCIPLINE_LOCK_MODES.includes(r.mode) ? r.mode : 'off',
    lockedUntilMs: typeof r.lockedUntilMs === 'number' && Number.isFinite(r.lockedUntilMs) ? r.lockedUntilMs : 0,
    reason: typeof r.reason === 'string' ? r.reason.slice(0, 64) : '',
    consecutiveLosses: clampInt(r.consecutiveLosses, 0, 1000, 0),
    updatedAtMs: typeof r.updatedAtMs === 'number' && Number.isFinite(r.updatedAtMs) ? r.updatedAtMs : 0,
  };
}

/**
 * Manually lock new entries either for `minutes` or until NY trading day end (`untilNyDayEnd: true`).
 */
export function triggerManualLock(state, { minutes = 30, untilNyDayEnd = false, cutoffHour = 17, nowMs = Date.now() } = {}) {
  const base = createDisciplineLockState(state);
  const safeNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const lockedUntilMs = untilNyDayEnd
    ? computeNextNyDayEndMs(safeNow, cutoffHour)
    : safeNow + clampInt(minutes, 1, 1440, 30) * 60_000;
  return {
    ...base,
    mode: untilNyDayEnd ? 'ny_day_end' : 'manual',
    lockedUntilMs,
    reason: untilNyDayEnd ? 'manual_ny_day_end' : 'manual_lock',
    updatedAtMs: safeNow,
  };
}

/**
 * Record a closed trade's realized PnL (USD).
 * - Profitable trade (`pnlUsd > 0`) resets `consecutiveLosses` to 0.
 * - Breakeven trade (`pnlUsd === 0`) leaves `consecutiveLosses` unchanged.
 * - Losing trade (`pnlUsd < 0`) increments `consecutiveLosses`; when `config.enabled` and
 *   `maxConsecutiveLosses > 0` and streak reaches threshold, activates a cooldown lock.
 */
export function recordTradeOutcome(state, pnlUsd, config = DEFAULT_DISCIPLINE_CONFIG, nowMs = Date.now()) {
  const base = createDisciplineLockState(state);
  const cfg = sanitizeDisciplineConfig(config);
  const safeNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const pnl = typeof pnlUsd === 'number' && Number.isFinite(pnlUsd) ? pnlUsd : 0;

  if (pnl > 0) {
    return { ...base, consecutiveLosses: 0, updatedAtMs: safeNow };
  }
  if (pnl === 0) {
    return { ...base, updatedAtMs: safeNow };
  }

  const nextLosses = base.consecutiveLosses + 1;
  if (cfg.enabled && cfg.maxConsecutiveLosses > 0 && nextLosses >= cfg.maxConsecutiveLosses) {
    const cooldownEnd = safeNow + cfg.cooldownMinutes * 60_000;
    return {
      ...base,
      mode: 'cooldown',
      lockedUntilMs: Math.max(base.lockedUntilMs, cooldownEnd),
      reason: 'consecutive_losses',
      consecutiveLosses: nextLosses,
      updatedAtMs: safeNow,
    };
  }

  return {
    ...base,
    consecutiveLosses: nextLosses,
    updatedAtMs: safeNow,
  };
}

/** Clear an active lock and optionally reset the loss streak. */
export function clearDisciplineLock(state, { resetLosses = false, nowMs = Date.now() } = {}) {
  const base = createDisciplineLockState(state);
  return {
    ...base,
    mode: 'off',
    lockedUntilMs: 0,
    reason: '',
    consecutiveLosses: resetLosses ? 0 : base.consecutiveLosses,
    updatedAtMs: typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now(),
  };
}

/** Evaluate whether the lock is currently active at `nowMs`. */
export function getDisciplineLockStatus(state, nowMs = Date.now()) {
  const s = createDisciplineLockState(state);
  const safeNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const active = s.mode !== 'off' && s.lockedUntilMs > safeNow;
  const remainingMs = active ? Math.max(0, s.lockedUntilMs - safeNow) : 0;
  return {
    active,
    mode: active ? s.mode : 'off',
    reason: active ? s.reason : '',
    lockedUntilMs: active ? s.lockedUntilMs : 0,
    remainingMs,
    consecutiveLosses: s.consecutiveLosses,
  };
}

/**
 * HARD SAFETY PREDICATE:
 * Returns `true` ONLY when:
 *   1. Discipline lock is currently active at `nowMs`, AND
 *   2. `action` is an entry / scale-in action (`open`, `append`, `entry`, `new_order`).
 *
 * ALWAYS returns `false` for exit / risk-reduction / protective actions
 * (`close`, `reduce`, `flatten`, `flatten_all`, `be`, `all_be`, `modify_sl`, `modify_tp`, `cancel`),
 * or any unknown action (fail-safe for exits).
 */
export function isActionBlockedByDisciplineLock(state, action, nowMs = Date.now()) {
  if (typeof action !== 'string') return false;
  const norm = action.trim().toLowerCase();
  if (ALWAYS_ALLOWED_ACTIONS.includes(norm)) return false;
  if (!ENTRY_ACTIONS.includes(norm)) return false;
  return getDisciplineLockStatus(state, nowMs).active;
}
