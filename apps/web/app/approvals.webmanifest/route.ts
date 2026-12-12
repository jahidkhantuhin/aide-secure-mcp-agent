import type { MetadataRoute } from 'next';

export function GET() {
  const manifest: MetadataRoute.Manifest = {
    id: '/approvals',
    name: 'Aide Approvals',
    short_name: 'Approvals',
    start_url: '/approvals',
    scope: '/approvals',
    display: 'standalone',
    background_color: '#111715',
    theme_color: '#111715',
    icons: [192, 512].map((size) => ({
      src: '/approval-icon/' + size,
      sizes: size + 'x' + size,
      type: 'image/png',
    })),
  };
  return Response.json(manifest, {
    headers: { 'Content-Type': 'application/manifest+json' },
  });
}
