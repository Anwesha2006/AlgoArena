/** Staging-only smoke check. Sends trusted fixtures solely to the configured Judge0 service. */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { problems } from '../bank';
import type { Outcome, Task } from './types';
import { Judge0 } from './judge0';

async function main() {
  if (!process.argv.includes('--staging')) {
    console.error('Use --staging only after checking the private Judge0 deployment and sandbox isolation.');
    process.exitCode = 2;
    return;
  }

  const gateway = new Judge0();
  if (!await gateway.healthy()) {
    console.error('Judge0 health check failed. Verify connectivity, authentication, workers, network policy and language IDs.');
    process.exitCode = 1;
    return;
  }
  const first = problems.find(p => p.id === 'reserve-lights' && p.version === 1);
  if (!first) throw new Error('Smoke fixture is missing');
  const base: Task = {
    problem: first, source: first.reference, id: randomUUID(), kind: 'submit', language: 'python',
  };

  async function verify(label: string, task: Task, expected: Outcome['verdict']) {
    const start = performance.now();
    const result = await gateway.grade(task);
    console.log(label, result.verdict, Math.round(performance.now() - start) + ' ms');
    if (result.verdict !== expected ||
        (task.kind === 'submit' && Object.keys(result).length !== 1) ||
        (task.customInput !== undefined && result.output?.trim() !== '9')) {
      throw new Error('Runner check failed');
    }
  }
  const cpp = [
    '#include <iostream>',
    '#include <algorithm>',
    'int main() {',
    '  long long n, k, change, balance = 0, least = 0;',
    '  std::cin >> n >> k;',
    '  while (n-- && std::cin >> change) { balance += change; least = std::min(least, balance); }',
    '  std::cout << k - least;',
    '}',
  ].join('\n');
  await verify('Python custom', { ...base, kind: 'run', customInput: '5 3\n2 -5 1 -4 7\n' }, 'success');
  await verify('Python samples', { ...base, kind: 'run' }, 'accepted');
  await verify('Python wrong answer', { ...base, source: 'print(-1)' }, 'wrong_answer');
  await verify('C++ compiler', { ...base, kind: 'run', language: 'cpp', source: 'int main() {' }, 'compile_error');
  await verify('C++ official', { ...base, language: 'cpp', source: cpp }, 'accepted');

  for (const problem of process.argv.includes('--all') ? problems : [first]) {
    await verify('Python ' + problem.id, { ...base, problem, source: problem.reference }, 'accepted');
  }
}

void main().catch(() => {
  console.error('Staging check failed. Keep judging disabled until investigated.');
  process.exitCode = 1;
});
