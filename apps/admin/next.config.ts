import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@cmp/types', '@cmp/shared', '@cmp/ui'],
  output: process.env.NEXT_OUTPUT_STANDALONE === 'true' ? 'standalone' : undefined,
};

export default nextConfig;
