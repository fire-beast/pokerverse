'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { Logo } from '@/components/Logo';
import { ProfileForm } from '@/components/ProfileForm';
import { createGuest, getToken } from '@/lib/client';

function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/lobby';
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
    <main className="mx-auto flex min-h-[100dvh] max-w-lg flex-col justify-center gap-8 px-5 py-10">
      <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
        <Logo />
        <p className="mt-3 text-center text-white/60">Texas Hold&apos;em with your friends, anywhere. Free play chips only.</p>
      </motion.div>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="glass rounded-3xl p-6"
      >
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
