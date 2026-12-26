'use client';
import { SignIn } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useSession, clerkKey } from '@/lib/session';
import { Button } from '@/components/ui/button';
export default function Access({ next }: { next: string }) {
  const { ready, me, guest, error } = useSession();
  const router = useRouter();
  const [busy, busySet] = useState(false),
    [message, set] = useState('');
  useEffect(() => {
    if (ready && me && !me.guest) router.replace(next);
  }, [me, next, ready, router]);
  const join = async () => {
    busySet(true);
    try {
      if (!me) await guest();
      router.replace(next);
    } catch (e) {
      set(e instanceof Error ? e.message : 'Could not connect.');
      busySet(false);
    }
  };
  const casual = /^\/(play|lobby|duel|result|matches)/.test(next) && !next.includes('ranked');
  return (
    <main className="smallpage">
      <div className="kicker">
        <i />
        Player access
      </div>
      <h1>Enter the arena</h1>
      {clerkKey ? (
        <SignIn routing="hash" forceRedirectUrl={next} signUpForceRedirectUrl={next} />
      ) : (
        <p className="notice">
          Account sign-in is unavailable. Ranked play, friends and tournament entry require a verified
          account.
        </p>
      )}
      {(message || error) && (
        <p role="alert" className="error">
          {message || error}
        </p>
      )}
      {casual && (
        <div className="split">
          <Button size="lg" disabled={!ready || busy} onClick={join}>
            {busy ? 'Joining…' : 'Continue as guest'}
            <ArrowRight />
          </Button>
          <p className="muted">
            Play casual duels on this browser for 24 hours. Guest history stays separate from registered
            accounts.
          </p>
        </div>
      )}
    </main>
  );
}
