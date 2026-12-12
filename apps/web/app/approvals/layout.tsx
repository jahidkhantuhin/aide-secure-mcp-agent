import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  manifest: '/approvals.webmanifest',
  referrer: 'no-referrer',
  appleWebApp: { capable: true, title: 'Aide Approvals' },
  icons: { apple: '/approval-icon/192' },
};

export default function ApprovalLayout({ children }: { children: ReactNode }) {
  return children;
}
