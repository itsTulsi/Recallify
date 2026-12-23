import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  ...(process.env.RECALLIFY_DESKTOP_BUILD === '1' ? { output: 'standalone' as const } : {}),
  transpilePackages: ['@recallify/shared', '@recallify/db', '@recallify/ai'],
  serverExternalPackages: ['tesseract.js'],
  images: {
    unoptimized: true,
  },
  experimental: {
    viewTransition: true,
  },
};

export default nextConfig;
