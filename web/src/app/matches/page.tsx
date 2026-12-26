'use client';
import { Gate, Loading, useData } from '@/components/player';
import { useSession, type Profile } from '@/lib/session';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { useState } from 'react';
type History = {
  items: {
    id: string;
    mode: string;
    opponent: Profile;
    at: string;
    title: string;
    solveMs: number | null;
    outcome: string;
    delta?: number;
  }[];
  next: string | null;
};
export default function Matches() {
  return (
    <Gate>
      <List />
    </Gate>
  );
}
function List() {
  const { me } = useSession(),
    [cursor, set] = useState('');
  const { value, error } = useData<History>('/history' + (cursor ? '?cursor=' + cursor : ''));
  return (
    <main className="shell page">
      <div className="kicker">
        <i />@{me?.username}
      </div>
      <h1>Match history</h1>
      {!value || error ? (
        <Loading error={error} />
      ) : value.items.length ? (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  {['Result', 'Opponent', 'Problem', 'Mode', 'Played', 'ELO'].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {value.items.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <Link className="textlink" href={'/result/' + m.id}>
                        {m.outcome} →
                      </Link>
                    </td>
                    <td>{m.opponent.name}</td>
                    <td>{m.title}</td>
                    <td className="capitalize">{m.mode}</td>
                    <td>{new Date(m.at).toLocaleString()}</td>
                    <td>{m.delta === undefined ? '—' : (m.delta > 0 ? '+' : '') + m.delta}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            {cursor && (
              <Button variant="ghost" onClick={() => set('')}>
                Latest
              </Button>
            )}
            {value.next && (
              <Button variant="outline" onClick={() => set(value.next!)}>
                Older matches
              </Button>
            )}
          </div>
        </>
      ) : (
        <p className="empty">No duels completed yet. Your results and verdicts will appear here.</p>
      )}
      <Link className="textlink mt-5" href="/play">
        Start a duel →
      </Link>
    </main>
  );
}
