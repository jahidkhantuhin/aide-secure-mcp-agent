'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { DemoButton } from './demo-button';
import { SignOut } from './workspace/sign-out';

const ownerLinks = [
  { href: '/workspace', label: 'Workspace' },
  { href: '/approvals', label: 'Approvals' },
  { href: '/trust', label: 'Trust settings' },
  { href: '/activity', label: 'Activity' },
  { href: '/usage', label: 'Usage' },
];

export function AppNavigation({
  owner,
  sandbox,
  publicMode,
}: {
  owner: boolean;
  sandbox: boolean;
  publicMode: boolean;
}) {
  const path = usePathname();
  const sandboxActivity = useSearchParams().get('scope') === 'sandbox';

  function item(href: string, label: string, active: boolean) {
    return (
      <Link
        key={href}
        href={href}
        prefetch={false}
        aria-current={active ? 'page' : undefined}
        className={
          'inline-flex min-h-10 items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 ' +
          (active
            ? 'bg-emerald-300/15 text-emerald-200 ring-1 ring-inset ring-emerald-300/30'
            : 'text-[#d0ddd5] hover:bg-white/8 hover:text-white')
        }
      >
        {label}
      </Link>
    );
  }

  return (
    <header className="border-b border-[#32403a] bg-[#171f1c]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          aria-label="Aide home"
          className="inline-flex min-h-10 items-center rounded text-2xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300"
        >
          Aide
          <span aria-hidden="true" className="text-emerald-300">
            .
          </span>
        </Link>
        <nav
          aria-label="Main navigation"
          className="order-last flex w-full flex-wrap items-center gap-1 border-t border-[#32403a] pt-2 lg:order-none lg:w-auto lg:flex-1 lg:border-0 lg:pt-0"
        >
          {owner &&
            ownerLinks.map(({ href, label }) =>
              item(
                href,
                label,
                href === '/approvals'
                  ? path === href || path.startsWith(href + '/')
                  : path === href && (href !== '/activity' || !sandboxActivity),
              ),
            )}
          <div
            className={
              owner
                ? 'flex flex-wrap items-center gap-1 lg:ml-2 lg:border-l lg:border-[#43564c] lg:pl-2'
                : 'flex flex-wrap items-center gap-1'
            }
          >
            {sandbox ? (
              item('/demo', 'Demo', path === '/demo')
            ) : (
              <DemoButton label="Demo" variant="secondary" />
            )}
            {item('/security-lab', 'Security Lab', path === '/security-lab')}
            {sandbox &&
              item(
                '/activity?scope=sandbox',
                'Demo activity',
                path === '/activity' && sandboxActivity,
              )}
          </div>
        </nav>
        {owner ? (
          <div className="ml-auto">
            <SignOut />
          </div>
        ) : (
          !publicMode &&
          path !== '/approvals/mobile' && (
            <div className="ml-auto">
              {item('/login', 'Owner sign in', path === '/login')}
            </div>
          )
        )}
      </div>
    </header>
  );
}
