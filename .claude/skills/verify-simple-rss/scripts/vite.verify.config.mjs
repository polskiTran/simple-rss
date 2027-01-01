import base from '../../../../vite.config.ts'

const port = Number(process.env.VERIFY_PORT ?? 5199)

export default {
  ...base,
  cacheDir: process.env.VERIFY_VITE_CACHE,
  // CONSTRAINT: with the base proxy, a request the mock misses would reach the developer's own server.
  server: { host: '127.0.0.1', port, strictPort: true, proxy: {} },
}
