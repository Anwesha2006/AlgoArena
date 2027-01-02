import 'dotenv/config';
import { judge, load, finish } from './engine/matches';
import { db, redis } from './core';
if (!judge.enabled()) throw new Error('Worker disabled. Configure the isolated judge first.');
async function start() {
  await db.$queryRaw`SELECT 1`;
  judge.start(load, finish);
}
void start().catch(async () => {
  console.error('Worker startup failed. Check database, Redis and private HTTPS configuration.');
  process.exitCode = 1;
  await close();
});
async function close() {
  await judge.close();
  await db.$disconnect();
  redis.disconnect();
}
process.once('SIGTERM', () => void close());
process.once('SIGINT', () => void close());
