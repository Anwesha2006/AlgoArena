import Room from '@/components/arena/Room';

export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  return <Room id={(await params).id} route="result" />;
}
