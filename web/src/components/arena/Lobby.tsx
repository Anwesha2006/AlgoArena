import { useState } from 'react';
import { ArrowLeft, Check, Clock3, Flag, Link2, LockKeyhole, Swords } from 'lucide-react';
import { Helmet } from '../Versus';
import { RankBadge } from '../Insignia';
import type { Player } from '@/lib/api';
import type { RoomProps } from './Room';
import { Brand, CopyText, Modal, seconds, Signal } from './UI';
import s from './Arena.module.css';

function Seat({
  player,
  self,
  away,
  ranked,
}: {
  player: Player | null;
  self: boolean;
  away?: boolean;
  ranked: boolean;
}) {
  return (
    <div className={s.seat}>
      <div className={player ? s.crest : s.openSeat}>
        <Helmet away={away} />
      </div>
      <div>
        <div className={s.name}>
          {player?.name || 'Open seat'} {self && <span>You</span>}
        </div>
        {ranked && player && <RankBadge rating={player.rating} />}
        <span className={s.muted}>
          {player ? (player.online ? 'Connected' : 'Offline') : 'Waiting for opponent'}
        </span>
      </div>
      {player && (
        <strong className={player.ready ? s.success : s.muted}>{player.ready ? 'Ready' : 'Not ready'}</strong>
      )}
    </div>
  );
}

export default function Lobby({ match, pending, action, report, online, now }: RoomProps) {
  const [leaving, setLeaving] = useState(false);
  const host = match.meId === match.host.id;
  const me = host ? match.host : match.guest;
  const invite = match.invite && window.location.origin + '/lobby/' + match.invite;
  const privateRoom = match.mode === 'private';
  const showInvite = !!invite && !match.guest && host && privateRoom;
  const remaining = Date.parse(match.expiresAt) - now;
  const editable = privateRoom && host;
  const title = privateRoom
    ? 'Private duel'
    : match.mode === 'ranked'
      ? 'Ranked duel'
      : match.mode === 'tournament'
        ? 'Tournament duel'
        : 'Casual duel';

  return (
    <>
      <header className={s.bar}>
        <Brand />
        <div className={s.actions}>
          <Signal connected={online} />
          {match.guest && (
            <button className={s.icon} aria-label="Report" title="Report" onClick={report}>
              <Flag size={17} />
            </button>
          )}
          <button className={s.secondary} onClick={() => setLeaving(true)}>
            <ArrowLeft size={15} /> Leave
          </button>
        </div>
      </header>
      <div className={s.lobby}>
        <div className={s.label}>
          {privateRoom ? <LockKeyhole size={14} /> : <Swords size={14} />} Duel lobby
        </div>
        <h1 className={s.title}>{title}</h1>
        <p className={s.soft}>Both players get the same problem. The first correct submission wins.</p>
        <div className={s.mobile}>A desktop browser works best for writing code.</div>
        <div className={s.seats}>
          <Seat player={match.host} self={host} ranked={match.mode === 'ranked'} />
          <b aria-hidden="true">VS</b>
          <Seat player={match.guest} self={!host} away ranked={match.mode === 'ranked'} />
        </div>
        {showInvite && (
          <div>
            <div className={s.spread}>
              <label className={s.label} htmlFor="invite">
                <Link2 size={15} /> Invite a friend
              </label>
              <span className={s.expires}>
                {remaining <= 0 ? 'Expired' : 'Expires in ' + seconds(remaining)}
              </span>
            </div>
            <div className={s.row}>
              <input
                readOnly
                className={s.input}
                id="invite"
                value={invite}
                onFocus={(e) => e.target.select()}
              />
              {remaining > 0 && <CopyText label="Copy link" text={invite} />}
            </div>
          </div>
        )}
        <div className={s.options}>
          <div>
            <span className={s.label}>Difficulty</span>
            {editable ? (
              <div className={s.segmented} role="group" aria-label="Difficulty">
                {['easy', 'medium'].map((difficulty) => (
                  <button
                    key={difficulty}
                    disabled={pending}
                    aria-pressed={difficulty === match.difficulty}
                    onClick={() =>
                      difficulty !== match.difficulty &&
                      action('settings', { difficulty, minutes: match.minutes })
                    }
                  >
                    {difficulty}
                  </button>
                ))}
              </div>
            ) : (
              <span className={s.capitalize}>{match.difficulty}</span>
            )}
          </div>
          <div>
            <span className={s.label}>Time limit</span>
            {editable ? (
              <div className={s.segmented} role="group" aria-label="Time limit">
                {[10, 15, 20].map((minutes) => (
                  <button
                    key={minutes}
                    disabled={pending}
                    aria-pressed={minutes === match.minutes}
                    onClick={() =>
                      minutes !== match.minutes &&
                      action('settings', { minutes, difficulty: match.difficulty })
                    }
                  >
                    {minutes} min
                  </button>
                ))}
              </div>
            ) : (
              <span>{match.minutes} min</span>
            )}
          </div>
        </div>
        {editable && <p className={s.muted}>Changing the settings resets readiness for both players.</p>}
        {!showInvite && (
          <div className={s.row}>
            <Clock3 size={15} /> Confirm within {seconds(remaining)}
          </div>
        )}
        {(match.mode === 'casual' || match.mode === 'ranked') && (
          <p className={s.muted}>If you accept and your opponent doesn’t, you’ll return to the queue.</p>
        )}
        {!match.judgeReady && (
          <div role="status" className={s.message}>
            Code judging is unavailable. You can ready up once service resumes.
          </div>
        )}
        <button
          className={me?.ready ? s.secondary : s.primary}
          aria-pressed={!!me?.ready}
          disabled={pending || (!match.judgeReady && !me?.ready) || remaining <= 0}
          onClick={() =>
            action('ready', { ready: !me?.ready, difficulty: match.difficulty, minutes: match.minutes })
          }
        >
          {me?.ready ? (
            <>
              <Check size={18} /> Ready · Undo
            </>
          ) : (
            <>
              <Swords size={18} /> Ready up
            </>
          )}
        </button>
      </div>
      {leaving && (
        <Modal title="Leave this lobby?" close={() => setLeaving(false)}>
          <p>You’ll give up your seat in this duel.</p>
          <div className={s.actions}>
            <button className={s.secondary} onClick={() => setLeaving(false)}>
              Stay
            </button>
            <button
              className={s.danger}
              disabled={pending}
              onClick={() => {
                setLeaving(false);
                void action('leave');
              }}
            >
              Leave lobby
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
