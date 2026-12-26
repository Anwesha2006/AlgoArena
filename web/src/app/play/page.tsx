import Matchmaker from './Matchmaker';
type Params = { mode?: string; difficulty?: string; minutes?: string };
export default async function Play({ searchParams }: { searchParams: Promise<Params> }) {
  const { mode, difficulty, minutes } = await searchParams;
  return (
    <Matchmaker
      initial={mode === 'ranked' || mode === 'casual' ? mode : 'private'}
      initialLevel={difficulty === 'medium' ? 'medium' : 'easy'}
      initialMinutes={minutes === '10' || minutes === '20' ? Number(minutes) : 15}
    />
  );
}
