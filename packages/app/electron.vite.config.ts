import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {
    build: {
      // Core is TypeScript source and never built on its own, so it goes into the bundle.
      externalizeDeps: { exclude: ['@hotseat/core'] },
      rolldownOptions: {
        input: 'src/main/index.ts',
        // Optional native speedups for ws. It works without them.
        external: ['bufferutil', 'utf-8-validate'],
      },
    },
  },
  preload: {
    build: {
      rolldownOptions: {
        input: 'src/preload/index.ts',
        // A sandboxed preload can't be an ES module.
        output: { format: 'cjs', entryFileNames: 'index.cjs' },
      },
    },
  },
  renderer: {
    root: 'src/renderer',
    plugins: [react()],
    build: {
      rolldownOptions: { input: 'src/renderer/index.html' },
      chunkSizeWarningLimit: 6000,
    },
  },
})
