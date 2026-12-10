// Herräng Time Machine — scrub through all 14 days of camp 2026.

import type { Metadata } from 'next';
import { TimeMachine } from '@/components/TimeMachine';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: 'Time Machine — A Day in Herräng',
  description:
    'Scrub through all 14 days of Herräng 2026 — classes, live bands, weird hours, and lights out.',
};

export default function TimeMachinePage() {
  return <TimeMachine />;
}
