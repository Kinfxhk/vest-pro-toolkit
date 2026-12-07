// Pure state, guard evaluation, summary & action reducers for the floating Trade Copy Monitor.
// Zero DOM / chrome.* dependencies — fully unit-testable in Node.

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/**
 * Evaluate per-account protection guards:
 * - Daily Max Loss Guard (`maxDailyLossUsd` > 0): triggers when effectiveDailyPnl <= -maxDailyLossUsd
 * - Daily Profit Lock (`dailyProfitLockUsd` > 0): triggers when effectiveDailyPnl >= dailyProfitLockUsd
 * - Manual Pause (`paused === true`)
 *
 * When a protection threshold is hit, `protected: true` and `skipNewEntries: true` so the copier
 * automatically skips new copied entries for that account.
 */
export function evaluateAccountGuards(account) {
  const a = account && typeof account === 'object' ? account : {};
  const realized = num(a.dailyRealizedPnlUsd, 0);
  const unrealized = num(a.unrealizedPnlUsd, 0);
  const effectiveDailyPnl = typeof a.dailyPnlUsd === 'number' && Number.isFinite(a.dailyPnlUsd) ? a.dailyPnlUsd : realized + unrealized;
  const maxDailyLossUsd = Math.max(0, num(a.maxDailyLossUsd, 0));
  const dailyProfitLockUsd = Math.max(0, num(a.dailyProfitLockUsd, 0));
  const paused = a.paused === true;

  const reasons = [];
  let maxLossHit = false;
  let profitLockHit = false;

  if (maxDailyLossUsd > 0 && effectiveDailyPnl <= -maxDailyLossUsd) {
    maxLossHit = true;
    reasons.push('daily_max_loss');
  }
  if (dailyProfitLockUsd > 0 && effectiveDailyPnl >= dailyProfitLockUsd) {
    profitLockHit = true;
    reasons.push('daily_profit_lock');
  }
  if (paused) {
    reasons.push('paused');
  }

  const isProtected = maxLossHit || profitLockHit;
  const skipNewEntries = isProtected || paused;

  let status = 'active';
  if (maxLossHit) status = 'protected_loss';
  else if (profitLockHit) status = 'protected_profit';
  else if (paused) status = 'paused';

  return {
    protected: isProtected,
    maxLossHit,
    profitLockHit,
    paused,
    skipNewEntries,
    reasons,
    status,
    effectiveDailyPnl,
  };
}

/**
 * Compute live Account Risk Glance metrics for prop-firm / funded account awareness:
 * - Remaining Daily Loss Limit buffer (`remainingDailyLossUsd`, `dailyLossUsedPct`)
 * - Remaining Max Loss / Drawdown buffer (`remainingMaxLossUsd`, `maxLossUsedPct`)
 * - Distance to Profit Target (`distanceToTargetUsd`, `targetProgressPct`)
 * - Overall severity (`safe` | `caution` | `danger` | `breached`)
 */
export function computeAccountRiskGlance(account) {
  const a = account && typeof account === 'object' ? account : {};
  const realized = num(a.dailyRealizedPnlUsd, 0);
  const unrealized = num(a.unrealizedPnlUsd, 0);
  const effectiveDailyPnl = typeof a.dailyPnlUsd === 'number' && Number.isFinite(a.dailyPnlUsd) ? a.dailyPnlUsd : realized + unrealized;
  const initialCapital = Math.max(0, num(a.initialCapital, 0));
  const balanceUsd = typeof a.balanceUsd === 'number' && Number.isFinite(a.balanceUsd) ? a.balanceUsd : initialCapital;
  const equityUsd = typeof a.equityUsd === 'number' && Number.isFinite(a.equityUsd) ? a.equityUsd : balanceUsd + unrealized;

  const maxDailyLossUsd = Math.max(0, num(a.maxDailyLossUsd, 0));
  const maxLossLimitUsd = Math.max(0, num(a.maxLossLimitUsd, 0));
  const profitTargetUsd = Math.max(0, num(a.profitTargetUsd, 0));

  // Daily Loss Limit remaining buffer (positive = room left, <= 0 = breached)
  let remainingDailyLossUsd = null;
  let dailyLossUsedPct = null;
  if (maxDailyLossUsd > 0) {
    remainingDailyLossUsd = maxDailyLossUsd + effectiveDailyPnl;
    const used = Math.max(0, -effectiveDailyPnl);
    dailyLossUsedPct = Math.min(100, Math.max(0, (used / maxDailyLossUsd) * 100));
  }

  // Max Drawdown / Max Loss buffer relative to initialCapital (or highWaterMarkUsd if provided)
  let remainingMaxLossUsd = null;
  let maxLossUsedPct = null;
  if (maxLossLimitUsd > 0 && initialCapital > 0) {
    const refPeak = Math.max(initialCapital, num(a.highWaterMarkUsd, initialCapital));
    const drawdownFloor = refPeak - maxLossLimitUsd;
    remainingMaxLossUsd = equityUsd - drawdownFloor;
    const usedDd = Math.max(0, refPeak - equityUsd);
    maxLossUsedPct = Math.min(100, Math.max(0, (usedDd / maxLossLimitUsd) * 100));
  }

  // Profit target distance & progress
  let distanceToTargetUsd = null;
  let targetProgressPct = null;
  if (profitTargetUsd > 0 && initialCapital > 0) {
    const netGain = equityUsd - initialCapital;
    distanceToTargetUsd = Math.max(0, profitTargetUsd - netGain);
    targetProgressPct = Math.min(100, Math.max(0, (netGain / profitTargetUsd) * 100));
  }

  // Severity classification based on worst risk buffer used
  let riskStatus = 'safe';
  const breached =
    (remainingDailyLossUsd !== null && remainingDailyLossUsd <= 0) ||
    (remainingMaxLossUsd !== null && remainingMaxLossUsd <= 0);
  const maxUsedPct = Math.max(dailyLossUsedPct ?? 0, maxLossUsedPct ?? 0);
  if (breached) riskStatus = 'breached';
  else if (maxUsedPct >= 80) riskStatus = 'danger';
  else if (maxUsedPct >= 50) riskStatus = 'caution';

  return {
    effectiveDailyPnl,
    equityUsd,
    remainingDailyLossUsd,
    dailyLossUsedPct,
    remainingMaxLossUsd,
    maxLossUsedPct,
    distanceToTargetUsd,
    targetProgressPct,
    riskStatus,
  };
}

/**
 * Apply user-defined custom nicknames and pin flags (`{ [accountId]: { nickname, pinned } }`),
 * sorting pinned accounts to the top while preserving relative order within pinned/unpinned groups.
 */
export function sortAccountsWithPins(accounts, accountMeta = {}) {
  const list = Array.isArray(accounts) ? accounts : [];
  const meta = accountMeta && typeof accountMeta === 'object' ? accountMeta : {};
  const enriched = list.map((acc, idx) => {
    const m = meta[acc?.accountId];
    const nickname = typeof m?.nickname === 'string' && m.nickname.trim() ? m.nickname.trim().slice(0, 48) : '';
    const pinned = m?.pinned === true || acc?.pinned === true;
    return {
      acc: {
        ...acc,
        ...(nickname ? { nickname, displayName: nickname } : { displayName: acc?.name || acc?.accountId || '' }),
        pinned,
      },
      pinned,
      idx,
    };
  });
  enriched.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return a.idx - b.idx;
  });
  return enriched.map((e) => e.acc);
}

/**
 * Compute aggregate totals and per-account guard evaluations across all accounts.
 */
export function summarizeAccounts(accounts) {
  const list = Array.isArray(accounts) ? accounts : [];
  let totalUnrealizedPnlUsd = 0;
  let totalRealizedPnlUsd = 0;
  let totalBalanceUsd = 0;
  let totalEquityUsd = 0;
  let totalDailyPnlUsd = 0;
  let openCount = 0;
  let activeCount = 0;
  let pausedCount = 0;
  let protectedCount = 0;

  const evaluated = list.map((acc) => {
    const uPnl = num(acc.unrealizedPnlUsd, 0);
    const realizedPnlUsd =
      typeof acc.realizedPnlUsd === 'number' && Number.isFinite(acc.realizedPnlUsd)
        ? acc.realizedPnlUsd
        : num(acc.dailyRealizedPnlUsd, 0);
    const balanceUsd =
      typeof acc.balanceUsd === 'number' && Number.isFinite(acc.balanceUsd)
        ? acc.balanceUsd
        : num(acc.initialCapital, 0);
    const equityUsd =
      typeof acc.equityUsd === 'number' && Number.isFinite(acc.equityUsd)
        ? acc.equityUsd
        : balanceUsd + uPnl;
    const guard = evaluateAccountGuards(acc);
    const isOpen = (acc.side === 'long' || acc.side === 'short') && num(acc.qty, 0) > 0;
    totalUnrealizedPnlUsd += uPnl;
    totalRealizedPnlUsd += realizedPnlUsd;
    totalBalanceUsd += balanceUsd;
    totalEquityUsd += equityUsd;
    totalDailyPnlUsd += guard.effectiveDailyPnl;
    if (isOpen) openCount += 1;
    if (guard.protected) protectedCount += 1;
    else if (guard.paused) pausedCount += 1;
    else activeCount += 1;
    return { ...acc, balanceUsd, equityUsd, realizedPnlUsd, isOpen, guard };
  });

  return {
    totalUnrealizedPnlUsd,
    totalRealizedPnlUsd,
    totalBalanceUsd,
    totalEquityUsd,
    totalDailyPnlUsd,
    accountCount: evaluated.length,
    openCount,
    activeCount,
    pausedCount,
    protectedCount,
    accounts: evaluated,
  };
}

function isAccountOpen(acc) {
  return !!acc && (acc.side === 'long' || acc.side === 'short') && num(acc.qty, 0) > 0;
}

/**
 * Pure immutable reducer for Trade Copy Monitor actions:
 * - { type: 'be', accountId }
 * - { type: 'all_be' }
 * - { type: 'close', accountId }
 * - { type: 'flatten_all' }
 * - { type: 'toggle_pause', accountId, paused?: boolean }
 * - { type: 'set_guards', accountId, maxDailyLossUsd?: number, dailyProfitLockUsd?: number }
 */
export function applyAccountAction(accounts, action) {
  const list = Array.isArray(accounts) ? accounts : [];
  if (!action || typeof action !== 'object') {
    return { accounts: list.map((a) => ({ ...a })), affectedIds: [], type: 'noop' };
  }

  const affectedIds = [];

  switch (action.type) {
    case 'be': {
      const next = list.map((acc) => {
        if (acc.accountId !== action.accountId || !isAccountOpen(acc)) return { ...acc };
        if (!(num(acc.entryPrice, 0) > 0)) return { ...acc };
        affectedIds.push(acc.accountId);
        return { ...acc, stopPrice: acc.entryPrice, beApplied: true };
      });
      return { accounts: next, affectedIds, type: 'be' };
    }

    case 'all_be': {
      const next = list.map((acc) => {
        if (!isAccountOpen(acc) || !(num(acc.entryPrice, 0) > 0)) return { ...acc };
        affectedIds.push(acc.accountId);
        return { ...acc, stopPrice: acc.entryPrice, beApplied: true };
      });
      return { accounts: next, affectedIds, type: 'all_be' };
    }

    case 'close': {
      const next = list.map((acc) => {
        if (acc.accountId !== action.accountId || !isAccountOpen(acc)) return { ...acc };
        affectedIds.push(acc.accountId);
        const uPnl = num(acc.unrealizedPnlUsd, 0);
        const realized = num(acc.dailyRealizedPnlUsd, 0) + uPnl;
        const hasBal = typeof acc.balanceUsd === 'number' && Number.isFinite(acc.balanceUsd);
        const nextBalance = hasBal ? acc.balanceUsd + uPnl : acc.balanceUsd;
        return {
          ...acc,
          side: 'flat',
          qty: 0,
          entryPrice: null,
          stopPrice: null,
          unrealizedPnlUsd: 0,
          realizedPnlUsd: realized,
          dailyRealizedPnlUsd: realized,
          ...(hasBal ? { balanceUsd: nextBalance, equityUsd: nextBalance } : {}),
          beApplied: false,
        };
      });
      return { accounts: next, affectedIds, type: 'close' };
    }

    case 'flatten_all': {
      const next = list.map((acc) => {
        if (!isAccountOpen(acc)) return { ...acc };
        affectedIds.push(acc.accountId);
        const uPnl = num(acc.unrealizedPnlUsd, 0);
        const realized = num(acc.dailyRealizedPnlUsd, 0) + uPnl;
        const hasBal = typeof acc.balanceUsd === 'number' && Number.isFinite(acc.balanceUsd);
        const nextBalance = hasBal ? acc.balanceUsd + uPnl : acc.balanceUsd;
        return {
          ...acc,
          side: 'flat',
          qty: 0,
          entryPrice: null,
          stopPrice: null,
          unrealizedPnlUsd: 0,
          realizedPnlUsd: realized,
          dailyRealizedPnlUsd: realized,
          ...(hasBal ? { balanceUsd: nextBalance, equityUsd: nextBalance } : {}),
          beApplied: false,
        };
      });
      return { accounts: next, affectedIds, type: 'flatten_all' };
    }

    case 'toggle_pause': {
      const next = list.map((acc) => {
        if (acc.accountId !== action.accountId) return { ...acc };
        affectedIds.push(acc.accountId);
        const nextPaused = typeof action.paused === 'boolean' ? action.paused : !acc.paused;
        return { ...acc, paused: nextPaused };
      });
      return { accounts: next, affectedIds, type: 'toggle_pause' };
    }

    case 'toggle_enable': {
      const next = list.map((acc) => {
        if (acc.accountId !== action.accountId) return { ...acc };
        affectedIds.push(acc.accountId);
        const nextEnabled = typeof action.enabled === 'boolean' ? action.enabled : acc.enabled !== true;
        // Enabling is explicit and fail-closed the other way: never leave a freshly
        // enabled row paused, and never imply enabled by clearing paused alone.
        return {
          ...acc,
          enabled: nextEnabled,
          paused: nextEnabled ? false : acc.paused === true,
        };
      });
      return { accounts: next, affectedIds, type: 'toggle_enable' };
    }

    case 'set_guards': {
      const next = list.map((acc) => {
        if (acc.accountId !== action.accountId) return { ...acc };
        affectedIds.push(acc.accountId);
        const maxDailyLossUsd =
          action.maxDailyLossUsd !== undefined ? Math.max(0, num(action.maxDailyLossUsd, 0)) : Math.max(0, num(acc.maxDailyLossUsd, 0));
        const dailyProfitLockUsd =
          action.dailyProfitLockUsd !== undefined ? Math.max(0, num(action.dailyProfitLockUsd, 0)) : Math.max(0, num(acc.dailyProfitLockUsd, 0));
        return { ...acc, maxDailyLossUsd, dailyProfitLockUsd };
      });
      return { accounts: next, affectedIds, type: 'set_guards' };
    }

    default:
      return { accounts: list.map((a) => ({ ...a })), affectedIds, type: 'noop' };
  }
}

/**
 * Realistic sample accounts for Dry-Run preview mode so users can inspect and test
 * all controls (BE, Close, Pause, Guards, All BE, Flatten All) with zero real risk.
 */
export function createSampleMonitorAccounts() {
  return [
    {
      accountId: 'master-main',
      name: 'Main Master',
      role: 'master',
      symbol: 'NDX-USD-PERP',
      displaySymbol: 'NQ',
      side: 'long',
      qty: 2.0,
      entryPrice: 21450.0,
      markPrice: 21540.0,
      stopPrice: 21400.0,
      initialCapital: 10000,
      balanceUsd: 10065.0,
      equityUsd: 10245.0,
      realizedPnlUsd: 65.0,
      unrealizedPnlUsd: 180.0,
      dailyRealizedPnlUsd: 65.0,
      beApplied: false,
      paused: false,
      maxDailyLossUsd: 500,
      dailyProfitLockUsd: 1000,
    },
    {
      accountId: 'follower-funded-1',
      name: 'Funded #1',
      role: 'follower',
      symbol: 'NDX-USD-PERP',
      displaySymbol: 'NQ',
      side: 'long',
      qty: 1.0,
      entryPrice: 21450.5,
      markPrice: 21540.0,
      stopPrice: 21400.5,
      initialCapital: 5000,
      balanceUsd: 5040.0,
      equityUsd: 5129.5,
      realizedPnlUsd: 40.0,
      unrealizedPnlUsd: 89.5,
      dailyRealizedPnlUsd: 40.0,
      beApplied: false,
      paused: false,
      maxDailyLossUsd: 300,
      dailyProfitLockUsd: 600,
    },
    {
      accountId: 'follower-funded-2',
      name: 'Funded #2',
      role: 'follower',
      symbol: 'SPX-USD-PERP',
      displaySymbol: 'ES',
      side: 'short',
      qty: 1.0,
      entryPrice: 6025.0,
      markPrice: 6049.0,
      stopPrice: 6065.0,
      initialCapital: 5000,
      balanceUsd: 4985.0,
      equityUsd: 4961.0,
      realizedPnlUsd: -15.0,
      unrealizedPnlUsd: -24.0,
      dailyRealizedPnlUsd: -15.0,
      beApplied: false,
      paused: false,
      maxDailyLossUsd: 250,
      dailyProfitLockUsd: 500,
    },
  ];
}

/**
 * Build live/idle account rows from saved copier settings when sample preview is off.
 */
export function buildAccountsFromCopierSettings(copier) {
  const c = copier && typeof copier === 'object' ? copier : {};
  const masterId = c.masterAccountId || 'master';
  const masterEq = Math.max(0, num(c.masterEquity, 0));
  const rows = [
    {
      accountId: masterId,
      name: masterId,
      role: 'master',
      symbol: '',
      displaySymbol: '',
      side: 'flat',
      qty: 0,
      entryPrice: null,
      markPrice: null,
      stopPrice: null,
      initialCapital: masterEq,
      balanceUsd: masterEq,
      equityUsd: masterEq,
      realizedPnlUsd: 0,
      unrealizedPnlUsd: 0,
      dailyRealizedPnlUsd: 0,
      beApplied: false,
      paused: false,
      maxDailyLossUsd: 0,
      dailyProfitLockUsd: 0,
    },
  ];
  const followers = Array.isArray(c.followers) ? c.followers : [];
  for (const f of followers) {
    const fEq = Math.max(0, num(f.equity, 0));
    rows.push({
      accountId: f.accountId || 'follower',
      name: f.label || f.accountId || 'follower',
      role: 'follower',
      symbol: '',
      displaySymbol: '',
      side: 'flat',
      qty: 0,
      entryPrice: null,
      markPrice: null,
      stopPrice: null,
      initialCapital: fEq,
      balanceUsd: fEq,
      equityUsd: fEq,
      realizedPnlUsd: 0,
      unrealizedPnlUsd: 0,
      dailyRealizedPnlUsd: 0,
      beApplied: false,
      enabled: f.enabled === true,
      paused: f.paused === true,
      maxDailyLossUsd: Math.max(0, num(f.maxDailyLossUsd, 0)),
      dailyProfitLockUsd: Math.max(0, num(f.dailyProfitLockUsd, 0)),
    });
  }
  return rows;
}
