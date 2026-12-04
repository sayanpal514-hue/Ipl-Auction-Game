/** @type {import('next').NextConfig} */
const path = require('path');

const nextConfig = {
  transpilePackages: ['@ipl/shared'],
  experimental: {
    serverComponentsExternalPackages: ['@resvg/resvg-js'],
  },
  webpack(config) {
    config.resolve.alias['@ipl/shared'] = path.resolve(
      __dirname,
      '../../packages/shared/src/index.ts'
    );
    return config;
  },
};

module.exports = nextConfig;
