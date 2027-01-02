'use client';
import { use } from 'react';
import { Loading, useData } from '@/components/player';
import { type Profile, useSession } from '@/lib/session';
import { RankBadge } from '@/components/Insignia';
import Link from 'next/link';
export default function ProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = use(params);
  const { me } = useSession();
  const { value: u, error } = useData<Profile & { wins: number; played: number }>(
    '/profiles/' + encodeURIComponent(username),
  );
  return (
    <main className="shell page">
      <div className="kicker">
        <i />
        Player profile
      </div>
      {!u ? (
        <Loading error={error} />
      ) : (
        <>
          <h1>{u.name}</h1>
          <p className="muted">
            @{u.username} {u.college && ' · ' + u.college}
          </p>
          <div className="summary">
            <RankBadge rating={u.rating} />
            {[
              [u.games, 'Ranked games'],
              [u.played, 'Total duels'],
              [u.wins, 'Wins'],
            ].map(([v, label]) => (
              <div key={label} className="muted">
                <b>{v}</b>
                {label}
              </div>
            ))}
          </div>
          {me?.id === u.id ? (
            <Link className="textlink" href="/settings">
              Edit profile
            </Link>
          ) : (
            <Link className="textlink" href={'/friends?add=' + u.username}>
              Add as friend →
            </Link>
          )}
        </>
      )}
    </main>
  );
}
