export default {
  images:{localPatterns:[{pathname:'/**',search:''},{pathname:'/result-sample.png',search:'?v=20261210-review'}]},
  outputFileTracingRoot: import.meta.dirname,
  turbopack: { root: import.meta.dirname },
  serverExternalPackages: ['firebase-admin', 'playwright', 'playwright-core', '@sparticuz/chromium'],
  outputFileTracingIncludes: {
    '/api/**': [
      './public/seqmo-logo.png',
      './node_modules/@sparticuz/chromium/bin/**/*',
      './node_modules/@fontsource/noto-sans-jp/400.css','./node_modules/@fontsource/noto-sans-jp/700.css',
      './node_modules/@fontsource/noto-sans-jp/files/*-400-normal.woff2','./node_modules/@fontsource/noto-sans-jp/files/*-700-normal.woff2',
    ],
    '/1/result/pdf': [
      './public/seqmo-logo.png',
      './node_modules/@sparticuz/chromium/bin/**/*',
      './node_modules/@fontsource/noto-sans-jp/400.css','./node_modules/@fontsource/noto-sans-jp/700.css',
      './node_modules/@fontsource/noto-sans-jp/files/*-400-normal.woff2','./node_modules/@fontsource/noto-sans-jp/files/*-700-normal.woff2',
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
