import { parseEnv } from '@fancyfolio/contracts';
import type { NextConfig } from 'next';
import * as v from 'valibot';

const liveblocksEnv = v.object({
  NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: v.optional(v.pipe(v.string(), v.url(), v.regex(/^https?:\/\//))),
});

function connectSource() {
  const { NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: url } = parseEnv(liveblocksEnv, process.env);
  if (url === undefined) return [];
  const { origin } = new URL(url);
  return [`connect-src 'self' ${origin} ${origin.replace(/^http/, 'ws')}`];
}

const reactScan = () => process.env.NEXT_PUBLIC_REACT_SCAN === '1';

function contentSecurityPolicy() {
  const devEval = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${devEval}`,
    "style-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    ...connectSource(),
    ...(reactScan() ? ["worker-src 'self' blob:"] : []),
  ].join('; ');
}

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  typedRoutes: true,
  reactCompiler: true,
  cacheLife: { site: { stale: 300, revalidate: 60, expire: 300 } },
  turbopack: {
    resolveAlias: reactScan() ? { '#react-scan': 'react-scan' } : {},
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: contentSecurityPolicy() },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
