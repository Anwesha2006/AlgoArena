'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Gate, Player, Loading, useData } from '@/components/player';
import { Button } from '@/components/ui/button';
import { useSession, type Profile } from '@/lib/session';
import Link from 'next/link';
type Friend = { player: Profile; incoming: boolean; accepted: boolean; challenge: string | null };
export default function Friends() {
  const { me, api } = useSession(),
    router = useRouter();
  const { value, error, load } = useData<Friend[]>('/friends', 10000, !!me?.verified);
  const [name, set] = useState(''),
    [state, status] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const add = new URLSearchParams(location.search).get('add');
    if (add) {
      const id = setTimeout(() => set(add), 0);
      return () => clearTimeout(id);
    }
  }, []);
  async function action(username: string, action: string) {
    setBusy(true);
    status('');
    try {
      const res = await api<{ id?: string }>('/friends', { username: username.toLowerCase().trim(), action });
      if (res.id) router.push('/lobby/' + res.id);
      if (action === 'add') set('');
      await load();
    } catch (e) {
      status(e instanceof Error ? e.message : 'Failed');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Gate account>
      <main className="shell page">
        <div className="kicker">
          <i />
          Community
        </div>
        <h1>Friends</h1>
        <form
          className="row mb-5"
          onSubmit={(e) => {
            e.preventDefault();
            void action(name, 'add');
          }}
        >
          <input
            className="entry"
            aria-label="Player username"
            placeholder="Enter username"
            value={name}
            required
            maxLength={24}
            onChange={(e) => set(e.target.value)}
          />
          <Button disabled={busy}>Send request</Button>
        </form>
        {state && (
          <div className="error" role="alert">
            {state}
          </div>
        )}
        {error || !value ? (
          <Loading error={error} />
        ) : !value.length ? (
          <p className="empty">
            No friends or requests yet. Share your username <b>@{me?.username}</b> to connect.
          </p>
        ) : (
          value.map(({ player, incoming, accepted, challenge }) => (
            <section key={player.id} className="spread list-row">
              <Player user={player} link={false} />
              <div className="row">
                {challenge ? (
                  <Button asChild>
                    <Link href={'/lobby/' + challenge}>Open challenge</Link>
                  </Button>
                ) : accepted ? (
                  <Button disabled={busy} onClick={() => action(player.username, 'challenge')}>
                    Challenge
                  </Button>
                ) : incoming ? (
                  <Button disabled={busy} onClick={() => action(player.username, 'accept')}>
                    Accept request
                  </Button>
                ) : (
                  <span className="muted">Pending</span>
                )}
                <Button
                  disabled={busy}
                  variant="outline"
                  onClick={() => {
                    if (!accepted || confirm('Remove ' + player.name + ' from friends?'))
                      void action(player.username, 'remove');
                  }}
                >
                  {accepted ? 'Remove' : incoming ? 'Decline' : 'Cancel request'}
                </Button>
              </div>
            </section>
          ))
        )}
      </main>
    </Gate>
  );
}
