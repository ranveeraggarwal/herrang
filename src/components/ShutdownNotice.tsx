// The last poster. Once time.ts says we're past SHUTDOWN_AT, this replaces
// the entire app — no nav, no tabs, no footer. Camp's over.

import Link from 'next/link';

export function ShutdownNotice({ embedded = false }: { embedded?: boolean }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col items-start justify-center px-4 pb-16">
      <h1 className="hg-display text-[clamp(1.7rem,7.5vw,2.6rem)]">
        Thank you for using the unofficial Herräng Companion.
      </h1>

      <div className="mt-5 space-y-4 text-sm" style={{ color: 'var(--hg-soft)' }}>
        <p>
          And thank you for your love and appreciation. This project was born
          out of a desire to give back to the camp that has given us so much.
          Code is a form of creative expression, and Herräng is the place
          where creative expressions of all forms are appreciated.
        </p>
        <p>
          For everything official - schedules, changes, announcements - the
          camp&apos;s website, social media and the notice boards around camp
          are the place to look.
        </p>
        <p>
          This was built with a lot of help. Hanna beta-tested it, told everyone 
          she knew about it, and called me mid-social when something needed 
          fixing. There was also a fair amount of AI assistance along the way. If you
          want to peek into what went into it, take a look at{' '}
          <a
            href="https://github.com/ranveeraggarwal/herrang"
            className="underline"
            target="_blank"
            rel="noopener noreferrer"
          >
            github.com/ranveeraggarwal/herrang
          </a>{' '}
          - the code is free, open source, and MIT licensed for anyone to
          use.
        </p>
        <p>See you on the dance floor.</p>
        <p>
          -{' '}
            Ranveer
        </p>
      </div>

      {!embedded && (
        <div
          className="mt-8 w-full pt-6"
          style={{ borderTop: '1px solid var(--hg-line)' }}
        >
          <p className="text-sm" style={{ color: 'var(--hg-soft)' }}>
            Miss it already? Scrub back through all two weeks of 2026 — classes,
            DJs, 2am jams and all.
          </p>
          <Link
            href="/time-machine"
            className="hg-display mt-3 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm"
            style={{
              background: 'var(--hg-ink)',
              color: 'var(--hg-ground)',
            }}
          >
            Time Machine
          </Link>
        </div>
      )}
    </main>
  );
}
