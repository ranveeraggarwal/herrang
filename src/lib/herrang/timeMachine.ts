// Pure timeline math, formatting, and verified 2026 camp milestones for the
// Herräng Time Machine. No React, no DOM, no I/O.
//
// All date stepping uses UTC-midnight calendar arithmetic (addDays / diffDays)
// from src/lib/dates.ts so offsets never drift across DST boundaries, matching
// TIME.md's "device local wall clock = Europe/Stockholm" contract.

import { addDays, diffDays, formatCompactWeekdayDate } from '@/lib/dates';
import { modeFor } from '@/lib/herrang/time';

export type TimeMachinePhase = 'day' | 'night' | 'weird' | 'shutdown';

export const TIME_MACHINE_START_DATE = '2026-07-11';
export const TIME_MACHINE_START_MINUTE = 8 * 60; // 08:00
export const TIME_MACHINE_DAYS_COUNT = 14;
export const TIME_MACHINE_TOTAL_MINUTES = TIME_MACHINE_DAYS_COUNT * 24 * 60; // 20160
export const TIME_MACHINE_STEP_MINUTES = 5;

export const TIME_MACHINE_START = '2026-07-11T08:00';
export const TIME_MACHINE_END = '2026-07-25T08:00';
export const DEFAULT_TIME_MACHINE_AT = '2026-07-12T10:30';

// Week 3 starts on arrival Saturday (midnight flip per TIME.md / schedule.ts).
const WEEK3_START_DATE = '2026-07-18';

const pad2 = (n: number) => String(n).padStart(2, '0');

export function clampOffset(offsetMinutes: number): number {
  if (!Number.isFinite(offsetMinutes)) return 0;
  return Math.max(0, Math.min(TIME_MACHINE_TOTAL_MINUTES, Math.round(offsetMinutes)));
}

/**
 * Convert a minute offset in [0, 20160] from 2026-07-11T08:00 into a
 * local wall-clock timestamp string `YYYY-MM-DDTHH:MM`.
 */
export function offsetToLocalDateTime(offsetMinutes: number): string {
  const clamped = clampOffset(offsetMinutes);
  const totalFromStartMidnight = TIME_MACHINE_START_MINUTE + clamped;
  const days = Math.floor(totalFromStartMidnight / 1440);
  const minuteOfDay = totalFromStartMidnight % 1440;
  const dateISO = addDays(TIME_MACHINE_START_DATE, days);
  const hh = Math.floor(minuteOfDay / 60);
  const mm = minuteOfDay % 60;
  return `${dateISO}T${pad2(hh)}:${pad2(mm)}`;
}

/**
 * Parse a `YYYY-MM-DDTHH:MM` string into a minute offset in [0, 20160] from
 * 2026-07-11T08:00. Returns null for malformed or out-of-range timestamps.
 */
export function localDateTimeToOffset(at: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(at.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

  // Reject impossible calendar dates like 2026-02-31.
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  const dateISO = `${match[1]}-${match[2]}-${match[3]}`;
  const days = diffDays(TIME_MACHINE_START_DATE, dateISO);
  const offset = days * 1440 + (hour * 60 + minute) - TIME_MACHINE_START_MINUTE;

  if (offset < 0 || offset > TIME_MACHINE_TOTAL_MINUTES) return null;
  return offset;
}

export interface DisplayDateTime {
  at: string;
  dateISO: string;
  weekday: string;
  dayDate: string;
  time: string;
  weekLabel: 'Week 2' | 'Week 3' | 'Post-camp';
  phase: TimeMachinePhase;
  phaseLabel: string;
}

const PHASE_LABELS: Record<TimeMachinePhase, string> = {
  day: 'Day · Classes',
  night: 'Night · Party',
  weird: 'Weird hours',
  shutdown: 'Lights out',
};

/**
 * Human-readable breakdown of a timeline offset: calendar day, HH:MM,
 * camp week (matching weekFor's midnight flip), and clock phase.
 */
export function formatDisplayDateTime(offsetMinutes: number): DisplayDateTime {
  const clamped = clampOffset(offsetMinutes);
  const at = offsetToLocalDateTime(clamped);
  const [dateISO, time] = at.split('T');
  const dayDate = formatCompactWeekdayDate(dateISO);
  const weekday = dayDate.split(' ')[0] ?? '';

  if (clamped >= TIME_MACHINE_TOTAL_MINUTES) {
    return {
      at,
      dateISO,
      weekday,
      dayDate,
      time,
      weekLabel: 'Post-camp',
      phase: 'shutdown',
      phaseLabel: PHASE_LABELS.shutdown,
    };
  }

  const [hh, mm] = time.split(':').map(Number);
  const phase: TimeMachinePhase = modeFor(hh * 60 + mm);
  const weekLabel = dateISO < WEEK3_START_DATE ? 'Week 2' : 'Week 3';

  return {
    at,
    dateISO,
    weekday,
    dayDate,
    time,
    weekLabel,
    phase,
    phaseLabel: PHASE_LABELS[phase],
  };
}

export interface TimeMachineDay {
  dateISO: string;
  shortLabel: string;
  fullLabel: string;
  week: 2 | 3 | null;
  /** Offset of 08:00 on this calendar day (0..20160). */
  offsetMinutes: number;
}

/** Sat 11 Jul through Sat 25 Jul (14 poster days + Lights Out morning). */
export const TIME_MACHINE_DAYS: readonly TimeMachineDay[] = Array.from(
  { length: TIME_MACHINE_DAYS_COUNT + 1 },
  (_, index) => {
    const dateISO = addDays(TIME_MACHINE_START_DATE, index);
    const fullLabel = formatCompactWeekdayDate(dateISO);
    const [weekday, dayNum] = fullLabel.split(' ');
    const week: 2 | 3 | null =
      index === TIME_MACHINE_DAYS_COUNT
        ? null
        : dateISO < WEEK3_START_DATE
          ? 2
          : 3;
    return {
      dateISO,
      shortLabel: `${weekday} ${dayNum}`,
      fullLabel,
      week,
      offsetMinutes: index * 24 * 60,
    };
  }
);

export interface TimeMachineMilestone {
  id: string;
  label: string;
  at: string;
  offsetMinutes: number;
  phase: TimeMachinePhase;
}

const RAW_MILESTONES: ReadonlyArray<{ id: string; label: string; at: string }> = [
  { id: 'w2-arrival', label: 'Week 2 Arrival', at: '2026-07-11T11:20' },
  { id: 'first-classes', label: 'First Classes', at: '2026-07-12T10:30' },
  { id: 'carolina-reapers', label: 'Carolina Reapers', at: '2026-07-12T23:00' },
  { id: 'w2-free-wed', label: 'W2 Free Wed', at: '2026-07-15T16:00' },
  { id: 'w2-friday-party', label: 'W2 Friday Party', at: '2026-07-17T23:00' },
  { id: 'midnight-flip', label: 'Midnight Flip', at: '2026-07-18T01:00' },
  { id: 'weird-hours', label: 'Weird Hours', at: '2026-07-18T05:00' },
  { id: 'w3-free-wed', label: 'W3 Free Wed', at: '2026-07-22T14:00' },
  { id: 'final-friday', label: 'Final Friday', at: '2026-07-24T23:00' },
  { id: 'lights-out', label: 'Lights Out', at: '2026-07-25T08:00' },
];

export const TIME_MACHINE_MILESTONES: readonly TimeMachineMilestone[] = RAW_MILESTONES.map(
  (m) => {
    const offsetMinutes = localDateTimeToOffset(m.at) ?? 0;
    const { phase } = formatDisplayDateTime(offsetMinutes);
    return { ...m, offsetMinutes, phase };
  }
);

export const DEFAULT_TIME_MACHINE_OFFSET =
  localDateTimeToOffset(DEFAULT_TIME_MACHINE_AT) ?? 0;
