'use client';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Menu, X, ChevronDown, Swords } from 'lucide-react';
import { useSession } from '@/lib/session';
import { RankBadge } from './Insignia';
import { Button } from './ui/button';
const links = [
  ['Home', '/'],
  ['Play', '/play'],
  ['Leaderboard', '/leaderboard'],
  ['Tournaments', '/events'],
  ['Friends', '/friends'],
];
export default function Navigation() {
  const path = usePathname();
  const { me, logout } = useSession();
  const [open, set] = useState(false);
  if (/^\/(duel|lobby|result)\//.test(path)) return null;
  return (
    <header
      className="topnav"
      onKeyDown={(e) => {
        if (e.key === 'Escape') set(false);
      }}
    >
      <div className="shell bar">
        <Link href="/" className="brand" onClick={() => set(false)}>
          <Image src="/mark.svg" alt="" width={36} height={32} />
          AlgoArena
        </Link>
        <nav className="desktop" aria-label="Main">
          {links.map(([name, url]) => (
            <Link
              key={url}
              href={url}
              aria-current={(url === '/' ? path === url : path.startsWith(url)) ? 'page' : undefined}
              onClick={() => set(false)}
            >
              {name}
            </Link>
          ))}
        </nav>
        <div className="nav-actions">
          {me ? (
            <button className="account" onClick={() => set(!open)} aria-expanded={open}>
              <span className="avatar">{me.name[0]}</span>
              <span>{me.name}</span>
              {me.verified && <RankBadge rating={me.rating} />}
              <ChevronDown size={15} />
            </button>
          ) : (
            <>
              <Link className="sign" href="/login">
                Sign in
              </Link>
              <Button asChild size="sm">
                <Link href="/play">
                  <Swords /> Play now
                </Link>
              </Button>
            </>
          )}
          <button
            className="mobile-menu"
            aria-label="Toggle menu"
            aria-expanded={open}
            onClick={() => set(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
        {open && (
          <>
            <button className="veil" aria-label="Close menu" onClick={() => set(false)} />
            <nav className="dropdown" onClick={() => set(false)}>
              {links.map(([name, url]) => (
                <Link className="mobile-item" key={url} href={url}>
                  {name}
                </Link>
              ))}
              {me ? (
                <>
                  <Link href="/matches">Match history</Link>
                  {!me.guest ? (
                    <Link href="/settings">Profile & settings</Link>
                  ) : (
                    <Link href="/login">Sign in to an account</Link>
                  )}
                  {me.admin && <Link href="/admin">Administration</Link>}
                  <button onClick={() => void logout()}>Sign out</button>
                </>
              ) : (
                <Link href="/login">Sign in</Link>
              )}
            </nav>
          </>
        )}
      </div>
    </header>
  );
}
