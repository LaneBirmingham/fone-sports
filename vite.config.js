import { defineConfig } from 'vite'
// Shartifacts serves apps under /run/<id>/<v>/ and /p/<token>/, so every URL stays relative.
// Chrome 90 is the oldest browser a TV may have. What it can't do by itself is in src/old.ts.
export default defineConfig({ base: './', build: { target: 'chrome90', outDir: 'dist', assetsInlineLimit: 80_000, chunkSizeWarningLimit: 900 } })
