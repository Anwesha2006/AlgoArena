import type { Match, Attempt } from '@prisma/client';
export function delta(a: number, b: number, gamesA: number, gamesB: number, score: number) {
  const k = Math.min(gamesA, gamesB) < 20 ? 32 : 24;
  return Math.round(k * (score - 1 / (1 + 10 ** ((b - a) / 400))));
}
type RuleState = Pick<Match, 'deadlineAt' | 'freezeAt' | 'startAt' | 'concededBy' | 'hostId' | 'guestId'>;
type Submission = Pick<Attempt, 'sequence' | 'userId' | 'verdict' | 'receivedAt' | 'kind'>;
export const eligible = (m: RuleState, time: Date) =>
  !!(m.startAt && m.deadlineAt && time >= m.startAt && time < m.deadlineAt && !m.freezeAt);
export function decide(m: RuleState, rows: Submission[], time: Date) {
  const deadline = m.deadlineAt!.getTime();
  const list = rows
    .filter((r) => r.kind === 'submit' && r.receivedAt >= m.startAt! && +r.receivedAt < deadline)
    .sort((a, b) => a.sequence - b.sequence);
  const solved = list.find((r) => r.verdict === 'accepted');
  const earlier = list.filter((r) => !solved || r.sequence < solved.sequence);
  const frozen = !!m.freezeAt || !!m.concededBy || !!solved || +time >= deadline;
  if (!frozen) return null;
  const freezeAt = new Date(Math.min(+(m.freezeAt ?? time), deadline));
  if (earlier.some((r) => ['queued', 'running'].includes(r.verdict))) {
    if (+time - +freezeAt < 60000) return { status: 'finalizing', freezeAt };
    return { status: 'cancelled', reason: 'Judging did not finish within the grace period.' };
  }
  if (earlier.some((r) => r.verdict === 'infra_error'))
    return { status: 'cancelled', reason: 'Judge unavailable. A fair result could not be established.' };
  if (solved)
    return {
      status: 'completed',
      reason: 'First correct submission',
      winnerId: solved.userId,
      solveMs: +solved.receivedAt - +m.startAt!,
    };
  if (m.concededBy)
    return {
      status: 'completed',
      reason: 'Concession',
      winnerId: m.hostId === m.concededBy ? m.guestId : m.hostId,
    };
  return { status: 'completed', reason: 'Time expired without a correct submission.', winnerId: null };
}
