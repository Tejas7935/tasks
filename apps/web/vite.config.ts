import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const api = process.env.TASK_API_PROXY ?? 'http://127.0.0.1:3001'

export default defineConfig({
  plugins: [react(), tailwind()],
  server: { proxy: { '/api': api } },
  preview: { proxy: { '/api': api } },
})
