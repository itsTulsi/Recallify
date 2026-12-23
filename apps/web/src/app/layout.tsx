import { Suspense } from 'react';
import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import 'katex/dist/katex.min.css';
import './globals.css';
import { AppShell } from '@/components/AppShell';
import { WorkspaceProvider } from '@/context/WorkspaceContext';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Recallify — AI Visual Knowledge Management',
  description: 'Capture screenshots, highlights, webpages, and quick notes — studied, organized, and recalled by AI.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Recallify',
    statusBarStyle: 'default',
  },
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/apple-touch-icon.png',
  },
  other: {
    'darkreader-lock': 'true',
  },
};

export const viewport: Viewport = {
  themeColor: '#0E1B34',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="min-h-dvh bg-canvas text-ink antialiased selection:bg-accent selection:text-white"
      >
        <Suspense fallback={null}>
          <WorkspaceProvider>
            <AppShell>{children}</AppShell>
          </WorkspaceProvider>
        </Suspense>
      </body>
    </html>
  );
}
