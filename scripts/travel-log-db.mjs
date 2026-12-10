import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { logPostgresOptions, postgresLogStore } from '../server/travel-log-postgres.js';

export function logDatabaseAction(args, env) {
  if (!args.length || args.length === 1 && args[0] === '--plan') return 'plan';
  if (args.length === 1 && args[0] === '--check') {
    if (!logPostgresOptions(env)) throw Error('approved_database_configuration_required');
    return 'check';
  }
  if (args.length === 2 && args.includes('--apply') && args.includes('--confirm=quick-log-schema-v1')) {
    if (env.TRAVEL_LOG_MIGRATION_APPROVED !== 'true' || !logPostgresOptions({ ...env, TRAVEL_LOG_DATABASE_URL: env.TRAVEL_LOG_MIGRATION_DATABASE_URL })) throw Error('separate_migration_approval_required');
    return 'apply';
  }
  throw Error('invalid_database_command');
}
async function main() {
  let action;
  try { action = logDatabaseAction(process.argv.slice(2), process.env); }
  catch (error) { console.error(error.message); process.exitCode = 1; return; }
  if (action === 'plan') { console.log('Quick Log schema v1: separate PostgreSQL database; private records + BYTEA originals. No connection or writes performed. Apply requires separate migration approval, a migration-role URL and --apply --confirm=quick-log-schema-v1.'); return; }
  const options = logPostgresOptions({ ...process.env, ...(action === 'apply' && { TRAVEL_LOG_DATABASE_URL: process.env.TRAVEL_LOG_MIGRATION_DATABASE_URL }) });
  const { Pool } = await import('pg'); const pool = new Pool(options); pool.on('error', () => {});
  try {
    if (action === 'apply') await pool.query(await readFile(new URL('../migrations/travel-quick-log/001_records.sql', import.meta.url), 'utf8'));
    await postgresLogStore(pool).ready();
    console.log(action === 'apply' ? 'Quick Log schema v1 applied and verified.' : 'Quick Log schema v1 verified (read-only check).');
  } catch { console.error('database_operation_failed: connection/schema/role must be checked securely; credentials and server exception text are omitted.'); process.exitCode = 1; }
  finally { await pool.end(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
