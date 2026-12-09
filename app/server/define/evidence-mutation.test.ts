import { describe, expect, it, vi } from 'vitest';
import { definitionEvidenceDatabase, memoryEvidenceMutation } from './evidence-mutation.js';
import type { Postgres } from '../store/postgres.js';

function barrier(): { readonly promise: Promise<void>; readonly resolve: () => void } {
  let resolve = (): void => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('definition evidence mutations', () => {
  it('releases a failed mutation and preserves per-assessment ordering', async () => {
    const mutate = memoryEvidenceMutation();
    const entered = barrier();
    const release = barrier();
    const order: string[] = [];
    const first = mutate('a', async () => {
      entered.resolve();
      await release.promise;
      throw new Error('write refused');
    });
    const failure = expect(first).rejects.toThrow('write refused');
    await entered.promise;
    const second = mutate('a', () => Promise.resolve(order.push('second')));
    await mutate('b', () => Promise.resolve(order.push('independent')));
    expect(order).toEqual(['independent']);
    release.resolve();
    await Promise.all([failure, second]);
    expect(order).toEqual(['independent', 'second']);
  });

  it('uses the lock connection for store reads, writes and nested store sessions', async () => {
    const query = vi.fn(() => Promise.resolve({ rows: [] as never[] }));
    const poolQuery = vi.fn(() => Promise.resolve({ rows: [] as never[] }));
    const committed = barrier();
    const allowCommit = barrier();
    const database: Postgres = {
      schema: 'fixture',
      query: poolQuery,
      end: () => Promise.resolve(),
      async session(work) {
        const result = await work({ query });
        committed.resolve();
        await allowCommit.promise;
        return result;
      },
    };
    const { db, mutate } = definitionEvidenceDatabase(database);
    let complete = false;
    const protectedWork = mutate('a', async () => {
      await db.query('read definition');
      await db.session!(async (sql) => {
        await sql.query('write answer');
      });
      return 42;
    }).then((result) => {
      complete = true;
      return result;
    });
    await committed.promise;
    expect(complete).toBe(false);
    expect(poolQuery).not.toHaveBeenCalled();
    expect(query.mock.calls).toEqual([
      ['select pg_advisory_xact_lock(hashtextextended($1::text, 0))', ['waf.definition-evidence.fixture.a']],
      ['read definition', undefined],
      ['write answer', undefined],
    ]);
    await db.query('independent read');
    expect(poolQuery).toHaveBeenCalledWith('independent read', undefined);
    allowCommit.resolve();
    await expect(protectedWork).resolves.toBe(42);
  });

  it('propagates a lost transaction and never falls back to the pool', async () => {
    const poolQuery = vi.fn(() => Promise.resolve({ rows: [] as never[] }));
    const query = vi
      .fn((): Promise<{ rows: never[] }> => Promise.resolve({ rows: [] }))
      .mockResolvedValueOnce({ rows: [] })
      .mockRejectedValue(new Error('transaction connection lost'));
    const database: Postgres = {
      schema: 'fixture',
      query: poolQuery,
      end: () => Promise.resolve(),
      session: (work) => work({ query }),
    };
    const { db, mutate } = definitionEvidenceDatabase(database);
    await expect(mutate('a', () => db.query('write answer'))).rejects.toThrow('transaction connection lost');
    expect(poolQuery).not.toHaveBeenCalled();
  });

  it('rejects a transaction whose caller swallowed a statement failure', async () => {
    let calls = 0;
    const database: Postgres = {
      schema: 'fixture',
      query: () => Promise.resolve({ rows: [] }),
      end: () => Promise.resolve(),
      session: (work) =>
        work({
          query: () => (++calls === 1 ? Promise.resolve({ rows: [] }) : Promise.reject(new Error('statement refused'))),
        }),
    };
    const { db, mutate } = definitionEvidenceDatabase(database);
    await expect(
      mutate('a', async () => {
        await db.query('best effort read').catch(() => undefined);
        return 'must not claim success';
      })
    ).rejects.toThrow('statement refused');
  });
});
