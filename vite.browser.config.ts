// Design-QA harness: serves the renderer alone in a plain browser
// (window.weft is mocked by src/renderer/src/browser-mock.ts).
//   npx vite --config vite.browser.config.ts

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: 'src/renderer',
  plugins: [
    react(),
    {
      // The Electron CSP blocks vite's dev-mode inline preamble — drop it here.
      name: 'weft-strip-csp',
      transformIndexHtml(html) {
        return html.replace(/<meta[^>]*Content-Security-Policy[^>]*\/>/s, '')
      }
    }
  ],
  server: { port: 5199, strictPort: true }
})
