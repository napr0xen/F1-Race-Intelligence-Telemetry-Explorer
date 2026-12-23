/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Tests live in ../tests/frontend, which has no node_modules: dedupe resolves these from here.
  resolve: {
    dedupe: ['react', 'react-dom', 'vitest', '@testing-library/react', '@testing-library/user-event', '@testing-library/jest-dom', '@testing-library/dom'],
  },
  // API_URL lets the dev server reach a backend that is not on the default port.
  server: { proxy: { '/api': process.env.API_URL ?? 'http://127.0.0.1:8000' }, fs: { allow: ['..'] } },
  test: {
    dir: '../tests/frontend',
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
  },
})
