import { createClient } from "@libsql/client";
import worker from "../../worker/src/index.js";

let client;
function getDatabase() {
  const url = Netlify.env.get("TURSO_DATABASE_URL");
  const authToken = Netlify.env.get("TURSO_AUTH_TOKEN");
  if (!url || !authToken) return null;
  if (!client) client = createClient({ url, authToken });
  return {
    prepare(sql) {
      let args = [];
      const statement = {
        bind(...values) { args = values; return statement; },
        async run() {
          const result = await client.execute({ sql, args });
          return { success: true, meta: { changes: Number(result.rowsAffected ?? 0), last_row_id: result.lastInsertRowid } };
        },
        async all() {
          const result = await client.execute({ sql, args });
          return { success: true, results: result.rows.map((row) => Object.fromEntries(result.columns.map((column, index) => [column, row[index]]))), meta: { changes: Number(result.rowsAffected ?? 0) } };
        },
        async first() {
          const result = await client.execute({ sql, args });
          const row = result.rows[0];
          return row ? Object.fromEntries(result.columns.map((column, index) => [column, row[index]])) : null;
        }
      };
      return statement;
    }
  };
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
