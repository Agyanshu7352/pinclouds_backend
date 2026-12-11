/** @type {import('next').NextConfig} */
const backendUrl = new URL(process.env.BACKEND_API_URL).origin;

const nextConfig = {
  serverExternalPackages: ['pdf-parse', 'word-extractor'],
  poweredByHeader: false,
  async headers() {
    const headers = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ];
    if (process.env.NODE_ENV === 'production') headers.push({ key: 'Strict-Transport-Security', value: 'max-age=31536000' });
    return [{ source: '/:path*', headers }, { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] }];
  },
  reactStrictMode: false,
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
  async rewrites() {

    return [
      {
        source: '/api/auth/:path*',
        destination: `${backendUrl}/api/auth/:path*`,
      },
      {
        source: '/api/organizations/:path*',
        destination: `${backendUrl}/api/organizations/:path*`,
      },
      {
        source: '/api/invitations/:path*',
        destination: `${backendUrl}/api/invitations/:path*`,
      },
      {
        source: '/api/admin/users/:path*',
        destination: `${backendUrl}/api/admin/users/:path*`,
      },
      {
        source: '/api/admin/organizations/:path*',
        destination: `${backendUrl}/api/admin/organizations/:path*`,
      },
      {
        source: '/api/notes/:path*',
        destination: `${backendUrl}/api/notes/:path*`,
      },
      {
        source: '/api/admin/candidates/import/:path*',
        destination: `${backendUrl}/api/admin/candidates/import/:path*`,
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/import',
        destination: '/admin/import',
        permanent: false,
      },
    ];
  },
};

module.exports = nextConfig;
