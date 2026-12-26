import Access from './Access';
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <Access
      next={
        typeof next === 'string' &&
        /^\/(play|events|lobby|duel|result|friends|settings|matches|admin)(?:[/?][A-Za-z0-9_?=&/-]*)?$/.test(
          next,
        )
          ? next
          : '/play'
      }
    />
  );
}
