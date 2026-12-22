import type { NextConfig } from 'next';

/** Hosts whose images `next/image` may optimise. Set NEXT_PUBLIC_IMAGE_HOSTS (comma-separated) to match your image provider. */
const providerHosts = (process.env.NEXT_PUBLIC_IMAGE_HOSTS ?? 'res.cloudinary.com')
  .split(',')
  .map((h) => h.trim())
  .filter(Boolean);

/**
 * Legacy product images still live in Firebase Storage until the image migration is approved and run. DISPLAYING them needs only
 * their https URL — no Storage SDK is involved. Remove this entry once no document references firebasestorage.googleapis.com.
 */
const LEGACY_IMAGE_HOSTS = ['firebasestorage.googleapis.com'];

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' }, // also forbidden by CSP frame-ancestors; this covers very old browsers
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  },
  // `same-origin-allow-popups` keeps the Google sign-in pop-up working; `same-origin` would break it.
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
];

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ['firebase-admin'],
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [...new Set([...providerHosts, ...LEGACY_IMAGE_HOSTS])].map((hostname) => ({
      protocol: 'https' as const,
      hostname,
    })),
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      { source: '/admin/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/api/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
    ];
  },
};

export default config;
