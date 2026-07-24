// The last poster. Once time.ts says we're past SHUTDOWN_AT, this replaces
// the entire app — no nav, no tabs, no footer. Camp's over.

export function ShutdownNotice() {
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
          For everything official — schedules, changes, announcements — the
          camp&apos;s website, social media and the notice boards around camp
          are the place to look.
        </p>
        <p>
          This was built with a lot of help: friends who beta-tested it,
          called mid-social for a correction, and told everyone they knew
          about it, and a fair amount of AI assistance along the way. If you
          want to peek into what went into it, take a look at{' '}
          <a
            href="https://github.com/ranveeraggarwal/herrang"
            className="underline"
            target="_blank"
            rel="noopener noreferrer"
          >
            github.com/ranveeraggarwal/herrang
          </a>{' '}
          — the code is free, open source, and MIT licensed for anyone to
          use.
        </p>
        <p>See you on the dance floor.</p>
        <p>
          —{' '}
          <a href="mailto:ranveer@walagran.com" className="underline">
            Ranveer
          </a>
        </p>
      </div>
    </main>
  );
}
