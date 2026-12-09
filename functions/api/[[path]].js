// Forward same-origin Pages API requests to the dedicated Dahab AI Worker.
// Using a Pages Function preserves POST bodies and authorization headers.
const API_ORIGIN = "https://dahab-ai-api.zozosa03.workers.dev";

export async function onRequest({ request }) {
  const incoming = new URL(request.url);
  const upstream = new URL(incoming.pathname + incoming.search, API_ORIGIN);

  const headers = new Headers(request.headers);
  // This is a server-to-server hop; browser CORS is not involved.
  headers.delete("origin");
  headers.delete("host");

  const init = {
    method: request.method,
    headers,
    redirect: "manual"
  };

  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
  }

  return fetch(new Request(upstream.toString(), init));
}
