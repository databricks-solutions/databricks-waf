import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { openPostgres, type Postgres } from '../store/postgres.js';
import { definitionEvidenceDatabase } from './evidence-mutation.js';

// No application rows or schemas: unique advisory keys isolate this test from customer activity.
describe.skipIf(!process.env.LAKEBASE_ENDPOINT?.startsWith('projects/'))('definition evidence on Lakebase', () => {
  it('coordinates separate guards and keeps protected I/O on the lock connection', async () => {
    const schema = `waf_evidence_test_${randomUUID().replaceAll('-', '')}`;
    const env = { ...process.env, WAF_PG_SCHEMA: schema };
    const connections: Postgres[] = [];
    let release = (): void => undefined;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    let entered = (): void => undefined;
    const holding = new Promise<void>((done) => {
      entered = done;
    });
    let first: Promise<unknown> | undefined;
    let second: Promise<unknown> | undefined;
    try {
      const raw = await openPostgres({ env, ensureSchema: false });
      connections.push(raw);
      const otherRaw = await openPostgres({ env, ensureSchema: false });
      connections.push(otherRaw);
      const one = definitionEvidenceDatabase(raw);
      const two = definitionEvidenceDatabase(otherRaw);
      let secondEntered = false;
      first = one.mutate('assessment', async () => {
        const { rows } = await one.db.query<{ pid: number }>('select pg_backend_pid() as pid');
        const lock = await one.db.query<{ pid: number }>(
          "select pid from pg_locks where locktype = 'advisory' and granted and pid = pg_backend_pid()"
        );
        expect(lock.rows.map((row) => row.pid)).toContain(rows[0]?.pid);
        entered();
        await gate;
        await one.db.session!(async (sql) => {
          expect((await sql.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]?.pid).toBe(rows[0]?.pid);
        });
      });
      await holding;
      second = two.mutate('assessment', () => {
        secondEntered = true;
        return Promise.resolve();
      });
      await vi.waitFor(
        async () => {
          const { rows } = await otherRaw.query<{ waiting: string }>(
            `select count(*)::text as waiting from pg_locks
           where locktype = 'advisory' and not granted
           and classid = ((hashtextextended($1::text, 0) >> 32) & 4294967295)::oid
           and objid = (hashtextextended($1::text, 0) & 4294967295)::oid`,
            [`waf.definition-evidence.${schema}.assessment`]
          );
          expect(Number(rows[0]?.waiting)).toBe(1);
        },
        { timeout: 20_000, interval: 100 }
      );
      expect(secondEntered).toBe(false);
      release();
      await Promise.all([first, second]);
      expect(secondEntered).toBe(true);
      await expect(one.mutate('assessment', () => Promise.reject(new Error('rollback fixture')))).rejects.toThrow(
        'rollback fixture'
      );
      await expect(two.mutate('assessment', () => two.db.query('select 1'))).resolves.toMatchObject({
        rows: [{ '?column?': 1 }],
      });
    } finally {
      release();
      await Promise.allSettled([first, second]);
      await Promise.all(connections.map((db) => db.end()));
    }
  }, 90_000);
});
