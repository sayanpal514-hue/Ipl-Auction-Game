import { NextRequest, NextResponse } from 'next/server';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { formatLakhs } from '@ipl/shared';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

let cachedFont: ArrayBuffer | null = null;
async function getFont(): Promise<ArrayBuffer> {
  if (cachedFont) return cachedFont;
  const res = await fetch(
    'https://cdn.jsdelivr.net/npm/@fontsource/inter@5.0.16/files/inter-latin-700-normal.woff'
  );
  cachedFont = await res.arrayBuffer();
  return cachedFont;
}

export async function GET(req: NextRequest) {
  try {
    const code = req.nextUrl.searchParams.get('code')?.toUpperCase();
    if (!code) {
      return NextResponse.json({ error: 'Missing room code' }, { status: 400 });
    }

    const res = await fetch(`${API_URL}/api/rooms/${code}/results`, { cache: 'no-store' });
    if (!res.ok) {
      return NextResponse.json({ error: 'Results not found' }, { status: 404 });
    }
    const data = await res.json();
    const fontData = await getFont();

    const rows = (data.leaderboard || []).slice(0, 10).map((t: any, idx: number) => ({
      type: 'div',
      props: {
        style: {
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 16px',
          backgroundColor: idx % 2 === 0 ? '#121942' : '#0E1438',
          borderBottom: '1px solid rgba(255,255,255,0.1)',
          fontSize: 18,
        },
        children: [
          {
            type: 'div',
            props: {
              style: { display: 'flex', alignItems: 'center', gap: 12 },
              children: [
                {
                  type: 'span',
                  props: {
                    style: { color: '#FFD700', fontWeight: 700, width: 28 },
                    children: `#${idx + 1}`,
                  },
                },
                {
                  type: 'span',
                  props: {
                    style: { color: '#FFFFFF', fontWeight: 700 },
                    children: `${t.franchise} (${t.displayName})`,
                  },
                },
              ],
            },
          },
          {
            type: 'div',
            props: {
              style: { display: 'flex', gap: 24, color: '#CBD5E1' },
              children: [
                { type: 'span', props: { children: `${t.playersBought} Players` } },
                {
                  type: 'span',
                  props: {
                    style: { color: '#FFD700', fontWeight: 700 },
                    children: `Spent ${formatLakhs(t.totalSpent)}`,
                  },
                },
                { type: 'span', props: { children: `Rem ${formatLakhs(t.purseRem)}` } },
              ],
            },
          },
        ],
      },
    }));

    const svg = await satori(
      {
        type: 'div',
        props: {
          style: {
            width: '100%',
            height: '100%',
            backgroundColor: '#0A0F2C',
            color: '#FFFFFF',
            padding: 40,
            display: 'flex',
            flexDirection: 'column',
            fontFamily: 'Inter',
          },
          children: [
            {
              type: 'div',
              props: {
                style: {
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  borderBottom: '3px solid #FFD700',
                  paddingBottom: 16,
                  marginBottom: 24,
                },
                children: [
                  {
                    type: 'div',
                    props: {
                      style: { fontSize: 36, fontWeight: 700, color: '#FFD700' },
                      children: 'IPL AUCTION LIVE — RESULTS',
                    },
                  },
                  {
                    type: 'div',
                    props: {
                      style: { fontSize: 24, color: '#FFFFFF' },
                      children: `ROOM ${code}`,
                    },
                  },
                ],
              },
            },
            ...rows,
          ],
        },
      } as any,
      {
        width: 1000,
        height: Math.max(420, 180 + rows.length * 56),
        fonts: [{ name: 'Inter', data: fontData, weight: 700, style: 'normal' }],
      }
    );

    const png = new Resvg(svg).render().asPng();
    return new NextResponse(new Uint8Array(png), {
      headers: {
        'Content-Type': 'image/png',
        'Content-Disposition': `attachment; filename="ipl-auction-${code}.png"`,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Failed to generate PNG card' },
      { status: 500 }
    );
  }
}
