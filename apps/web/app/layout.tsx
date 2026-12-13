import type { Metadata } from 'next';
import { connection } from 'next/server';
import { cookies } from 'next/headers';
import { ownerSession } from '@/lib/session-api';
import { AppNavigation } from './app-navigation';
import './globals.css';

export const metadata: Metadata = {
  title: 'Aide',
  description: 'Agents that ask before they act.',
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await connection();
  const publicMode = process.env.SANDBOX_PUBLIC === 'true';
  const jar = await cookies();
  const sandbox = jar.has('aide_sandbox') || jar.has('__Host-aide_sandbox');
  const owner = !publicMode && (await ownerSession())?.ok === true;
  return (
    <html lang="en" className="dark">
      <body className="min-h-dvh bg-[#111715] text-[#eef2ee] antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-emerald-300 focus:p-3 focus:text-emerald-950"
        >
          Skip to content
        </a>
        <AppNavigation
          owner={owner}
          sandbox={sandbox}
          publicMode={publicMode}
        />
        <div id="main-content" tabIndex={-1}>
          {children}
        </div>
      </body>
    </html>
  );
}
