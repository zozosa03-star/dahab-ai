import { defineConfig } from 'vite';

export default defineConfig({
  // BrowserPod's runtime uses top-level await. Current Android Chromium supports it.
  // Keep the output as modern modules instead of transpiling it to older targets.
  build: {
    target: 'esnext',
  },
});
