import type { Metadata, Viewport } from 'next';
import { Cinzel, Outfit } from 'next/font/google';
import { Toaster } from '@/components/Toaster';
import './globals.css';

// Self-hosted by Next at build time (no runtime requests to Google).
const sans = Outfit({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const display = Cinzel({ subsets: ['latin'], weight: ['700', '900'], variable: '--font-display', display: 'swap' });

export const metadata: Metadata = {
  title: 'PokerVerse',
  description: "Texas Hold'em, Pineapple and 3 Lines with your friends: free play chips, real-time multiplayer.",
  appleWebApp: { capable: true, title: 'PokerVerse', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icon.svg' },
  metadataBase: new URL('https://pokerverse.vercel.app'),
  openGraph: {
    type: 'website',
    url: '/',
    title: 'PokerVerse: real-time multiplayer poker',
    description: "Texas Hold'em, Pineapple and 3 Lines with your friends: free play chips, real-time multiplayer.",
    images: [{ url: '/og.png', width: 1280, height: 640, alt: 'PokerVerse poker table' }],
  },
  twitter: { card: 'summary_large_image', images: ['/og.png'] },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#050816',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`}>
      <body className="font-sans antialiased">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
