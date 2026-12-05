import test from "node:test";
import assert from "node:assert/strict";
import { createD1Adapter } from "./d1-adapter.mjs";

test("D1 adapter binds values and maps libSQL rows by column name", async () => {
  const calls = [];
  const client = {
    async execute(input) {
      calls.push(input);
      return {
        columns: ["id", "title", "optional"],
        rows: [{ id: "p1", title: "Dahab", optional: null }],
        rowsAffected: 1,
        lastInsertRowid: 7n
      };
    }
  };
  const db = createD1Adapter(client);
  const result = await db.prepare("SELECT * FROM projects WHERE id = ?")
    .bind("p1").all();

  assert.deepEqual(calls, [{ sql: "SELECT * FROM projects WHERE id = ?", args: ["p1"] }]);
  assert.deepEqual(result.results, [{ id: "p1", title: "Dahab", optional: null }]);
  assert.equal(result.meta.changes, 1);
});

test("D1 adapter supports positional libSQL rows and first()", async () => {
  let calls = 0;
  const client = {
    async execute() {
      calls += 1;
      return {
        columns: ["id", "title"],
        rows: calls === 1 ? [["p2", "Second"]] : [],
        rowsAffected: 0
      };
    }
  };
  const db = createD1Adapter(client);

  assert.deepEqual(await db.prepare("SELECT id, title FROM projects").first(), {
    id: "p2",
    title: "Second"
  });
  assert.equal(await db.prepare("SELECT id FROM projects WHERE id = ?").bind("missing").first(), null);
});

test("D1 adapter exposes D1-compatible run metadata", async () => {
  const client = {
    async execute() {
      return { rowsAffected: 2, lastInsertRowid: 42n };
    }
  };
  const db = createD1Adapter(client);
  const result = await db.prepare("UPDATE projects SET title = ?").bind("Updated").run();

  assert.equal(result.success, true);
  assert.equal(result.meta.changes, 2);
  assert.equal(result.meta.last_row_id, 42n);
});
