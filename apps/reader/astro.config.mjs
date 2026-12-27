import { defineConfig } from 'astro/config'
import svelte from '@astrojs/svelte'
import { resolve } from 'node:path'
const paper = process.env.PAPER_DIR ?? resolve('../../examples/signal')
export default defineConfig({
  integrations: [svelte()],
  vite: {
    define: { __PAPER__: JSON.stringify(paper) },
    server: { fs: { allow: [resolve('../..'), paper] } },
  },
})
