import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/* Precache the content-hashed bundles during service-worker installation so a later offline load
 * has the app code. */
function precacheBundleAssets(): Plugin {
  return {
    name: 'precache-bundle-assets',
    writeBundle(options) {
      const outDir = options.dir ?? 'dist'
      const assetsDir = join(outDir, 'assets')
      const files = readdirSync(assetsDir).filter((f) => f.endsWith('.js') || f.endsWith('.css'))
      const urls = files.map((f) => `/assets/${f}`)

      const swPath = join(outDir, 'sw.js')
      const sw = readFileSync(swPath, 'utf-8')
      const patched = sw.replace(
        'const BUILD_ASSETS = [];',
        `const BUILD_ASSETS = ${JSON.stringify(urls)};`,
      )
      if (patched === sw) {
        throw new Error('precacheBundleAssets: BUILD_ASSETS placeholder not found in sw.js')
      }
      writeFileSync(swPath, patched)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), precacheBundleAssets()],
})
