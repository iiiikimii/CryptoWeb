import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Konfigurasi Vite untuk Frontend React + TypeScript.
// Saat menjalankan `vercel dev`, Vercel CLI secara otomatis meneruskan `/api/*` ke fungsi Rust.
// Jika Anda menjalankan `npm run dev` terpisah, set variabel VITE_API_PROXY (misal http://localhost:3000).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: process.env.VITE_API_PROXY
      ? {
          '/api': {
            target: process.env.VITE_API_PROXY,
            changeOrigin: true,
          },
        }
      : undefined,
  },
});
