import { ImageResponse } from 'next/og';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ size: string }> },
) {
  const { size } = await params;
  if (size !== '192' && size !== '512')
    return new Response(null, { status: 404 });
  const width = Number(size);
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        height: '100%',
        background: '#111715',
        color: '#a7f3d0',
        fontWeight: 700,
        fontSize: width * 0.57,
      }}
    >
      A
    </div>,
    { width, height: width },
  );
}
