import { loadEnvFile } from 'node:process';
import { resolve } from 'node:path';
import type { NextConfig } from 'next';

try {
  loadEnvFile(resolve('../../.env'));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

const apiOrigin = new URL(
  process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000',
).origin;
const config: NextConfig = {
  transpilePackages: ['@aide/shared'],
  async rewrites() {
    return [
      {
        source: '/api/approvals/:path*',
        destination: apiOrigin + '/approvals/:path*',
      },
      {
        source: '/api/approval-webhooks/whatsapp',
        destination: apiOrigin + '/api/approval-webhooks/whatsapp',
      },
      { source: '/api/trust/:path*', destination: apiOrigin + '/trust/:path*' },
      { source: '/api/tasks/:path*', destination: apiOrigin + '/tasks/:path*' },
      { source: '/api/health', destination: apiOrigin + '/health' },
      { source: '/api/research', destination: apiOrigin + '/api/research' },
      {
        source: '/api/auth/:path*',
        destination: apiOrigin + '/api/auth/:path*',
      },
      { source: '/api/sandbox', destination: apiOrigin + '/api/sandbox' },
      {
        source: '/api/sandbox/hero',
        destination: apiOrigin + '/api/sandbox/hero',
      },
      {
        source: '/api/google/calendar/:path*',
        destination: apiOrigin + '/api/google/calendar/:path*',
      },
      {
        source: '/api/google/gmail/:path*',
        destination: apiOrigin + '/api/google/gmail/:path*',
      },
      {
        source: '/api/security-lab',
        destination: apiOrigin + '/api/security-lab',
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value:
              "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
    ];
  },
};
export default config;
