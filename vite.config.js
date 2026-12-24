import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// Estrutura achatada (tudo na raiz, sem pastas): logo.webp e
// manifest.webmanifest ficam na raiz e são servidos/copiados como
// se estivessem na pasta public.
const rootAssets = {
  'logo.webp': 'image/webp',
  'manifest.webmanifest': 'application/manifest+json',
  'sw.js': 'text/javascript',
  'icon-notif.png': 'image/png',
  'icon-512.png': 'image/png'
}

export default defineConfig({
  publicDir: false,
  plugins: [{
    name: 'root-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = (req.url || '').replace(/^\//, '').split('?')[0]
        if (rootAssets[name]) {
          res.setHeader('Content-Type', rootAssets[name])
          res.end(readFileSync(new URL('./' + name, import.meta.url)))
          return
        }
        next()
      })
    },
    generateBundle() {
      for (const name of Object.keys(rootAssets)) {
        this.emitFile({
          type: 'asset',
          fileName: name,
          source: readFileSync(new URL('./' + name, import.meta.url))
        })
      }
    }
  }]
})
