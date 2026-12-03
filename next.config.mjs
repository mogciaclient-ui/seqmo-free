export default {
  outputFileTracingRoot: import.meta.dirname,
  turbopack: { root: import.meta.dirname },
  serverExternalPackages: ['firebase-admin', 'playwright', 'playwright-core', '@sparticuz/chromium'],
  outputFileTracingIncludes: {
    '/api/\\[...action\\]': [
      './public/seqmo-logo.png',
      './node_modules/@sparticuz/chromium/bin/**/*',
      './node_modules/@fontsource-variable/noto-sans-jp/index.css',
      './node_modules/@fontsource-variable/noto-sans-jp/files/*.woff2',
    ],
  },
  async redirects() {
    return [{ source: '/feerhearing/:path*', destination: '/freehearing/:path*', permanent: true }];
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
        { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '') + "; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'" + (process.env.NODE_ENV === 'development' ? ' ws: wss:' : '') + "; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" },
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
      ],
    }];
  },
};
