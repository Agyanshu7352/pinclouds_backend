import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';

declare global {
  // eslint-disable-next-line no-var
  var __pincloudsPgCA: string | undefined;
  var __pincloudsPgPool: Pool | undefined;
}

export function isPostgresConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  return Boolean(url && (url.startsWith('postgres://') || url.startsWith('postgresql://')));
}

function getPool(): Pool {
  if (globalThis.__pincloudsPgPool && globalThis.__pincloudsPgCA !== process.env.DATABASE_CA_PEM) {
    void globalThis.__pincloudsPgPool.end().catch(() => undefined);
    globalThis.__pincloudsPgPool = undefined;
  }
  if (!globalThis.__pincloudsPgPool) {
    globalThis.__pincloudsPgCA = process.env.DATABASE_CA_PEM;
    const connectionString = process.env.DATABASE_URL?.trim();
    if (!connectionString) {
      throw new Error('DATABASE_URL is not configured for Supabase PostgreSQL');
    }

    const url = new URL(connectionString);
    const requiresSsl = process.env.NODE_ENV === 'production' || url.searchParams.has('sslmode') ||
      /\.supabase\.(co|com)$/.test(url.hostname);
    if (requiresSsl) {
      // pg connection-string SSL options override the explicit certificate policy.
      for (const name of ['sslmode','ssl','sslrootcert','sslcert','sslkey','uselibpqcompat']) url.searchParams.delete(name);
    }

    globalThis.__pincloudsPgPool = new Pool({
      connectionString: url.toString(),
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
      ssl: requiresSsl ? { rejectUnauthorized: true, ca: process.env.DATABASE_CA_PEM?.replace(/\\n/g, '\n') } : undefined,
    });
  }
  return globalThis.__pincloudsPgPool;
}

// Ingestion spans multiple repository calls which must see the same uncommitted rows.
const ingestionTransaction = new AsyncLocalStorage<{ client: PoolClient; pending: Promise<void>; afterCommit: Set<() => Promise<void>> }>();

export async function afterIngestionCommit(action: () => Promise<void>) {
  const transaction = ingestionTransaction.getStore();
  if (transaction) transaction.afterCommit.add(action);
  else await action();
}

export async function withIngestionTransaction<T>(keys: string[], work: () => Promise<T>): Promise<T> {
  const afterCommit = new Set<() => Promise<void>>();
  const result = await withTransaction(async client => {
    // Lock in a consistent order when concurrent uploads share a checksum or identity.
    await client.query(
      'SELECT pg_advisory_xact_lock(k) FROM (SELECT DISTINCT hashtextextended(key, 0) AS k FROM unnest($1::text[]) AS key ORDER BY k) locks',
      [keys]
    );
    return ingestionTransaction.run({ client, afterCommit, pending: Promise.resolve() }, work);
  });
  for (const action of afterCommit) await action();
  return result;
}

export async function dbQuery<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: any[] = []
): Promise<QueryResult<T>> {
  const tx = ingestionTransaction.getStore();
  if (!tx) return getPool().query<T>(text, params);
  // Hydration reads can run in parallel on the pool, but a transaction has one connection.
  const query = tx.pending.then(() => tx.client.query<T>(text, params));
  tx.pending = query.then(() => undefined, () => undefined);
  return query;
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const active = ingestionTransaction.getStore();
  if (active) return fn(active.client);
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function checkPostgresConnection(): Promise<{
  ok: boolean;
  latencyMs?: number;
  error?: string;
}> {
  if (!isPostgresConfigured()) {
    return { ok: false, error: 'DATABASE_URL not configured' };
  }
  const start = Date.now();
  try {
    await dbQuery('SELECT 1 AS ok');
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'PostgreSQL connection failed' };
  }
}
