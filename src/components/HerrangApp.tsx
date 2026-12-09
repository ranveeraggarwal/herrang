'use client';

// The client shell: owns the clock, the track selection, the ground
// (day/night), and which view is showing. The device clock picks the default
// view; the tabs always let the user override.

import { useEffect, useMemo, useState } from 'react';
import type { HerrangData } from '@/lib/herrang/types';
import {
  clockStateFor,
  isNightGround,
  parseLocalDateTime,
  toPosterMinutes,
  type ClockState,
} from '@/lib/herrang/time';
import {
  campDayCount,
  campDayNumber,
  classesOn,
  dailyFor,
  isClassFreeDay,
  nowAndNextClass,
  runningEvents,
  selectedTrackIds,
  weekFor,
  type TrackSelection,
} from '@/lib/herrang/schedule';
import { addDays, formatCompactWeekdayDate } from '@/lib/dates';
import { TodayView } from './TodayView';
import { TonightView } from './TonightView';
import { SettingsSheet, type ThemePref } from './SettingsSheet';
import { InstallToast } from './InstallToast';
import { PepTalk } from './PepTalk';
import { ShimSham, useShimShamLongPress } from './shenanigans';
import { ShutdownNotice } from './ShutdownNotice';
import { LiveDot } from './bits';

type View = 'today' | 'tonight' | 'nextday';

const VIEW_LABELS: Record<View, string> = {
  today: 'classes',
  tonight: 'program',
  nextday: 'next day',
};

// v2 keys selections by week number — groups get re-auditioned every week,
// so a week 2 pick must not silently carry into week 3. v1 (a single
// TrackSelection, from when week 2 was the only week) migrates to {2: …}.
const TRACKS_KEY = 'herrang.tracks.v2';
const LEGACY_TRACKS_KEY = 'herrang.tracks.v1';
const THEME_KEY = 'herrang.theme.v1';

type WeekSelections = Record<number, TrackSelection>;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode etc. — selection just won't persist */
  }
}

const EMPTY_SELECTION: TrackSelection = { levels: [], groups: {} };

export function HerrangApp({ data }: { data: HerrangData }) {
  // Everything time- and storage-dependent renders only after mount, so the
  // statically generated HTML never disagrees with the client.
  const [clock, setClock] = useState<ClockState | null>(null);
  // null until localStorage has been read — the first-visit prompt below
  // must not fire off the not-yet-loaded default.
  const [selections, setSelections] = useState<WeekSelections | null>(null);
  const [themePref, setThemePref] = useState<ThemePref>('auto');
  const [manualView, setManualView] = useState<View | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pepTalkOpen, setPepTalkOpen] = useState(false);
  const [embedded, setEmbedded] = useState(false);

  // Shenanigans (see shenanigans.tsx): the Shim Sham long-press only arms
  // during party hours.
  const { shimShamOpen, closeShimSham } = useShimShamLongPress(
    clock?.mode === 'night'
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const isEmbedded = params.get('embed') === '1';
    setEmbedded(isEmbedded);

    const initialAt = params.get('at');
    const parsedInitial = initialAt ? parseLocalDateTime(initialAt) : null;

    let intervalId: ReturnType<typeof setInterval> | null = null;
    const stopLiveClock = () => {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };

    if (parsedInitial) {
      setClock(clockStateFor(parsedInitial));
    } else {
      const tick = () => setClock(clockStateFor(new Date()));
      tick();
      intervalId = setInterval(tick, 30_000);
    }

    if (!isEmbedded) {
      return () => stopLiveClock();
    }

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type !== 'herrang:set-time' || typeof msg.at !== 'string') return;
      const parsed = parseLocalDateTime(msg.at);
      if (!parsed) return;
      stopLiveClock();
      setClock(clockStateFor(parsed));
      if (msg.resetView === true) {
        setManualView(null);
      }
    };

    window.addEventListener('message', onMessage);
    window.parent.postMessage({ type: 'herrang:ready' }, window.location.origin);

    return () => {
      stopLiveClock();
      window.removeEventListener('message', onMessage);
    };
  }, []);

  useEffect(() => {
    const isEmbedded = new URLSearchParams(window.location.search).get('embed') === '1';
    let stored = readJson<WeekSelections | null>(TRACKS_KEY, null);
    if (stored === null) {
      // Migrate a v1 selection: it could only ever have described week 2.
      const legacy = readJson<TrackSelection | null>(LEGACY_TRACKS_KEY, null);
      stored = legacy === null ? {} : { 2: legacy };
      if (legacy !== null) writeJson(TRACKS_KEY, stored);
    }
    setSelections(stored);
    // In embed mode, keep themePref on 'auto' so a saved localStorage override
    // doesn't break scrubbing across day/night (in-session toggles still work).
    if (!isEmbedded) {
      setThemePref(readJson<ThemePref>(THEME_KEY, 'auto'));
    }
  }, []);

  // The week in force follows the calendar date — the flip happens at
  // midnight into arrival Saturday, not at 08:00. The outgoing week's
  // Friday-night party is unaffected: Tonight renders from the poster date,
  // which stays on Friday until 08:00. Only the classes machinery flips,
  // and week 2's last class ended at 19:10 anyway. Until the clock ticks
  // nothing week-dependent renders, so the placeholder pick doesn't matter.
  const week = useMemo(
    () => weekFor(data.weeks, clock?.dateISO ?? data.weeks[0].start),
    [data.weeks, clock?.dateISO]
  );
  const selection = selections?.[week.week] ?? EMPTY_SELECTION;

  // No selection stored for the week in force → offer the track picker (only
  // once that week's master schedule actually has tracks to pick). Fires
  // again when the camp rolls into a new week: new week, new audition, new
  // groups — last week's pick is honestly stale. Day mode only: the week
  // flips at midnight, and nobody at the Friday party needs a track picker
  // popping up at 00:00 — it can wait for daylight. Suppressed when embedded
  // so time-machine scrubbing doesn't pop a modal over the preview.
  useEffect(() => {
    if (embedded || !clock || clock.mode !== 'day' || selections === null) return;
    if (week.tracks.length > 0 && selections[week.week] === undefined) {
      setSettingsOpen(true);
    }
    // Deliberately not keyed on `selections`: dismissing the sheet without
    // picking shouldn't re-open it until the next visit (or the next week).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded, clock === null, clock?.mode, selections === null, week.week]);

  // The ground follows the clock (night 20:00–08:00) unless overridden.
  useEffect(() => {
    if (!clock) return;
    const night =
      themePref === 'night' ||
      (themePref === 'auto' && isNightGround(clock.minutes));
    document.documentElement.setAttribute('data-hg', night ? 'night' : 'day');
  }, [clock, themePref]);

  // Offline after one load — camp Wi-Fi is a rumor.
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }
  }, []);

  const trackIds = useMemo(
    () => selectedTrackIds(week, selection),
    [week, selection]
  );

  // Once the last of today's classes for the picked tracks has ended, jump
  // to Tonight even if the clock hasn't crossed the 19:10 day/night line yet
  // — a day with an early last class shouldn't leave you staring at "nothing
  // on right now" until the fixed cutoff.
  const classesDoneForToday = useMemo(() => {
    if (!clock || clock.mode !== 'day' || trackIds.length === 0) return false;
    const todaysClasses = classesOn(week, trackIds, clock.posterDate);
    if (todaysClasses.length === 0) return false;
    const lastEnd = Math.max(...todaysClasses.map((c) => toPosterMinutes(c.end)));
    return clock.posterMinutes >= lastEnd;
  }, [clock, week, trackIds]);

  // No tracks picked means no classes to show on Today — the program is the
  // more useful default (also covers first-visit, before the track picker
  // has been dismissed). Same on a class-free day like Wednesday: the
  // day's activities live in the daily program now, not the class view.
  const autoView: View =
    trackIds.length === 0 ||
    clock?.mode === 'night' ||
    classesDoneForToday ||
    (clock ? isClassFreeDay(week, clock.posterDate) : false)
      ? 'tonight'
      : 'today';

  // Tomorrow's program only earns a tab once its poster has actually been
  // ingested — poster-date arithmetic, not calendar tomorrow (see TIME.md).
  const hasNextDay = useMemo(() => {
    if (!clock) return false;
    return dailyFor(data.dailies, addDays(clock.posterDate, 1)) !== undefined;
  }, [clock, data.dailies]);

  // manualView wins, except when it points at a "next day" tab that no longer
  // exists (poster rolled over, or tomorrow's file went away) — then fall
  // back to autoView instead of rendering a blank tab.
  const view: View =
    manualView && (manualView !== 'nextday' || hasNextDay)
      ? manualView
      : autoView;

  // The nav's live dots: your track's current class, and anything currently
  // running on the daily program (DJ set, taster, daytime special, ...).
  const classesLive = useMemo(() => {
    if (!clock || clock.mode !== 'day' || trackIds.length === 0) return false;
    const classes = classesOn(week, trackIds, clock.posterDate);
    return nowAndNextClass(classes, clock.posterMinutes).current !== undefined;
  }, [clock, week, trackIds]);

  const programLive = useMemo(() => {
    if (!clock) return false;
    const daily = dailyFor(data.dailies, clock.posterDate);
    if (!daily) return false;
    return runningEvents(daily, clock.posterMinutes).length > 0;
  }, [clock, data.dailies]);

  const saveSelection = (s: TrackSelection) => {
    const all = { ...(selections ?? {}), [week.week]: s };
    setSelections(all);
    writeJson(TRACKS_KEY, all);
  };
  const saveTheme = (t: ThemePref) => {
    setThemePref(t);
    if (!embedded) writeJson(THEME_KEY, t);
  };

  // Camp's over — from SHUTDOWN_AT (time.ts) the whole app is the notice.
  // clock is null until mount, so the static build (pre-shutdown) still
  // ships the normal app; the client swaps to the notice once it ticks past.
  if (clock?.shutdown) {
    return <ShutdownNotice embedded={embedded} />;
  }

  return (
    <div className="flex min-h-dvh w-full flex-col">
      <div className="mx-auto flex w-full max-w-xl flex-grow flex-col px-4">
        <header className="relative flex items-start justify-between gap-3 pt-5 pb-4">
          <div>
            <h1 className="hg-display text-xl leading-none">
              {/* Secret trigger: looks exactly like the plain title, no hint
                  it does anything. See PepTalk.tsx. */}
              <button
                type="button"
                onClick={() => setPepTalkOpen(true)}
                aria-label="Herräng Companion"
                style={{
                  font: 'inherit',
                  color: 'inherit',
                  textTransform: 'inherit',
                  letterSpacing: 'inherit',
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  margin: 0,
                  textAlign: 'left',
                  display: 'block',
                  width: '100%',
                }}
              >
                Herräng Companion
              </button>
            </h1>
            <p
              className="hg-time mt-1 text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--hg-soft)' }}
            >
              {/* The real calendar date, not the poster date — during the
                  04:00–08:00 weird hours the poster date is still "yesterday"
                  (it groups the tail of last night's program), but the header
                  is read as "what day is it" and must not look stuck. */}
              {clock ? formatCompactWeekdayDate(clock.dateISO) : ' '}
            </p>
            {clock && week.classes.length > 0 && (
              <p className="mt-0.5 text-[11px]" style={{ color: 'var(--hg-soft)' }}>
                Week {week.week} · Day {campDayNumber(week, clock.posterDate)} of{' '}
                {campDayCount(week)} · ~
                {Math.max(0, campDayNumber(week, clock.posterDate) - 1) * 4}h
                slept, allegedly
              </p>
            )}
          </div>
          <button
            onClick={() => setSettingsOpen(true)}
            className="shrink-0 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-wide whitespace-nowrap"
            style={{ border: '1px solid var(--hg-ink)' }}
          >
            Tracks&thinsp;·&thinsp;⚙
          </button>
          {/* Fan-project honesty, worn as a rubber stamp. Sits in the empty
              lower-right corner — below the Tracks button, clear of the title —
              so the title reads plainly. Decorative and pointer-events: none,
              so nothing here steals a tap from the pep-talk trigger or the
              Tracks button. */}
          <span className="hg-stamp" aria-hidden="true">
            Unofficial
          </span>
        </header>

        <nav
          aria-label="View"
          className={`mb-5 grid gap-2 ${hasNextDay ? 'grid-cols-3' : 'grid-cols-2'}`}
        >
          {(hasNextDay
            ? (['today', 'tonight', 'nextday'] as const)
            : (['today', 'tonight'] as const)
          ).map((v) => {
            // "next day" is a preview of a future poster — nothing there is
            // running now, so it never carries a live dot.
            const live = (v === 'today' && classesLive) || (v === 'tonight' && programLive);
            return (
              <button
                key={v}
                onClick={() => setManualView(v)}
                aria-current={view === v ? 'page' : undefined}
                className="hg-display inline-flex items-center justify-center gap-1.5 rounded-full py-2 text-sm"
                style={
                  view === v
                    ? { background: 'var(--hg-ink)', color: 'var(--hg-ground)' }
                    : { border: '1px solid var(--hg-line)', color: 'var(--hg-ink)' }
                }
              >
                {VIEW_LABELS[v]}
                {live && <LiveDot />}
              </button>
            );
          })}
        </nav>

        <main className="flex-grow">
          {clock === null ? null : view === 'today' ? (
            <TodayView
              data={data}
              week={week}
              clock={clock}
              trackIds={trackIds}
              onPickTracks={() => setSettingsOpen(true)}
              onGoTonight={() => setManualView('tonight')}
            />
          ) : view === 'nextday' ? (
            <TonightView
              data={data}
              clock={clock}
              posterDate={addDays(clock.posterDate, 1)}
              live={false}
            />
          ) : (
            <TonightView data={data} clock={clock} />
          )}
        </main>
      </div>

      <footer
        className="mx-auto mt-10 w-full max-w-3xl px-4 pt-4 pb-8 text-center text-xs"
        style={{ color: 'var(--hg-soft)', borderTop: '1px solid var(--hg-line)' }}
      >
        <p>Unofficially made for a village up north.</p>
        <p className="mt-1">
          Something off?{' '}
          <a
            href="https://github.com/ranveeraggarwal/herrang"
            className="underline"
            target="_blank"
            rel="noopener noreferrer"
          >
            Github
          </a>
          {' · '}
          <a href="mailto:herrang@walagran.com" className="underline">
            Email
          </a>
        </p>
      </footer>

      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        week={week}
        selection={selection}
        onSelection={saveSelection}
        themePref={themePref}
        onTheme={saveTheme}
        trackIds={trackIds}
      />

      {!embedded && <InstallToast />}

      {pepTalkOpen && clock && (
        <PepTalk mode={clock.mode} onClose={() => setPepTalkOpen(false)} />
      )}
      {shimShamOpen && <ShimSham onClose={closeShimSham} />}
    </div>
  );
}
