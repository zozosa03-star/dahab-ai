import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const files = [
  new URL("../worker/migrations/0001_initial_schema.sql", import.meta.url),
  new URL("../worker/migrations/0002_self_heal_jobs.sql", import.meta.url),
  new URL("../worker/migrations/0003_project_memory_files.sql", import.meta.url)
];

function normalize(sql) {
  return sql
    .replace(/^\s*--.*$/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

test("Turso schema stays in sync with all source migrations", async () => {
  const [schema, ...migrations] = await Promise.all([
    readFile(new URL("./turso-schema.sql", import.meta.url), "utf8"),
    ...files.map((file) => readFile(file, "utf8"))
  ]);

  assert.equal(normalize(schema), normalize(migrations.join("\n")));
});
