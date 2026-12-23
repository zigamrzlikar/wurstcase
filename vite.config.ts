import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({ root: 'web', plugins: [react()], build: { license: { fileName: 'licenses.md' }, outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 900 } })
