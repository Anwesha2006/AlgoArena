import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { z } from 'zod';
import { Judge0 } from './judge0';
import type { Task, Outcome } from './types';

export type { Task, Outcome } from './types';

const queueName = 'algoarena-judge-v1';
const heartbeat = queueName + ':online';
const attempts = 2;
const jobId = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
type Payload = { id: string };

const unavailable = () => console.error('Judge queue unavailable');

export class Judge {
  private readonly url = process.env.REDIS_URL;
  private queue?: Queue<Payload>;
  private worker?: Worker<Payload>;
  private redis?: Redis;
  private interval?: NodeJS.Timeout;
  private closed = false;

  enabled() {
    return !this.closed && process.env.JUDGE_ENABLED === 'true' &&
      !!this.url && /^rediss?:$/.test(URL.parse(this.url)?.protocol ?? '');
  }

  private connection() {
    if (!this.redis) {
      this.redis = new Redis(this.url!, {
        maxRetriesPerRequest: 1, connectTimeout: 1_500, commandTimeout: 2_000,
      });
      this.redis.on('error', unavailable);
    }
    return this.redis;
  }

  /** Require a recent successful authenticated check by an actual worker. */
  async ready(): Promise<boolean> {
    if (!this.enabled()) return false;
    try {
      return await this.connection().get(heartbeat) === '1';
    } catch {
      return false;
    }
  }

  async enqueue(id: string, kind: Task['kind']): Promise<void> {
    if (!this.enabled() || !jobId.safeParse(id).success) throw new Error('Judging disabled or invalid ID');
    if (!this.queue) {
      this.queue = new Queue<Payload>(queueName, {
        connection: { url: this.url, maxRetriesPerRequest: 1, connectTimeout: 2_000, commandTimeout: 3_000 },
      });
      this.queue.on('error', unavailable);
    }
    // Only a durable database identifier crosses Redis. Publication can be
    // repeated after a crash, including while the worker holds the job.
    await this.queue.add(kind, { id }, {
      jobId: 'grade-' + id,
      priority: kind === 'submit' ? 1 : 2,
      attempts,
      backoff: { type: 'fixed', delay: 1_000 },
      removeOnComplete: { age: 3_600, count: 10_000 },
      removeOnFail: true,
    });
  }

  start(
    load: (id: string) => Promise<Task | null>,
    finish: (id: string, outcome: Outcome) => Promise<void>,
  ): void {
    if (this.worker) throw new Error('Judge worker already started');
    if (!this.enabled()) throw new Error('Set REDIS_URL and JUDGE_ENABLED=true to start the judge worker');
    const gateway = new Judge0();
    const concurrency = z.coerce.number().int().min(1).max(12).parse(process.env.JUDGE_CONCURRENCY ?? 2);
    const redis = this.connection();
    let verifiedUntil = 0;
    let checking: Promise<boolean> | undefined;
    let lastStatus = '';
    const check = () => {
      if (checking) return checking;
      checking = gateway.probe().then(async status => {
        if (status !== lastStatus) console.log('Judge0 probe:', status);
        lastStatus = status;
        const ok = status === 'ready';
        verifiedUntil = ok ? Date.now() + 15_000 : 0;
        if (ok && this.enabled() && this.worker?.isRunning()) {
          await redis.set(heartbeat, '1', 'EX', 15);
        }
        return ok;
      }).catch(() => false).finally(() => { checking = undefined; });
      return checking;
    };

    this.worker = new Worker<Payload>(queueName, async job => {
      const id = job.data.id;
      if (!jobId.safeParse(id).success || job.id !== 'grade-' + id) return;
      try {
        const task = await load(id);
        if (!task) return; // Already terminal, cancelled, or no longer eligible.
        let outcome: Outcome = { verdict: 'infra_error' };
        if (task.id === id && task.kind === job.name &&
            (Date.now() < verifiedUntil || await check()) && this.enabled()) {
          outcome = await gateway.grade(task);
        }
        if (outcome.verdict === 'infra_error' && job.attemptsMade + 1 < attempts) {
          throw new Error('Retry judge');
        }
        await finish(id, outcome);
      } catch {
        // BullMQ retains failure text. Never propagate DB or transport details.
        throw new Error('Judge delivery failed');
      }
    }, {
      connection: { url: this.url, maxRetriesPerRequest: null },
      concurrency,
      lockDuration: 35_000,
      stalledInterval: 10_000,
      maxStalledCount: 1,
    });
    this.worker.on('error', unavailable);
    this.worker.on('failed', () => console.warn('Judge job failed or awaiting retry'));
    void this.worker.waitUntilReady().then(check).catch(unavailable);
    this.interval = setInterval(() => { void check(); }, 7_000);
    this.interval.unref();
  }

  async close(): Promise<void> {
    this.closed = true;
    clearInterval(this.interval);
    this.redis?.disconnect();
    await Promise.all([this.worker?.close(), this.queue?.close()]);
  }
}
