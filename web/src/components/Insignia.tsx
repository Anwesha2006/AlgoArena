export type Mode = 'ranked' | 'casual' | 'private';

export function Insignia({ mode }: { mode: Mode }) {
  return (
    <svg className="insignia" aria-hidden="true" viewBox="0 0 120 100" fill="currentColor">
      {mode === 'ranked' ? (
        <>
          <path d="M4 20h25l7 15H16zm112 0H91l-7 15h20zM16 40h22l7 15H28zm88 0H82l-7 15h17zM29 60h17l9 19zm62 0H74l-9 19z" />
          <path d="M60 5 90 17 60 87 30 17z" />
          <path fill="#161618" d="M60 12 82 21 60 71 38 21Z" />
          <path d="m60 18 5 10 11 1-8 8 2 11-10-6-10 6 2-11-8-8 11-1Z" />
        </>
      ) : mode === 'casual' ? (
        <>
          <path d="M59 9h30L61 42h25L34 96l17-40H29Z" />
          <path d="M50 13 21 56h-9zm15 65 29-36h13zm-23-4-20-8h23zM85 25l19 8H78Z" />
        </>
      ) : (
        <>
          {[1, -1].map((side) => (
            <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
              <path
                d="m21 9 20 6 42 46-10 10-46-42zm42 64 24-23 6 5-24 24zm16 0 8-8 15 15-8 8Z"
                stroke="#18181b"
                strokeWidth="2"
              />
              <path d="m30 19 46 43-3 2Z" fill="#18181b" />
            </g>
          ))}
        </>
      )}
    </svg>
  );
}

export function RankBadge({ rating }: { rating: number }) {
  return (
    <span className="rank-badge" title={rating + ' Elo'}>
      <Insignia mode="ranked" />
      {rating} <small>ELO</small>
    </span>
  );
}
