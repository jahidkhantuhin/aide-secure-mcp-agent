import 'server-only';
import { headers } from 'next/headers';
import { cache } from 'react';

export async function sessionRequest(
  path:
    | '/api/auth/me'
    | '/api/brief'
    | '/api/usage'
    | '/api/google/calendar/status'
    | '/api/google/gmail/status'
    | '/api/sandbox'
    | '/trust'
    | '/activity'
    | '/activity?scope=sandbox',
) {
  const incoming = await headers();
  const cookie = incoming.get('cookie');
  if (!cookie) return null;
  const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000';
  return fetch(new URL(path, api), {
    cache: 'no-store',
    headers: { cookie },
  }).catch(() => null);
}

export const ownerSession = cache(() => sessionRequest('/api/auth/me'));
