import base from '../../../../vite.config.ts'

export default {
  ...base,
  cacheDir: process.env.VERIFY_VITE_CACHE,
  // CONSTRAINT: with the base proxy, a request the mock misses would reach the developer's own server.
  server: { host: '127.0.0.1', port: 5199, strictPort: true, proxy: {} },
}
