// RoamCut. Author: Ajay Reddy Gopu
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'RoamCut Console', template: '%s | RoamCut Console' },
  robots: { index: false, follow: false },
};

export const viewport = { themeColor: '#fff6e6' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB">
      <body>{children}</body>
    </html>
  );
}
