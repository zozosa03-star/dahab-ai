import { createClient } from "@libsql/client";
import worker from "../../worker/src/index.js";
import { createD1Adapter } from "./d1-adapter.mjs";

let client;
function getDatabase() {
  const url = Netlify.env.get("TURSO_DATABASE_URL");
  const authToken = Netlify.env.get("TURSO_AUTH_TOKEN");
  if (!url || !authToken) return null;
  if (!client) client = createClient({ url, authToken });
  return createD1Adapter(client);
}

export default async (request) => {
  const env = {
    DB: getDatabase(),
    OWNER_PASSWORD: Netlify.env.get("OWNER_PASSWORD"),
    SESSION_SECRET: Netlify.env.get("SESSION_SECRET"),
    APP_ORIGIN: Netlify.env.get("APP_ORIGIN")
    // AI is intentionally not configured until an AI provider and its cost are approved.
  };
  return worker.fetch(request, env);
};

export const config = { path: "/api/*" };
