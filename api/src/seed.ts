import 'dotenv/config';
import { PrismaClient, Prisma } from '@prisma/client';
import { problems } from './bank';
const db = new PrismaClient();
async function seed() {
  for (const p of problems) {
    const id = p.id + '-v' + p.version;
    await db.puzzle.upsert({
      where: { id },
      update: {},
      create: {
        id,
        slug: p.id,
        version: p.version,
        difficulty: p.difficulty,
        title: p.title,
        status: 'published',
        data: p as unknown as Prisma.InputJsonValue,
      },
    });
  }
  console.log('Original problem versions checked:', problems.length);
}
seed()
  .catch(() => {
    console.error('Could not seed problems');
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
