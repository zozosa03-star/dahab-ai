export function createD1Adapter(client) {
  if (!client || typeof client.execute !== "function") {
    throw new TypeError("A libSQL client with execute() is required.");
  }

  return {
    prepare(sql) {
      let args = [];
      const statement = {
        bind(...values) {
          args = values;
          return statement;
        },
        async run() {
          const result = await client.execute({ sql, args });
          return {
            success: true,
            meta: {
              changes: Number(result.rowsAffected ?? 0),
              last_row_id: result.lastInsertRowid
            }
          };
        },
        async all() {
          const result = await client.execute({ sql, args });
          const rows = (result.rows ?? []).map((row) =>
            Object.fromEntries((result.columns ?? []).map((column, index) => {
              const namedValue = row[column];
              return [column, namedValue !== undefined ? namedValue : row[index]];
            }))
          );
          return {
            success: true,
            results: rows,
            meta: { changes: Number(result.rowsAffected ?? 0) }
          };
        },
        async first() {
          const result = await client.execute({ sql, args });
          const row = result.rows?.[0];
          if (!row) return null;
          return Object.fromEntries((result.columns ?? []).map((column, index) => {
            const namedValue = row[column];
            return [column, namedValue !== undefined ? namedValue : row[index]];
          }));
        }
      };
      return statement;
    }
  };
}
