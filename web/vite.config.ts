import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Cada despliegue es un producto independiente: PRODUCTO=fenix (Barbería Fénix) o rossi (Abarrotes Rossi).
const producto = process.env.PRODUCTO === 'rossi' ? 'rossi' : 'fenix'
process.env.VITE_PRODUCTO = producto // Vite lo expone como import.meta.env.VITE_PRODUCTO
const NOMBRE = producto === 'rossi' ? 'Abarrotes Rossi' : 'Barbería Fénix'
const TAGLINE = producto === 'rossi' ? 'Tu tienda, siempre surtida y en orden.' : 'Tu barbería, al nivel de un fénix.'
const FONDO = producto === 'rossi' ? '#0f4d2a' : '#000000'

/** Logos e íconos del producto, manifiesto y título de la página. */
function marca(): Plugin {
  const dir = join(import.meta.dirname, 'brand', producto)
  return {
    name: 'marca-del-producto',
    transformIndexHtml: (html) => html.replaceAll('%NOMBRE%', NOMBRE).replaceAll('%TAGLINE%', TAGLINE),
    generateBundle() {
      for (const f of readdirSync(dir)) this.emitFile({ type: 'asset', fileName: f, source: readFileSync(join(dir, f)) })
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify({
        name: NOMBRE, short_name: NOMBRE, description: TAGLINE, start_url: '/', display: 'standalone', background_color: FONDO, theme_color: FONDO, lang: 'es-MX',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      }, null, 2) })
    },
  }
}

// En desarrollo la API corre en :3000 y Vite le reenvía todo lo que empieza con /api.
export default defineConfig({
  root: import.meta.dirname,
  plugins: [react(), marca()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: { port: 5173, proxy: { '/api': { target: 'http://localhost:3000', rewrite: (p) => p.replace(/^\/api/, '') } } },
})
