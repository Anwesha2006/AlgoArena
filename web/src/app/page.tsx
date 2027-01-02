import Link from 'next/link';
import Versus from '@/components/Versus';
import { Insignia } from '@/components/Insignia';
import { ArrowRight, Swords, ChevronDown, Link2, Terminal, Trophy, UserRoundPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
const modes = [
  ['ranked', 'Ranked duel', 'Climb the Elo ladder.'],
  ['casual', 'Quick match', 'Play an unrated opponent.'],
  ['private', 'Private duel', 'Set the rules with a friend.'],
] as const;
const steps = [
  [
    Link2,
    'Choose your rival',
    'Send a private link or join the queue. Both players confirm before the clock starts.',
  ],
  [
    Terminal,
    'Solve the same problem',
    'Write Python or C++ in the browser. Try the samples, then submit against hidden tests.',
  ],
  [
    Trophy,
    'Beat the clock',
    'The first correct submission wins. Review your verdicts together or go straight to a rematch.',
  ],
] as const;
const questions = [
  [
    'What decides a close finish?',
    'The server records the order it receives submissions. An earlier correct answer wins even if the judge finishes it later. Network latency can affect receipt order. If time runs out with no correct answer, the duel is a draw.',
  ],
  [
    'Which matches affect my rating?',
    'Only ranked duels between verified accounts change ELO. Private rooms, friendly rematches, casual matches and tournaments leave your rating alone.',
  ],
  [
    'What can my opponent see?',
    'They see your name, connection, attempt count and judging status. Your code, output and custom input stay private. A dropped connection does not stop the clock. Reopen the room using the same account or guest session.',
  ],
  [
    'How is my code handled?',
    'Runs go to a separate Judge0 service. We keep submitted source and run output for up to 30 days. Feedback is optional and shares your latest submission and verdict history with Gemini. Never paste secrets into your editor.',
  ],
  [
    'Can I use outside help?',
    'Play independently. Keep AI, solution searches and outside assistance for after the duel. Report suspicious play from the room or your results.',
  ],
];
export default function Home() {
  return (
    <main className="home">
      <section className="hero shell">
        <div className="intro">
          <div className="kicker">
            <i /> Competitive coding · 1v1
          </div>
          <h1>
            Outcode
            <br />
            your <em>rival.</em>
          </h1>
          <p>
            Two players. One problem. Race head-to-head in Python or C++ and land the first correct solution.
          </p>
          <div className="actions">
            <Button size="lg" asChild>
              <Link href="/play?mode=casual">
                <Swords /> Find a match
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link href="/play?mode=private">
                <UserRoundPlus /> Challenge a friend
              </Link>
            </Button>
          </div>
        </div>
        <Versus />
      </section>
      <section className="shell modes">
        <div className="spread">
          <h2>Game modes</h2>
          <Link href="#how" className="textlink">
            How to play <ChevronDown size={16} />
          </Link>
        </div>
        <div className="mode-list">
          {modes.map(([id, title, description]) => (
            <Link href={'/play?mode=' + id} key={id}>
              <Insignia mode={id} />
              <div>
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
              <ArrowRight size={19} />
            </Link>
          ))}
        </div>
      </section>
      <section className="shell steps" id="how" aria-label="How to play">
        {steps.map(([Icon, title, desc], i) => (
          <article key={title}>
            <div className="stephead">
              <Icon size={22} />
              <span>0{i + 1}</span>
            </div>
            <h2>{title}</h2>
            <p>{desc}</p>
          </article>
        ))}
      </section>
      <section className="shell rules">
        <div>
          <span className="kicker">Field guide</span>
          <h2>Rules of play</h2>
          <Link className="textlink" href="/play">
            Start a duel <ArrowRight size={15} />
          </Link>
        </div>
        <div>
          {questions.map(([title, desc]) => (
            <details key={title}>
              <summary>
                {title}
                <ChevronDown size={18} />
              </summary>
              <p>{desc}</p>
            </details>
          ))}
        </div>
      </section>
      <footer className="shell">
        AlgoArena <span>Don’t just practice. Compete.</span>
      </footer>
    </main>
  );
}
