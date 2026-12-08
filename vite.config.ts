import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [react(), tailwind()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    // HTML entity and KaTeX parsers must select their DOM-free Worker exports.
    conditions: ['worker', 'module', 'browser', 'development|production'],
  },
  optimizeDeps: {
    esbuildOptions: { conditions: ['worker', 'browser'] },
    include: ['unified', 'remark-parse', 'remark-gfm', 'remark-math', 'remark-frontmatter', 'remark-rehype',
      'rehype-raw', 'rehype-sanitize', 'rehype-stringify', 'rehype-katex', 'github-slugger',
      'unist-util-visit', 'node-emoji', 'yaml', 'shiki/bundle/web', 'mermaid'],
  },
  server: { host: '127.0.0.1', port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  worker: { format: 'es' },
  clearScreen: false,
})
