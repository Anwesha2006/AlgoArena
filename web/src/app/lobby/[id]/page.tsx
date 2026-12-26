import Room from '@/components/arena/Room';

export default async function LobbyPage({ params }: { params: Promise<{ id: string }> }) {
  return <Room id={(await params).id} route="lobby" />;
}
