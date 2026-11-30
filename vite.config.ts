import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Project Pages site: https://axelau.github.io/chrono-anchor/
export default defineConfig({
  base: '/chrono-anchor/',
  plugins: [react(), tailwindcss()],
});
