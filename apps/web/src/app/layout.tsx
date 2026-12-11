import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Recallify — Personal Digital Memory',
  description: 'Capture, understand, organize, and semantically recall everything you encounter online.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased selection:bg-indigo-500/30">{children}</body>
    </html>
  );
}
