import type { Metadata } from 'next';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';
import './globals.css';
import './inside.css';
import { SessionProvider } from '@/lib/session';
import Navigation from '@/components/Navigation';
export const metadata: Metadata = {
  title: 'AlgoArena — Live coding duels',
  description: 'Challenge a friend to a timed algorithm duel in Python or C++.',
  icons: { icon: '/mark.svg' },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SessionProvider>
          <Navigation />
          {children}
        </SessionProvider>
      </body>
    </html>
  );
}
