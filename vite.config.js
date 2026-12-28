import { defineConfig } from 'vite'
// Shartifacts serves apps under /run/<id>/<v>/ and /p/<token>/, so every URL stays relative.
export default defineConfig({ base: './', build: { outDir: 'dist', assetsInlineLimit: 80_000, chunkSizeWarningLimit: 900 } })
