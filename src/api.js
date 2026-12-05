// Use same-origin Netlify Functions in production. Keep the existing Worker
// endpoint only for local Vite development until the migration is verified.
export const API_BASE = import.meta.env.DEV
  ? 'https://dahab-ai-api.zozosa03.workers.dev'
  : '';
