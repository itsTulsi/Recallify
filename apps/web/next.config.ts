import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@recallify/shared', '@recallify/db', '@recallify/ai'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
