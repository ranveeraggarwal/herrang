'use client';

// Herräng Time Machine — scrub across all 14 poster days of camp 2026 and
// watch the actual app (embedded via same-origin iframe) live through classes,
// live bands, midnight week flips, weird hours, and lights out.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  DEFAULT_TIME_MACHINE_AT,
  DEFAULT_TIME_MACHINE_OFFSET,
  TIME_MACHINE_DAYS,
  TIME_MACHINE_MILESTONES,
  TIME_MACHINE_STEP_MINUTES,
  TIME_MACHINE_TOTAL_MINUTES,
  clampOffset,
  formatDisplayDateTime,
  localDateTimeToOffset,
  offsetToLocalDateTime,
  type TimeMachinePhase,
} from '@/lib/herrang/timeMachine';

const PLAY_STEP_MINUTES = 15;
const PLAY_INTERVAL_MS = 180;
const HOUR_MINUTES = 60;
const URL_SYNC_DEBOUNCE_MS = 250;

function phaseBadgeStyle(phase: TimeMachinePhase): {
  background: string;
  color: string;
} {
  switch (phase) {
    case 'day':
      return { background: 'var(--hg-taster)', color: 'var(--hg-on-block)' };
    case 'night':
      return { background: 'var(--hg-show)', color: 'var(--hg-on-block)' };
    case 'weird':
      return { background: 'var(--hg-social)', color: 'var(--hg-on-block)' };
    case 'shutdown':
      return { background: 'var(--hg-special)', color: 'var(--hg-on-special)' };
  }
}

function phaseDotColor(phase: TimeMachinePhase): string {
  switch (phase) {
    case 'day':
      return 'var(--hg-taster)';
    case 'night':
      return 'var(--hg-show)';
    case 'weird':
      return 'var(--hg-social)';
    case 'shutdown':
      return 'var(--hg-special)';
  }
}

export function TimeMachine() {
  const [offset, setOffset] = useState<number>(DEFAULT_TIME_MACHINE_OFFSET);
  const [iframeSrc, setIframeSrc] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const mountedRef = useRef(false);
  const iframeReadyRef = useRef(false);
  const offsetRef = useRef<number>(DEFAULT_TIME_MACHINE_OFFSET);
  const latestAtRef = useRef<string>(DEFAULT_TIME_MACHINE_AT);
  const pendingResetViewRef = useRef(false);

  const display = useMemo(() => formatDisplayDateTime(offset), [offset]);
  offsetRef.current = offset;
  latestAtRef.current = display.at;

  const postTime = useCallback((at: string, resetView?: boolean) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const payload = resetView
      ? { type: 'herrang:set-time', at, resetView: true }
      : { type: 'herrang:set-time', at };
    win.postMessage(payload, window.location.origin);
  }, []);

  // Initialize from ?at=YYYY-MM-DDTHH:MM once on mount, then lock iframe src
  // so scrubbing drives the embedded app exclusively via postMessage.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawAt = params.get('at');
    const parsed = rawAt ? localDateTimeToOffset(rawAt) : null;
    const initialOffset = parsed ?? DEFAULT_TIME_MACHINE_OFFSET;
    const initialAt = offsetToLocalDateTime(initialOffset);

    offsetRef.current = initialOffset;
    latestAtRef.current = initialAt;
    setOffset(initialOffset);
    setIframeSrc(`/?at=${encodeURIComponent(initialAt)}&embed=1`);
    mountedRef.current = true;
  }, []);

  // Re-send the latest timestamp as soon as the embedded app announces ready
  // (covers fast user scrubbing before the iframe finishes mounting).
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: unknown } | null;
      if (!data || data.type !== 'herrang:ready') return;
      iframeReadyRef.current = true;
      const shouldReset = pendingResetViewRef.current;
      pendingResetViewRef.current = false;
      postTime(latestAtRef.current, shouldReset);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [postTime]);

  // Debounced URL sync so dragging the slider doesn't spam browser history.
  useEffect(() => {
    if (!mountedRef.current) return;
    const id = window.setTimeout(() => {
      const url = new URL(window.location.href);
      if (url.searchParams.get('at') === display.at) return;
      url.searchParams.set('at', display.at);
      window.history.replaceState(null, '', `${url.pathname}${url.search}`);
    }, URL_SYNC_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [display.at]);

  // Smooth time-lapse playback: +15 min every ~180ms, auto-pausing at Lights Out.
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      const next = clampOffset(offsetRef.current + PLAY_STEP_MINUTES);
      offsetRef.current = next;
      const nextAt = offsetToLocalDateTime(next);
      latestAtRef.current = nextAt;
      setOffset(next);
      postTime(nextAt);
      if (next >= TIME_MACHINE_TOTAL_MINUTES) {
        setPlaying(false);
      }
    }, PLAY_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [playing, postTime]);

  const jumpTo = useCallback(
    (nextOffset: number, options?: { resetView?: boolean; keepPlaying?: boolean }) => {
      const clamped = clampOffset(nextOffset);
      const nextAt = offsetToLocalDateTime(clamped);
      if (!options?.keepPlaying) setPlaying(false);
      if (options?.resetView && !iframeReadyRef.current) {
        pendingResetViewRef.current = true;
      }
      offsetRef.current = clamped;
      latestAtRef.current = nextAt;
      setOffset(clamped);
      postTime(nextAt, options?.resetView);
    },
    [postTime]
  );

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (offset >= TIME_MACHINE_TOTAL_MINUTES) {
      jumpTo(0, { keepPlaying: true });
    }
    setPlaying(true);
  };

  // Highlight the milestone we're currently standing on (or within 10 min of).
  const activeMilestoneId = useMemo(() => {
    let bestId: string | null = null;
    let bestDiff = Infinity;
    for (const m of TIME_MACHINE_MILESTONES) {
      const diff = Math.abs(m.offsetMinutes - offset);
      if (diff <= 10 && diff < bestDiff) {
        bestDiff = diff;
        bestId = m.id;
      }
    }
    return bestId;
  }, [offset]);

  const badgeStyle = phaseBadgeStyle(display.phase);

  return (
    <div className="flex min-h-dvh w-full flex-col">
      <div className="mx-auto flex w-full max-w-xl flex-grow flex-col px-4 pb-8">
        {/* Top bar */}
        <header className="pt-5 pb-4">
          <div className="flex items-center justify-between gap-3">
            <Link
              href="/"
              className="text-xs font-bold uppercase tracking-wider underline-offset-4 hover:underline"
              style={{ color: 'var(--hg-soft)' }}
            >
              ← Back
            </Link>
            <Link
              href={`/?at=${encodeURIComponent(display.at)}`}
              className="hg-time text-xs font-bold uppercase tracking-wider underline-offset-4 hover:underline"
              style={{ color: 'var(--hg-soft)' }}
            >
              Open full page ↗
            </Link>
          </div>

          <h1 className="hg-display mt-2 text-[clamp(1.6rem,7vw,2.2rem)]">
            Time Machine
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--hg-soft)' }}>
            All 14 days of camp 2026, without the 4am walk back to your tent.
          </p>
        </header>

        {/* Controls card */}
        <section
          aria-label="Timeline controls"
          className="p-4"
          style={{
            background: 'var(--hg-card)',
            border: '1px solid var(--hg-line)',
            borderRadius: 'var(--hg-radius)',
          }}
        >
          {/* Current simulated timestamp + week/phase badges */}
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2.5">
              <span className="hg-display hg-time text-2xl sm:text-3xl">
                {display.time}
              </span>
              <span className="hg-time text-sm font-semibold">
                {display.dayDate}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <span
                className="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider whitespace-nowrap"
                style={{
                  border: '1px solid var(--hg-line)',
                  background: 'var(--hg-ground)',
                  color: 'var(--hg-ink)',
                }}
              >
                {display.weekLabel}
              </span>
              <span
                className="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider whitespace-nowrap"
                style={badgeStyle}
              >
                {display.phaseLabel}
              </span>
            </div>
          </div>

          {/* Full-range scrubber */}
          <div className="mt-3">
            <label htmlFor="hg-time-scrubber" className="sr-only">
              Camp timeline (11 July 08:00 to 25 July 08:00)
            </label>
            <input
              id="hg-time-scrubber"
              type="range"
              min={0}
              max={TIME_MACHINE_TOTAL_MINUTES}
              step={TIME_MACHINE_STEP_MINUTES}
              value={offset}
              onChange={(e) => jumpTo(Number(e.target.value))}
              className="block h-7 w-full cursor-pointer accent-[var(--hg-ink)]"
            />

            {/* Day ticks: 15 marks for Sat 11 Jul .. Sat 25 Jul */}
            <div
              aria-hidden
              className="mt-0.5 flex items-end justify-between px-1"
            >
              {TIME_MACHINE_DAYS.map((day, idx) => {
                const isBoundary = idx === 0 || idx === 7 || idx === 14;
                return (
                  <span
                    key={day.dateISO}
                    style={{
                      width: isBoundary ? 2 : 1,
                      height: isBoundary ? 8 : 4,
                      background: isBoundary ? 'var(--hg-ink)' : 'var(--hg-line)',
                    }}
                  />
                );
              })}
            </div>
            <div
              className="hg-time mt-1 flex items-center justify-between text-[11px]"
              style={{ color: 'var(--hg-soft)' }}
            >
              <span>Sat 11 · W2</span>
              <span>Sat 18 · W3</span>
              <span>Sat 25</span>
            </div>
          </div>

          {/* Step & playback buttons */}
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => jumpTo(offset - HOUR_MINUTES)}
              disabled={offset <= 0}
              className="hg-display hg-time cursor-pointer px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-40"
              style={{
                border: '1px solid var(--hg-line)',
                background: 'var(--hg-ground)',
                color: 'var(--hg-ink)',
                borderRadius: 'var(--hg-radius)',
              }}
            >
              −1h
            </button>

            <button
              type="button"
              onClick={togglePlay}
              className="hg-display flex-1 cursor-pointer px-4 py-2 text-xs"
              style={{
                background: playing ? 'var(--hg-dj)' : 'var(--hg-ink)',
                color: playing ? 'var(--hg-on-block)' : 'var(--hg-ground)',
                borderRadius: 'var(--hg-radius)',
              }}
            >
              {playing
                ? 'Pause'
                : offset >= TIME_MACHINE_TOTAL_MINUTES
                  ? 'Replay from Sat 11'
                  : 'Play'}
            </button>

            <button
              type="button"
              onClick={() => jumpTo(offset + HOUR_MINUTES)}
              disabled={offset >= TIME_MACHINE_TOTAL_MINUTES}
              className="hg-display hg-time cursor-pointer px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-40"
              style={{
                border: '1px solid var(--hg-line)',
                background: 'var(--hg-ground)',
                color: 'var(--hg-ink)',
                borderRadius: 'var(--hg-radius)',
              }}
            >
              +1h
            </button>
          </div>

          {/* Curated real camp milestones */}
          <div className="mt-3">
            <div
              className="mb-1.5 text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--hg-soft)' }}
            >
              Jump to a moment
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
              {TIME_MACHINE_MILESTONES.map((m) => {
                const active = m.id === activeMilestoneId;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => jumpTo(m.offsetMinutes, { resetView: true })}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap"
                    style={
                      active
                        ? {
                            background: 'var(--hg-ink)',
                            color: 'var(--hg-ground)',
                            border: '1px solid var(--hg-ink)',
                          }
                        : {
                            background: 'var(--hg-ground)',
                            color: 'var(--hg-ink)',
                            border: '1px solid var(--hg-line)',
                          }
                    }
                  >
                    <span
                      aria-hidden
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ background: phaseDotColor(m.phase) }}
                    />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Embedded app frame */}
        <section
          aria-label="Herräng Companion preview"
          className="mt-4 flex-1 overflow-hidden"
          style={{
            border: '1px solid var(--hg-line)',
            borderRadius: 'var(--hg-radius)',
            background: 'var(--hg-card)',
          }}
        >
          {iframeSrc ? (
            <iframe
              ref={iframeRef}
              title="Herräng Companion at selected time"
              src={iframeSrc}
              className="block h-[72dvh] min-h-[640px] w-full border-0"
            />
          ) : (
            <div
              className="flex h-[72dvh] min-h-[640px] w-full items-center justify-center text-xs uppercase tracking-wider"
              style={{ color: 'var(--hg-soft)' }}
            >
              Setting the clock…
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
