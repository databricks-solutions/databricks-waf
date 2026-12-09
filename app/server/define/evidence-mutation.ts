import { AsyncLocalStorage } from 'node:async_hooks';
import type { Sql } from '../store/postgres.js';
import type { Postgres } from '../store/postgres.js';

/** Serialize the definition/answer read-check-write boundary. Unscoped answers have no journey. */
export type DefinitionEvidenceMutation = <T>(definitionId: string | undefined, work: () => Promise<T>) => Promise<T>;

export function memoryEvidenceMutation(): DefinitionEvidenceMutation {
  const waiting = new Map<string, Promise<void>>();
  return async (id, work) => {
    if (id == null) return work();
    const before = waiting.get(id) ?? Promise.resolve();
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const tail = before.then(() => gate);
    waiting.set(id, tail);
    await before;
    try {
      return await work();
    } finally {
      release();
      if (waiting.get(id) === tail) waiting.delete(id);
    }
  };
}

/** Bind every protected store call to the transaction that owns the cross-instance lock. */
export function definitionEvidenceDatabase(database: Postgres): {
  readonly db: Postgres;
  readonly mutate: DefinitionEvidenceMutation;
} {
  const current = new AsyncLocalStorage<Sql>();
  const db: Postgres = {
    schema: database.schema,
    end: () => database.end(),
    query: (text, values) => (current.getStore() ?? database).query(text, values),
    async session(work) {
      const sql = current.getStore();
      if (sql != null) return work(sql);
      if (database.session == null) throw new Error('Definition evidence mutations require a transactional database.');
      return database.session(work);
    },
  };
  const mutate: DefinitionEvidenceMutation = async (id, work) => {
    if (id == null) return work();
    if (database.session == null) throw new Error('Definition evidence mutations require a transactional database.');
    return database.session(async (sql) => {
      await sql.query('select pg_advisory_xact_lock(hashtextextended($1::text, 0))', [
        `waf.definition-evidence.${database.schema}.${id}`,
      ]);
      let failed = false;
      let failure: unknown;
      const bound: Sql = {
        async query(text, values) {
          try {
            return await sql.query(text, values);
          } catch (cause) {
            failed = true;
            failure = cause;
            throw cause;
          }
        },
        session: (nested) => nested(bound),
      };
      const result = await current.run(bound, work);
      // Some read paths intentionally degrade on failure. A failed statement still aborts Postgres.
      if (failed) throw failure;
      return result;
    });
  };
  return { db, mutate };
}

// Shared by route modules on the explicit in-memory/demo path. Production injects the database guard.
export const inMemoryEvidenceMutation = memoryEvidenceMutation();
