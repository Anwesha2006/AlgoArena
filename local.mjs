import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const key = () => randomBytes(32).toString('hex');
const password = key();
if (!existsSync('api/.env'))
  writeFileSync(
    'api/.env',
    [
      'LOCAL_DB_PASSWORD=' + password,
      'DATABASE_URL=postgresql://arena:' + password + '@127.0.0.1:55432/arena',
      'REDIS_URL=redis://127.0.0.1:56379',
      'INVITE_SECRET=' + key(),
      'WEB_ORIGIN=http://localhost:3000',
      'JUDGE_ENABLED=false',
      'PORT=4000',
      '',
    ].join('\n'),
    { mode: 0o600, flag: 'wx' },
  );
