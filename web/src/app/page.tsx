import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Swords, ChevronDown, Link2, Terminal, Trophy, Shuffle } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
            <i /> Live 1v1 coding duels
          </div>
          <h1>
            Outcode your
            <br />
            <em>opponent.</em>
          </h1>
          <p>One problem. Two programmers. Race a friend or a ranked rival to the first correct solution.</p>
          <div className="actions">
            <Button size="lg" asChild>
              <Link href="/play?mode=private">
                <Swords />
                Challenge a friend
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link href="/play?mode=casual">
                <Shuffle />
                Find a match
              </Link>
            </Button>
          </div>
        </div>
        <div className="keyart">
          <Image
            src="/rivals.png"
            alt="Two headset-wearing competitors face off in cyan and violet"
            width={1536}
            height={1024}
            priority
            sizes="(max-width: 800px) 100vw, 62vw"
          />
        </div>
      </section>
      <section className="shell steps" aria-label="How to play">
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
