import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Testy zmiany czasu wymagają stałej strefy.
  test: { env: { TZ: 'Europe/Warsaw' } },
})
