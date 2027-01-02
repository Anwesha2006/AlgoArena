/** Local, bounded tests for the actual Judge0 installation. Never load player jobs. */
import { setTimeout as pause } from 'node:timers/promises';
import { Judge0 } from './judge0';

const origin = process.env.JUDGE0_URL;
const token = process.env.JUDGE0_TOKEN;
const user = process.env.JUDGE0_AUTHORIZATION;

function requireCheck(ok: unknown, label: string): asserts ok {
  if (!ok) {
    console.error('FAILED', label);
    throw new Error('Verification failed');
  }
  console.log('PASS', label);
}

async function main() {
  requireCheck(origin === 'https://127.0.0.1:9443' && token && user &&
    process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '0', 'local TLS configuration');
  const headers = { 'X-Auth-Token': token, 'X-Auth-User': user, 'Content-Type': 'application/json' };
  const get = (path: string, h: Record<string, string>) => fetch(origin + path, {
    headers: h, redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  requireCheck((await get('/config_info', {})).status === 401, 'anonymous request rejected');
  requireCheck((await get('/config_info', { 'X-Auth-Token': token })).status === 403,
    'missing authorization rejected');
  requireCheck((await get('/workers', { ...headers, 'X-Auth-User': 'invalid' })).status === 403,
    'incorrect authorization rejected');
  requireCheck(await new Judge0().healthy(), 'authenticated gateway, limits, languages and capacity');

  const path = '/submissions/batch?base64_encoded=true';
  const job = (code: string) => ({
    source_code: Buffer.from(code).toString('base64'), language_id: 71,
    enable_network: false, cpu_time_limit: 1, cpu_extra_time: 0.1,
    wall_time_limit: 3, memory_limit: 32768, max_processes_and_or_threads: 8,
    max_file_size: 128, number_of_runs: 1,
  });
  const post = (submissions: ReturnType<typeof job>[]) => fetch(origin + path, {
    headers, method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
    body: JSON.stringify({ submissions }),
  });
  const denied = await post([{ ...job('print(1)'), enable_network: true }]);
  const rejection = await denied.json();
  requireCheck([201, 200, 422].includes(denied.status) && !rejection[0]?.token &&
    Array.isArray(rejection[0]?.enable_network) && rejection[0].enable_network.length > 0,
    'network override rejected before scheduling');

  // UDP connect checks routing without sending packets. Use documentation addresses only.
  const isolated = [
    'import errno, os, socket',
    'assert all(name == "lo" for _, name in socket.if_nameindex())',
    'assert not set(os.environ).intersection({"AUTHN_TOKEN","AUTHZ_TOKEN","POSTGRES_PASSWORD","REDIS_PASSWORD","JUDGE0_TOKEN"})',
    'assert not os.path.exists("/var/run/docker.sock") and not os.path.exists("/judge0.conf")',
    'for family, addr in [(socket.AF_INET, "192.0.2.1"), (socket.AF_INET6, "2001:db8::1")]:',
    '    try:',
    '        with socket.socket(family, socket.SOCK_DGRAM) as s:',
    '            s.connect((addr, 9))',
    '    except OSError as e:',
    '        assert e.errno in (errno.ENETUNREACH,errno.EAFNOSUPPORT,errno.EPERM,errno.EACCES)',
    '    else: raise AssertionError("route exists")',
    'print("isolated")',
  ].join('\n');
  const allocate = 'a = bytearray(64 * 1024 * 1024)\nprint(len(a))';
  const jobs = [
    job(isolated),
    job('import time\nend=time.monotonic()+6\nwhile time.monotonic()<end: pass'),
    job('import time\ntime.sleep(7)'),
    job(allocate),
    { ...job(allocate), memory_limit: 131072 },
  ];
  const issued = await post(jobs);
  if (!issued.ok) throw new Error();
  const records = await issued.json();
  const ids: string[] = records.map((r: { token: string }) => r.token);
  if (ids.length !== jobs.length || !ids.every(id => /^[a-f0-9-]{36}$/.test(id))) throw new Error();
  const end = Date.now() + 30000;
  while (Date.now() < end) {
    await pause(600);
    const response = await get(path + '&tokens=' + ids.join(',') +
      '&fields=token,status_id,time,wall_time,memory,stdout,stderr,exit_code,exit_signal', headers);
    if (!response.ok) throw new Error();
    const { submissions } = await response.json();
    const rows = ids.map(id => submissions.find((r: { token: string }) => r.token === id));
    if (rows.some(r => !r || r.status_id < 3)) continue;
    for (const r of rows) console.log('status, CPU s, wall s, KiB', +r.status_id, +r.time, +r.wall_time, +r.memory);
    const [net, cpu, wall, memory, control] = rows;
    requireCheck(net.status_id === 3 && Buffer.from(net.stdout, 'base64').toString().trim() === 'isolated',
      'sandbox interfaces, IPv4/IPv6, credential and socket isolation');
    requireCheck(cpu.status_id === 5 && +cpu.time >= 0.9 && +cpu.time < 2.5, 'CPU limit');
    requireCheck(wall.status_id === 5 && +wall.wall_time >= 2.8 && +wall.wall_time < 6 && +wall.time < 1,
      'wall clock limit');
    console.log('memory exit code, signal, killed', +memory.exit_code, +memory.exit_signal,
      /Killed/.test(Buffer.from(memory.stderr || '', 'base64').toString()));
    requireCheck(control.status_id === 3 && +control.memory > 65536 &&
      ((memory.status_id === 9 && +memory.memory >= 30000) ||
       // This image runs Python via bash. A cgroup kill is reported as NZEC (128 + SIGKILL).
       (memory.status_id === 11 && memory.exit_code === 137 && +memory.memory === 32768 &&
        /Killed/.test(Buffer.from(memory.stderr || '', 'base64').toString())) ||
       (memory.status_id === 11 && Buffer.from(memory.stderr || '', 'base64').toString().includes('MemoryError'))),
      '32 MiB memory limit with 128 MiB control');
    return;
  }
  throw new Error();
}
void main().catch(() => {
  console.error('Judge0 sandbox verification incomplete. Keep admissions disabled.');
  process.exitCode = 1;
});
