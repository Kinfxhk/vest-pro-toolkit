// Bundled Offline US High-Impact Macro News Schedule (Zero-Network Fallback).
// Covers major market-moving US releases: FOMC, CPI, PPI, NFP, GDP, Core PCE.
// All timestamps are stored in HKT (UTC+08:00) matching `econ-calendar.js` contract
// so they normalize and localize cleanly into any user timezone with zero external requests.

import { normalizeEvents, getEventStatus } from './econ-calendar.js';

export const OFFLINE_MACRO_VERSION = '2026.12';

const OFFLINE_EVENTS = Object.freeze([
  // ---- December 2026 ----
  { date: '2026-12-04', time: '21:30', name_en: 'US Non-Farm Payrolls (NFP)', name_zh: '美國非農就業人口 (NFP)', impact: 'high', duration_min: 15 },
  { date: '2026-12-10', time: '21:30', name_en: 'US CPI (Consumer Price Index)', name_zh: '美國消費者物價指數 (CPI)', impact: 'high', duration_min: 15 },
  { date: '2026-12-11', time: '21:30', name_en: 'US PPI (Producer Price Index)', name_zh: '美國生產者物價指數 (PPI)', impact: 'high', duration_min: 15 },
  { date: '2026-12-17', time: '03:00', name_en: 'FOMC Rate Decision & Statement', name_zh: '聯儲局議息決議 (FOMC)', impact: 'high', duration_min: 60 },
  { date: '2026-12-23', time: '21:30', name_en: 'US GDP (Final Q3)', name_zh: '美國國內生產總值 (GDP)', impact: 'high', duration_min: 15 },
  { date: '2026-12-23', time: '23:00', name_en: 'US Core PCE Price Index', name_zh: '美國核心 PCE 物價指數', impact: 'high', duration_min: 15 },

  // ---- Q1 2027 (EST: 08:30 ET = 21:30 HKT, 14:00 ET = 03:00 HKT next day) ----
  { date: '2027-01-08', time: '21:30', name_en: 'US Non-Farm Payrolls (NFP)', name_zh: '美國非農就業人口 (NFP)', impact: 'high', duration_min: 15 },
  { date: '2027-01-13', time: '21:30', name_en: 'US CPI (Consumer Price Index)', name_zh: '美國消費者物價指數 (CPI)', impact: 'high', duration_min: 15 },
  { date: '2027-01-14', time: '21:30', name_en: 'US PPI (Producer Price Index)', name_zh: '美國生產者物價指數 (PPI)', impact: 'high', duration_min: 15 },
  { date: '2027-01-28', time: '03:00', name_en: 'FOMC Rate Decision & Statement', name_zh: '聯儲局議息決議 (FOMC)', impact: 'high', duration_min: 60 },
  { date: '2027-01-28', time: '21:30', name_en: 'US GDP (Advance Q4)', name_zh: '美國國內生產總值 (GDP)', impact: 'high', duration_min: 15 },
  { date: '2027-01-29', time: '21:30', name_en: 'US Core PCE Price Index', name_zh: '美國核心 PCE 物價指數', impact: 'high', duration_min: 15 },

  { date: '2027-02-05', time: '21:30', name_en: 'US Non-Farm Payrolls (NFP)', name_zh: '美國非農就業人口 (NFP)', impact: 'high', duration_min: 15 },
  { date: '2027-02-10', time: '21:30', name_en: 'US CPI (Consumer Price Index)', name_zh: '美國消費者物價指數 (CPI)', impact: 'high', duration_min: 15 },
  { date: '2027-02-11', time: '21:30', name_en: 'US PPI (Producer Price Index)', name_zh: '美國生產者物價指數 (PPI)', impact: 'high', duration_min: 15 },
  { date: '2027-02-26', time: '21:30', name_en: 'US Core PCE Price Index', name_zh: '美國核心 PCE 物價指數', impact: 'high', duration_min: 15 },

  // ---- March 2027 (US DST starts Mar 14 2027: 08:30 EDT = 20:30 HKT, 14:00 EDT = 02:00 HKT next day) ----
  { date: '2027-03-05', time: '21:30', name_en: 'US Non-Farm Payrolls (NFP)', name_zh: '美國非農就業人口 (NFP)', impact: 'high', duration_min: 15 },
  { date: '2027-03-10', time: '21:30', name_en: 'US CPI (Consumer Price Index)', name_zh: '美國消費者物價指數 (CPI)', impact: 'high', duration_min: 15 },
  { date: '2027-03-11', time: '21:30', name_en: 'US PPI (Producer Price Index)', name_zh: '美國生產者物價指數 (PPI)', impact: 'high', duration_min: 15 },
  { date: '2027-03-18', time: '02:00', name_en: 'FOMC Rate Decision & Statement', name_zh: '聯儲局議息決議 (FOMC)', impact: 'high', duration_min: 60 },
  { date: '2027-03-25', time: '20:30', name_en: 'US GDP (Final Q4)', name_zh: '美國國內生產總值 (GDP)', impact: 'high', duration_min: 15 },
  { date: '2027-03-26', time: '20:30', name_en: 'US Core PCE Price Index', name_zh: '美國核心 PCE 物價指數', impact: 'high', duration_min: 15 },

  // ---- Q2 2027 (EDT: 08:30 EDT = 20:30 HKT, 14:00 EDT = 02:00 HKT next day) ----
  { date: '2027-04-02', time: '20:30', name_en: 'US Non-Farm Payrolls (NFP)', name_zh: '美國非農就業人口 (NFP)', impact: 'high', duration_min: 15 },
  { date: '2027-04-13', time: '20:30', name_en: 'US CPI (Consumer Price Index)', name_zh: '美國消費者物價指數 (CPI)', impact: 'high', duration_min: 15 },
  { date: '2027-04-14', time: '20:30', name_en: 'US PPI (Producer Price Index)', name_zh: '美國生產者物價指數 (PPI)', impact: 'high', duration_min: 15 },
  { date: '2027-04-29', time: '02:00', name_en: 'FOMC Rate Decision & Statement', name_zh: '聯儲局議息決議 (FOMC)', impact: 'high', duration_min: 60 },
  { date: '2027-04-29', time: '20:30', name_en: 'US GDP (Advance Q1)', name_zh: '美國國內生產總值 (GDP)', impact: 'high', duration_min: 15 },
  { date: '2027-04-30', time: '20:30', name_en: 'US Core PCE Price Index', name_zh: '美國核心 PCE 物價指數', impact: 'high', duration_min: 15 },

  { date: '2027-05-07', time: '20:30', name_en: 'US Non-Farm Payrolls (NFP)', name_zh: '美國非農就業人口 (NFP)', impact: 'high', duration_min: 15 },
  { date: '2027-05-12', time: '20:30', name_en: 'US CPI (Consumer Price Index)', name_zh: '美國消費者物價指數 (CPI)', impact: 'high', duration_min: 15 },
  { date: '2027-05-13', time: '20:30', name_en: 'US PPI (Producer Price Index)', name_zh: '美國生產者物價指數 (PPI)', impact: 'high', duration_min: 15 },
  { date: '2027-05-28', time: '20:30', name_en: 'US Core PCE Price Index', name_zh: '美國核心 PCE 物價指數', impact: 'high', duration_min: 15 },

  { date: '2027-06-04', time: '20:30', name_en: 'US Non-Farm Payrolls (NFP)', name_zh: '美國非農就業人口 (NFP)', impact: 'high', duration_min: 15 },
  { date: '2027-06-10', time: '20:30', name_en: 'US CPI (Consumer Price Index)', name_zh: '美國消費者物價指數 (CPI)', impact: 'high', duration_min: 15 },
  { date: '2027-06-11', time: '20:30', name_en: 'US PPI (Producer Price Index)', name_zh: '美國生產者物價指數 (PPI)', impact: 'high', duration_min: 15 },
  { date: '2027-06-17', time: '02:00', name_en: 'FOMC Rate Decision & Statement', name_zh: '聯儲局議息決議 (FOMC)', impact: 'high', duration_min: 60 },
  { date: '2027-06-24', time: '20:30', name_en: 'US GDP (Final Q1)', name_zh: '美國國內生產總值 (GDP)', impact: 'high', duration_min: 15 },
  { date: '2027-06-25', time: '20:30', name_en: 'US Core PCE Price Index', name_zh: '美國核心 PCE 物價指數', impact: 'high', duration_min: 15 },
]);

/** Return the bundled offline US macro schedule in the standard `econ-calendar.js` payload shape. */
export function getOfflineMacroCalendar() {
  return {
    source: 'offline_bundled',
    version: OFFLINE_MACRO_VERSION,
    tz: 'HKT',
    events: OFFLINE_EVENTS.map((ev) => ({ ...ev })),
  };
}

// Normalize once per cache change. A tab can remain open past the final event
// in either feed. Never roll dates forward or treat an empty calendar as safe.
export function createCalendarResolver(remoteCalendar) {
  const usable = (cal) => normalizeEvents(cal).filter((ev) =>
    ev.impact === 'high' && (ev.nameEn.trim() || ev.nameZh.trim()) && Number.isFinite(ev.endMs));
  const remote = usable(remoteCalendar);
  const bundled = usable(getOfflineMacroCalendar());
  return (nowMs, afterMin = 15) => {
    const current = (ev) => getEventStatus(ev, nowMs, { afterMin }).phase !== 'past';
    if (remote.some(current)) return { source: 'remote', events: remote };
    if (bundled.some(current)) return { source: 'offline_bundled', events: bundled };
    return { source: 'unavailable', events: [] };
  };
}
