import 'dotenv/config';
import { judge, load, finish } from './engine/matches';
import { db, redis } from './core';
if (!judge.enabled()) throw new Error('Worker disabled. Configure the isolated judge first.');
judge.start(load, finish);
async function close() {
  await judge.close();
  await db.$disconnect();
  redis.disconnect();
}
process.once('SIGTERM', () => void close());
process.once('SIGINT', () => void close());
