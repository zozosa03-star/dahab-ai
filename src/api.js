// Keep the verified legacy API as the default until Netlify and Turso smoke
// tests pass. Enable same-origin Netlify Functions only with an explicit build flag.
export const API_BASE = import.meta.env.VITE_USE_NETLIFY_API === 'true'
  ? ''
  : 'https://dahab-ai-api.zozosa03.workers.dev';
