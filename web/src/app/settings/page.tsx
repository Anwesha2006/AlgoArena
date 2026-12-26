'use client';
import { Gate } from '@/components/player';
import { useSession } from '@/lib/session';
import { Button } from '@/components/ui/button';
import { useState } from 'react';
import Link from 'next/link';
export default function Settings() {
  const { me, api, reload } = useSession(),
    [message, set] = useState(''),
    [busy, setBusy] = useState(false);
  return (
    <Gate account>
      {me && (
        <main className="smallpage">
          <div className="kicker">
            <i />
            Settings
          </div>
          <h1>Your profile</h1>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setBusy(true);
              set('');
              try {
                await api('/me', { ...Object.fromEntries(f), visible: f.has('visible') }, 'PATCH');
                await reload();
                set('Profile saved.');
              } catch (e) {
                set(e instanceof Error ? e.message : 'Unable to save.');
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="field">
              Display name
              <input name="name" required minLength={2} maxLength={32} defaultValue={me.name} />
            </label>
            <label className="field">
              Username
              <input name="username" pattern="[a-z][a-z0-9_]{2,23}" required defaultValue={me.username} />
              <small className="muted">
                3–24 lowercase letters, digits or underscores. Start with a letter.
              </small>
            </label>
            <label className="field">
              Default language
              <select name="language" defaultValue={me.language}>
                <option value="python">Python 3</option>
                <option value="cpp">C++</option>
              </select>
            </label>
            <label className="row mb-5 text-sm">
              <input type="checkbox" name="visible" defaultChecked={me.visible} />
              Show my public profile and leaderboard position
            </label>
            <p className="muted mb-5">
              College · {me.college || 'No recognized institution on your verified primary email.'}
            </p>
            <div className="row">
              <Button disabled={busy}>Save changes</Button>
              {me.visible && (
                <Link className="textlink" href={'/profile/' + me.username}>
                  View profile
                </Link>
              )}
            </div>
            <p className="muted mt-4" role="status">
              {message}
            </p>
          </form>
        </main>
      )}
    </Gate>
  );
}
