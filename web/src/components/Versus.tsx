// Two team marks, facing inward. The same silhouettes identify each seat in the arena.
export function Helmet({ away = false }: { away?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 300 310" className={away ? 'helmet away' : 'helmet'}>
      {away ? (
        <g fill="currentColor">
          {/* Swept crest, segmented neck guard and visor */}
          <path d="M52 123 71 78 118 43 177 32 233 54 269 97 276 142 187 113 144 132Z" />
          <path fill="#ae3610" d="m179 42 51 19 31 38-80-29-52 15zm80 65 11 27-71-23 17-16Z" />
          <path fill="#121214" d="m68 108 73-48 54-6-52 15-36 38 57-26 68 7-77 8-23 33z" />
          <path d="m184 129 101 33 9 27-65-19 53 27 10 31-67-30 51 37 11 34-89-49-24-63Z" />
          <path fill="#b33a10" d="m207 155 62 18-45-8zm9 26 55 31-50-22zm4 31 49 40-45-27Z" />
          <path
            d="M117 147 29 126 6 98l77 15-29-27-16-61 58 65 46 31L277 6l-34 68-91 75Z"
            stroke="#101012"
            strokeWidth="7"
          />
          <path fill="#ff9a5d" d="M52 51 92 98l33 20-38-15zm100 74L259 27 155 137z" />
          <path d="m152 157 28-12 17 54-33 45-22-17 14-44-29 17-8-15 24-10Z" />
          <path d="m76 148 52 13-30 8-15-4Z" fill="#fff" />
          <path d="m67 150 12 26 30 7 11 22 30 6-18 30-8 38-32 20-32-22-5-32-17-15 11-14-9-9 7-24Z" />
          <path
            fill="#101012"
            d="m77 192 22-4 11 22 28 5-20 6-23-18-29 3zm-28 36 20-12 31 4 24 12-10 35-18 15-28-16-5-28Z"
          />
          <path d="m62 227 15 1 7 18 3-18 10 1 3 15 6-13 11 3-16 26-27-12zm13 31 22 9-2 7Z" />
          <path fill="#101012" d="m69 174-12 23 22-9-14 15-16-1 3-15Z" />
          <path d="m151 250 49-34 19 29-82 45z" />
          <path fill="#b33a10" d="m150 271 50-40 10 12Z" />
        </g>
      ) : (
        <g fill="currentColor">
          {/* Angular closed helm with a split cheek guard */}
          <path d="M19 125 31 77 78 32 144 12 205 26 244 60 262 96 268 125 226 115 164 123 117 150Z" />
          <path fill="#939498" d="m26 120 18-42 42-37 61-19 50 10-69 12-44 37-10 25 44-22-34 44z" />
          <path
            fill="#141416"
            d="M10 103 108 129l78-57 63 1-63 11-65 60-56-15zm29-35 69-31-44 30 49-17-51 48zM185 26l43 36-31-5-43-36Z"
          />
          <path fill="#939498" d="m155 119 37-29 53-10 12 23-44-6z" />
          <path d="m16 130 99 30 58-32 57-6 61 19-25 9-70-4-61 26 69 19-84 9-58-17z" />
          <path fill="#949599" d="m24 138 93 29 44-24-38 35 24 9-49-8Z" />
          <path fill="#ff601c" d="m169 165 81-8-14 13-28 6Z" />
          <path d="m257 160 19 47-32 15-6 54-30 18 6-112 23-1z" />
          <path fill="#97989b" d="m250 186 14 17-24 10-9 59-12 7 3-84Z" />
          <path d="M15 157 71 199l61 14 71-15-11 99-84-39-51-48 59 25-59-38Z" />
          <path fill="#97989b" d="m115 244 70-31-2 70-44-21 30-6-43-2z" />
          <path fill="#121214" d="m159 251 36-34-3 14zm-17-7 48-33-28 9Z" />
          <path d="m68 241 57 35-88-19 24-29zM8 196l36 15-22 17Z" />
        </g>
      )}
    </svg>
  );
}

export default function Versus() {
  return (
    <div className="versus" aria-hidden="true">
      <svg className="speed" viewBox="0 0 740 500" fill="none">
        <defs>
          <pattern id="screen-dots" width="7" height="7" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.3" fill="#707074" />
          </pattern>
        </defs>
        <path fill="#212124" d="M0 368 287 56h100L151 414H36l186-214zm406 68L656 83h79L496 436z" />
        <path fill="url(#screen-dots)" d="M18 339 255 86h166l-89 121-136 148zm394-27L568 57h138L502 363Z" />
        <path
          stroke="#414145"
          d="M58 226 213 65h137L123 442m306-346-202 340H92m275-27h219l141-185M458 55h240L502 360"
        />
        <path
          fill="#ff601c"
          d="m486 4-151 212 34-3-122 284 155-241-34 8zM64 299l-50 56 14-5zm539 112 98-134-77 94z"
        />
        <path
          stroke="#ff601c"
          strokeWidth="2"
          d="M84 138h16m-8-8v16m574 192h16m-8-8v16M295 426l39-73m78-220 24-61"
        />
      </svg>
      <Helmet />
      <Helmet away />
      <b>VS</b>
    </div>
  );
}
