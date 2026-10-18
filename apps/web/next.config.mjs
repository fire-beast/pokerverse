/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@pokerverse/shared', '@pokerverse/game-engine'],
};

export default nextConfig;
