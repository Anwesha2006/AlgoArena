'use client';
import { io } from 'socket.io-client';
export const origin = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
export type Player = {
  id: string;
  username: string;
  name: string;
  rating: number;
  online: boolean;
  ready: boolean;
  progress: string;
  attempts: number;
  delta: number | null;
};
export type Problem = {
  id: string;
  version: number;
  title: string;
  difficulty: 'easy' | 'medium';
  tags: string[];
  statement: string;
  input: string;
  output: string;
  constraints: string[];
  samples: { input: string; output: string }[];
  starter: { python: string; cpp: string };
  cpuSeconds: number;
  memoryKb: number;
};
export type Attempt = {
  id: string;
  kind: 'run' | 'submit';
  language: 'python' | 'cpp';
  verdict: string;
  receivedAt: string;
  sequence: number;
  output: string | null;
  error: string | null;
};
export type Match = {
  id: string;
  version: number;
  serverTime: string;
  status: 'lobby' | 'active' | 'finalizing' | 'completed' | 'cancelled';
  mode: 'private' | 'ranked' | 'casual' | 'tournament';
  difficulty: 'easy' | 'medium';
  minutes: number;
  host: Player;
  guest: Player | null;
  meId: string;
  language: 'python' | 'cpp';
  expiresAt: string;
  startAt: string | null;
  deadlineAt: string | null;
  problem: Problem | null;
  attempts: Attempt[];
  winnerId: string | null;
  reason: string | null;
  solveMs: number | null;
  rematchBy: string | null;
  rematchExpires: string | null;
  rematchId: string | null;
  coachEnabled: boolean;
  judgeReady: boolean;
  invite: string | null;
};
export type Feedback = { strengths: string; improvements: string; complexity: string; nextProblem: string };
export async function request<T>(path: string, body?: unknown, token?: string, method?: string): Promise<T> {
  const r = await fetch(origin + '/v1' + path, {
    signal: AbortSignal.timeout(28000),
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message || 'Could not reach AlgoArena. Try again.');
  return data;
}
export function live(
  id: string,
  getToken: () => Promise<string>,
  refresh: () => void,
  online: (flag: boolean) => void,
) {
  const socket = io(origin, {
    transports: ['websocket'],
    auth: (cb) => {
      void getToken()
        .then((token) => cb({ token, id }))
        .catch(() => cb({ id }));
    },
  });
  socket.on('connect', () => {
    online(true);
    refresh();
  });
  socket.on('update', refresh);
  socket.on('disconnect', () => online(false));
  socket.on('connect_error', () => online(false));
  const timer = setInterval(() => {
    if (!socket.connected && !socket.active) socket.connect();
  }, 5000);
  return () => {
    clearInterval(timer);
    socket.disconnect();
  };
}
// useSession() from "@/lib/session" returns {ready:boolean, me:User|null, api:<T>(path:string,body?:unknown,method?:string)=>Promise<T>, getToken:()=>Promise<string>,guest:()=>Promise<void>, error:string}
// /lobby/[id] uses either invite token or match id (both base64url). POST /join {invite:id} -> Match (also works for seated user by match id).
// GET /matches/:id -> Match
// POST /matches/:id/ready {ready:boolean}, /settings {difficulty,minutes}, /concede {}, /rematch {}, /leave {} -> Match
// POST /matches/:id/attempts {kind,language,source,key:crypto.randomUUID(),customInput?:string} -> Attempt. verdict queued/running then accepted/wrong_answer/compile_error/runtime_error/time_limit/memory_limit/infra_error/success.
// POST /matches/:id/report {category:"abuse"|"cheating"|"technical",details:string} -> {ok:true}
// POST /matches/:id/coach {consent:true} -> Feedback, DELETE /matches/:id/coach -> {ok:true}
// GET /matches/:id/coach -> Feedback|null. /login?next=... for sign in. Invite URL /lobby/${match.invite}.
