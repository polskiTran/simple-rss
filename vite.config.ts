import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'

function articleRenderer(name: string): string | undefined {
  return name.startsWith('mermaid-') ? 'article-renderer' : undefined
}

function preloadTextFont(): Plugin {
  return {
    name: 'preload-text-font',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        const font = Object.values(bundle ?? {}).find((output) =>
          /\/geist-latin-wght-normal-[\w-]+\.woff2$/.test(`/${output.fileName}`),
        )
        if (!font) throw new Error('the Geist latin text font is missing from the build')
        return [
          {
            tag: 'link',
            attrs: { rel: 'preload', href: `/${font.fileName}`, as: 'font', type: 'font/woff2', crossorigin: '' },
            injectTo: 'head-prepend',
          },
        ]
      },
    },
  }
}

function readPort(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65_535) {
    throw new Error(`invalid port: ${raw}`)
  }
  return parsed
}

const clientPort = readPort(process.env.VITE_PORT, 5173)
const apiTarget = `http://127.0.0.1:${readPort(process.env.PORT, 8080)}`

export default defineConfig({
  root: fileURLToPath(new URL('./src/client', import.meta.url)),
  plugins: [react(), tailwindcss(), preloadTextFont()],
  build: {
    outDir: fileURLToPath(new URL('./dist/client', import.meta.url)),
    emptyOutDir: true,
    sourcemap: true,
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
    rollupOptions: {
      output: {
        chunkFileNames: (chunk) => `assets/${articleRenderer(chunk.name) ?? '[name]'}-[hash].js`,
        assetFileNames: (asset) => `assets/${articleRenderer(asset.names[0] ?? '') ?? '[name]'}-[hash][extname]`,
      },
    },
  },
  server: {
    port: clientPort,
    strictPort: true,
    // CONSTRAINT: Vite rewrites Host for a string target, and the same-origin check then refuses every write.
    proxy: {
      // CONSTRAINT: a plain '/api' prefix also matches the client's own /api.ts module.
      '^/api/': { target: apiTarget, changeOrigin: false },
      '^/health(/|$)': { target: apiTarget, changeOrigin: false },
    },
  },
})
