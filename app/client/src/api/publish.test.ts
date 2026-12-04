// Publishing from automated evidence is several writes, so it can stop part-way. These tests hold
// what the button promises across that: pillars are written in order and once, a pillar somebody
// else recorded counts as done, a refusal stops the pass with the server's own sentence, trying
// again continues with what is still open, and the last write hands back the published report.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { readReview, writePillarDecision, type PillarWrite } from './hooks';
import { recordInTurn, reviewPillarIds, undecided, type InTurnProgress } from './publish';
import type { AssessmentResult, AssessmentReview, PillarReview } from './types';

const PILLARS = ['cost-optimization', 'reliability', 'security-compliance-and-privacy'] as const;

function pillar(pillarId: string, kind: PillarReview['kind'] = 'skipped'): PillarReview {
  return {
    id: `record-${pillarId}`,
    reviewId: 'review-1',
    runId: 'run-1',
    pillarId,
    kind,
    ...(kind === 'skipped' ? { unresolvedControlIds: [] } : { attestationIds: [] }),
    by: 'owner@example.com',
    at: '2026-12-03T00:00:00.000Z',
  };
}

const RESULT: AssessmentResult = {
  id: 'result-1',
  reviewId: 'review-1',
  runId: 'run-1',
  finalisedBy: 'owner@example.com',
  finalisedAt: '2026-12-03T00:01:00.000Z',
  pillars: PILLARS.map((one) => pillar(one)),
  attestationIds: [],
};

function review(recorded: readonly string[] = [], result?: AssessmentResult): AssessmentReview {
  return {
    id: 'review-1',
    runId: 'run-1',
    openedBy: 'owner@example.com',
    openedAt: '2026-12-03T00:00:00.000Z',
    definitionId: 'assessment-1',
    selectedPillars: [...PILLARS],
    pillars: recorded.map((one) => pillar(one)),
    answers: [],
    ...(result != null ? { result } : {}),
    durable: true,
  };
}

/** A server that records each write onto its own copy, and refuses the pillars it is told to. */
function server(options: { refuse?: ReadonlySet<string>; alreadyRecorded?: ReadonlySet<string> } = {}) {
  let stored = review();
  const writes: string[] = [];
  const write = (pillarId: string): Promise<PillarWrite> => {
    writes.push(pillarId);
    if (options.alreadyRecorded?.has(pillarId) === true) {
      // Somebody else got there first: the store has it, and this write is refused as a duplicate.
      stored = { ...stored, pillars: [...stored.pillars, pillar(pillarId)] };
      return Promise.resolve({
        error: `This review already has a record for ${pillarId}. A confirm or a skip is written once.`,
      });
    }
    if (options.refuse?.has(pillarId) === true) {
      return Promise.resolve({ error: 'The review could not be saved, so no decision was accepted.', code: 'x' });
    }
    const pillars = [...stored.pillars, pillar(pillarId)];
    const complete = PILLARS.every((one) => pillars.some((record) => record.pillarId === one));
    stored = { ...stored, pillars, ...(complete ? { result: RESULT } : {}) };
    return Promise.resolve({ written: stored });
  };
  return {
    writes,
    write,
    reread: () => Promise.resolve(stored),
    get stored() {
      return stored;
    },
  };
}

describe('the pillars a pass writes', () => {
  it('keeps the given order and leaves out every pillar that already has a record', () => {
    expect(undecided(PILLARS, review(['reliability']))).toEqual([
      'cost-optimization',
      'security-compliance-and-privacy',
    ]);
    expect(undecided(PILLARS, review(PILLARS))).toEqual([]);
  });

  it('reads a review in catalogue order, its own selection where it carries one', () => {
    const catalogue = ['cost-optimization', 'data-and-ai-governance', 'reliability', 'security-compliance-and-privacy'];
    expect(
      reviewPillarIds({ selectedPillars: ['security-compliance-and-privacy', 'cost-optimization'] }, catalogue)
    ).toEqual(['cost-optimization', 'security-compliance-and-privacy']);
    expect(reviewPillarIds({}, catalogue)).toEqual(catalogue);
  });
});

describe('recording every open pillar in turn', () => {
  it('writes each open pillar once, in order, and hands back the report the last write produced', async () => {
    const fake = server();
    const progress: InTurnProgress[] = [];
    const seen: AssessmentReview[] = [];

    const outcome = await recordInTurn(review(), PILLARS, {
      write: fake.write,
      reread: fake.reread,
      onProgress: (one) => progress.push(one),
      onWritten: (one) => seen.push(one),
    });

    expect(fake.writes).toEqual([...PILLARS]);
    expect(outcome?.kind).toBe('published');
    expect(outcome?.kind === 'published' ? outcome.result.id : undefined).toBe('result-1');
    expect(progress.map((one) => [one.done, one.current])).toEqual([
      [0, 'cost-optimization'],
      [1, 'reliability'],
      [2, 'security-compliance-and-privacy'],
      [3, undefined],
    ]);
    expect(progress.every((one) => one.total === 3)).toBe(true);
    expect(seen).toHaveLength(3);
  });

  it('starts from the pillars the review already records rather than writing them again', async () => {
    const fake = server();
    await fake.write('cost-optimization');
    fake.writes.length = 0;

    const outcome = await recordInTurn(fake.stored, PILLARS, { write: fake.write, reread: fake.reread });

    expect(fake.writes).toEqual(['reliability', 'security-compliance-and-privacy']);
    expect(outcome?.kind).toBe('published');
  });

  it('counts a pillar somebody else recorded first as done and carries on', async () => {
    const fake = server({ alreadyRecorded: new Set(['reliability']) });

    const outcome = await recordInTurn(review(), PILLARS, { write: fake.write, reread: fake.reread });

    expect(fake.writes).toEqual([...PILLARS]);
    expect(outcome?.kind).toBe('published');
  });

  it('stops at the first refusal with the server sentence, and a retry continues with what is open', async () => {
    const refuse = new Set(['reliability']);
    const fake = server({ refuse });

    const first = await recordInTurn(review(), PILLARS, { write: fake.write, reread: fake.reread });

    expect(first).toEqual({
      kind: 'stopped',
      review: fake.stored,
      pillarId: 'reliability',
      message: 'The review could not be saved, so no decision was accepted.',
    });
    expect(fake.writes).toEqual(['cost-optimization', 'reliability']);
    expect(undecided(PILLARS, fake.stored)).toEqual(['reliability', 'security-compliance-and-privacy']);

    refuse.clear();
    fake.writes.length = 0;
    const second = await recordInTurn(first?.review ?? review(), PILLARS, { write: fake.write, reread: fake.reread });

    expect(fake.writes).toEqual(['reliability', 'security-compliance-and-privacy']);
    expect(second?.kind).toBe('published');
  });

  it('keeps the refused sentence when the stored review cannot be read again', async () => {
    const fake = server({ refuse: new Set(['cost-optimization']) });

    const outcome = await recordInTurn(review(), PILLARS, {
      write: fake.write,
      reread: () => Promise.resolve(undefined),
    });

    expect(outcome?.kind).toBe('stopped');
    expect(outcome?.kind === 'stopped' ? outcome.message : '').toContain('no decision was accepted');
  });

  it('publishes without writing when the review already has its report', async () => {
    const fake = server();

    const outcome = await recordInTurn(review(PILLARS, RESULT), PILLARS, { write: fake.write, reread: fake.reread });

    expect(fake.writes).toEqual([]);
    expect(outcome?.kind).toBe('published');
  });

  it('records without publishing when the pillars asked for are only some of the review', async () => {
    const fake = server();

    const outcome = await recordInTurn(review(), ['cost-optimization'], { write: fake.write, reread: fake.reread });

    expect(fake.writes).toEqual(['cost-optimization']);
    expect(outcome?.kind).toBe('recorded');
  });

  it('never writes one pillar twice in a pass, even when an accepted write does not show it', async () => {
    const writes: string[] = [];
    const stuck = review();

    const outcome = await recordInTurn(stuck, PILLARS, {
      write: (pillarId) => {
        writes.push(pillarId);
        return Promise.resolve({ written: stuck });
      },
      reread: () => Promise.resolve(stuck),
    });

    expect(writes).toEqual(['cost-optimization']);
    expect(outcome?.kind).toBe('stopped');
  });

  it('still hands back a report the last write produced after the caller has gone, without telling the page', async () => {
    const fake = server();
    await fake.write('cost-optimization');
    await fake.write('reliability');
    let live = true;
    const seen: AssessmentReview[] = [];

    const outcome = await recordInTurn(fake.stored, PILLARS, {
      write: (pillarId) => {
        live = false;
        return fake.write(pillarId);
      },
      reread: fake.reread,
      live: () => live,
      onWritten: (one) => seen.push(one),
    });

    expect(outcome?.kind).toBe('published');
    expect(seen).toEqual([]);
  });

  it('starts no write once the caller has gone', async () => {
    const fake = server();
    let live = true;

    const outcome = await recordInTurn(review(), PILLARS, {
      write: (pillarId) => {
        live = false;
        return fake.write(pillarId);
      },
      reread: fake.reread,
      live: () => live,
    });

    expect(outcome).toBeUndefined();
    expect(fake.writes).toEqual(['cost-optimization']);
  });
});

describe('one pillar write over the wire', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('posts to the scoped skip route and returns the review the server wrote', async () => {
    const calls: { path: string; method?: string }[] = [];
    vi.stubGlobal('fetch', (path: string, init?: RequestInit) => {
      calls.push({ path, ...(init?.method != null ? { method: init.method } : {}) });
      return Promise.resolve({
        ok: true,
        status: 201,
        json: () => Promise.resolve(review(['reliability'])),
      } as Response);
    });

    const outcome = await writePillarDecision('review-1', 'reliability', 'skip', 'assessment-1');

    expect(calls).toEqual([
      { path: '/api/reviews/review-1/pillars/reliability/skip?definitionId=assessment-1', method: 'POST' },
    ]);
    expect(outcome.written?.pillars.map((one) => one.pillarId)).toEqual(['reliability']);
  });

  it('returns the server sentence and code for a refusal rather than throwing', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve({
        ok: false,
        status: 409,
        statusText: 'Conflict',
        json: () => Promise.resolve({ error: 'pillar-not-selected', message: 'reliability was not selected.' }),
      } as Response)
    );

    const outcome = await writePillarDecision('review-1', 'reliability', 'confirm', 'assessment-1');

    expect(outcome).toEqual({ error: 'reliability was not selected.', code: 'pillar-not-selected' });
  });

  it('turns a network failure into a sentence', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('The network went away.')));

    expect(await writePillarDecision('review-1', 'reliability', 'skip', null)).toEqual({
      error: 'The network went away.',
    });
  });

  it('reads the stored review through the scoped route, and nothing when it cannot', async () => {
    const paths: string[] = [];
    vi.stubGlobal('fetch', (path: string) => {
      paths.push(path);
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(review(['reliability'])),
      } as Response);
    });

    expect((await readReview('review-1', 'assessment-1'))?.pillars).toHaveLength(1);
    expect(paths).toEqual(['/api/reviews/review-1?definitionId=assessment-1']);
    expect(await readReview('review-1', undefined)).toBeUndefined();

    vi.stubGlobal('fetch', () => Promise.reject(new Error('down')));
    expect(await readReview('review-1', 'assessment-1')).toBeUndefined();
  });
});
