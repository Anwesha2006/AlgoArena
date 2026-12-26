import { clerkMiddleware } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
// Local client-only sessions send Clerk tokens directly to the Nest API.
// All private data and authorization checks live there.
export default process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY
  ? clerkMiddleware()
  : () => NextResponse.next();
export const config = { matcher: ['/((?!_next|vs/|.*\\..*).*)'] };
