'use client';
import { useState } from 'react';
import { Loading, Player, useData } from '@/components/player';
import type { Profile } from '@/lib/session';
import { RankBadge } from '@/components/Insignia';
import Link from 'next/link';
type Rankings = {
  players: Profile[];
  colleges: { name: string; count: number; top: Profile[]; score: number | null }[];
};
function Ladder({ players }: { players: Profile[] }) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            {['Rank', 'Player', 'College', 'Ranked games', 'ELO'].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {players.map((u, i) => (
            <tr key={u.id}>
              <td>{i + 1}</td>
              <td>
                <Player user={u} />
              </td>
              <td>{u.college || '—'}</td>
              <td>{u.games}</td>
              <td>
                <RankBadge rating={u.rating} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export default function RankingsPage() {
  const [campus, set] = useState(false);
  const { value, error } = useData<Rankings>('/leaderboards', 20000);
  return (
    <main className="shell page">
      <div className="kicker">
        <i />
        Ranked play
      </div>
      <h1>Leaderboard</h1>
      <div className="spread">
        <div className="switch">
          {['Global', 'Colleges'].map((item, i) => (
            <button key={item} aria-pressed={campus === !!i} onClick={() => set(!!i)}>
              {item}
            </button>
          ))}
        </div>
        <Link className="textlink" href="/play?mode=ranked">
          Play ranked →
        </Link>
      </div>
      <p className="muted mt-5">
        {campus
          ? 'A college score is the mean ELO of its top 10 verified players with at least 10 ranked games each. Only public profiles count.'
          : 'Top 100 public players with a ranked result. Everyone starts at 1,200 ELO. Ratings are provisional for the first 20 ranked games.'}
      </p>
      {error || !value ? (
        <Loading error={error} />
      ) : campus ? (
        value.colleges.length ? (
          value.colleges.map((c, i) => (
            <details className="list-row" key={c.name}>
              <summary className="spread">
                <span>
                  {c.score !== null ? '#' + (i + 1) + ' · ' : ''}
                  {c.name} <span className="muted"> · {c.count} verified</span>
                </span>
                <b>{c.score ?? 'Unranked'}</b>
              </summary>
              {c.top.length ? (
                <Ladder players={c.top} />
              ) : (
                <p className="muted mt-3">No eligible competitors yet.</p>
              )}
            </details>
          ))
        ) : (
          <p className="empty">
            Colleges appear here when a player verifies a recognized institutional email.
          </p>
        )
      ) : value.players.length ? (
        <Ladder players={value.players} />
      ) : (
        <p className="empty">
          No ranked results yet. The first completed ranked duel will open the standings.
        </p>
      )}
    </main>
  );
}
