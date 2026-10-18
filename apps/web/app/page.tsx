'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { GAME_MODE_IDS, GAME_MODES, type Card } from '@pokerverse/shared';
import { Chip } from '@/components/Chips';
import { Logo } from '@/components/Logo';
import { PlayingCard } from '@/components/PlayingCard';
import { ProfileForm } from '@/components/ProfileForm';
import { createGuest, getToken } from '@/lib/client';

const HERO: Card[] = ['Ts', 'Js', 'Qs', 'Ks', 'As'];
const FLOATING = [
  { face: '#dc2626', edge: '#fee2e2', x: '8%', y: '18%', d: 0 },
  { face: '#111827', edge: '#f8c94a', x: '88%', y: '12%', d: 0.6 },
  { face: '#16a34a', edge: '#dcfce7', x: '84%', y: '72%', d: 1.2 },
  { face: '#7c3aed', edge: '#ddd6fe', x: '6%', y: '78%', d: 1.8 },
];

function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/lobby';
}

function Hero() {
  return (
    <div className="relative mx-auto flex h-36 w-full max-w-xs items-end justify-center sm:h-44">
      {HERO.map((c, i) => {
        const mid = (HERO.length - 1) / 2;
        return (
          <motion.div
            key={c}
            className="absolute bottom-0 origin-bottom"
            initial={{ rotate: 0, y: 60, opacity: 0 }}
            animate={{ rotate: (i - mid) * 11, y: Math.abs(i - mid) * 7, x: (i - mid) * 34, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 120, damping: 14, delay: 0.25 + i * 0.09 }}
          >
            <PlayingCard card={c} size="lg" delay={0.4 + i * 0.09} highlight={i === HERO.length - 1} />
          </motion.div>
        );
      })}
    </div>
  );
}

function Home() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (getToken()) router.replace(next);
    else setReady(true);
  }, [router, next]);

  if (!ready) return null;

  return (
    <main className="relative mx-auto flex min-h-[100dvh] max-w-lg flex-col justify-center gap-6 overflow-hidden px-5 py-10">
      {FLOATING.map((f, i) => (
        <motion.div
          key={i}
          className="pointer-events-none absolute opacity-60"
          style={{ left: f.x, top: f.y }}
          animate={{ y: [0, -14, 0], rotate: [0, 20, 0] }}
          transition={{ duration: 5, repeat: Infinity, delay: f.d, ease: 'easeInOut' }}
        >
          <Chip face={f.face} edge={f.edge} size={38} />
        </motion.div>
      ))}

      <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col items-center gap-4">
        <Hero />
        <Logo />
        <div className="flex flex-wrap justify-center gap-2">
          {GAME_MODE_IDS.map((id) => (
            <span key={id} className="rounded-full border border-gold-400/30 bg-gold-400/10 px-3 py-1 text-xs font-bold text-gold-200">
              {GAME_MODES[id].icon} {GAME_MODES[id].name}
            </span>
          ))}
        </div>
        <p className="text-center text-white/60">Real-time poker with your friends, anywhere. Free play chips only.</p>
      </motion.div>

      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="panel p-6">
        <ProfileForm
          submitLabel="Play as Guest"
          onSubmit={async (nickname, avatar) => {
            await createGuest(nickname, avatar);
            router.replace(next);
          }}
        />
        <p className="mt-4 text-center text-xs text-white/40">
          You start with 10,000 chips. Your guest account lives in this browser.
        </p>
      </motion.div>
    </main>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Home />
    </Suspense>
  );
}
