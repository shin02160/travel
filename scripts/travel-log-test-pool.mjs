// Single-connection PostgreSQL test engine bridge. Never used by deployed APIs.
export function serialPostgresTestPool(engine) {
  let tail = Promise.resolve();
  const connect = async () => {
    const previous = tail; let release;
    tail = new Promise(ok => { release = ok; }); await previous;
    return { query: (sql, args) => engine.query(sql, args), release };
  };
  return { connect, async query(sql, args) { const client = await connect(); try { return await client.query(sql, args); } finally { client.release(); } }, end: () => engine.close() };
}
