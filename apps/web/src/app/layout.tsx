import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'IPL Auction Live — Multiplayer Real-Time Cricket Auction Simulator',
  description:
    'Run your own private IPL mega auction with up to 10 friends, 282 real players, live bidding timers, RTM, purse tracking, and shareable squad cards.',
  openGraph: {
    title: 'IPL Auction Live',
    description: 'Run your own real-time IPL mega auction in under 90 seconds.',
    type: 'website',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#0A0F2C] text-white antialiased selection:bg-[#FFD700] selection:text-[#0A0F2C]">
        {children}
      </body>
    </html>
  );
}
