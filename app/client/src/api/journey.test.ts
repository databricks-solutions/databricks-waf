// Starting an assessment in one action, held to its order and its bodies.
//
// The start spans several renders and four requests, and every way it can go wrong was a real
// possibility before it existed: navigating before the shell knows the new assessment (which shows
// "This assessment is no longer available" about the thing just made), starting a second run while one
// is going, swallowing a refused run on a page the person had already left, and a create quietly
// deleting the author's unfinished setup. Each has a case here, run against scripted ports rather than
// a renderer, the way the run follower in hooks.test.ts is.

import { describe, expect, it } from 'vitest';
import { confirmedScanRequest } from '../components/RunScanDialog';
import { journeyOf } from './assessment-choice';
import {
  draftContentOf,
  failureFrom,
  journeyDestination,
  journeyOfDefinition,
  questionCounts,
  questionsIn,
  questionsPath,
  quickStartDraft,
  quickStartName,
  runJourney,
  savedRunRequest,
  standingFrom,
  startNewJourney,
  type JourneyPorts,
  type JourneyTiming,
} from './journey';
import type {
  AssessmentDefinition,
  AttestableRequirement,
  Attestations,
  ScanHistory,
  ScanSummary,
  SetupDraft,
} from './types';

/** Short enough to run instantly, long enough that a timeout is a handful of ticks. */
const FAST: JourneyTiming = { listEveryMs: 1, listWithinMs: 5, admitEveryMs: 1, admitWithinMs: 5 };

interface Reply {
  readonly status?: number;
  readonly body?: unknown;
}

interface World {
  /** Replies by `METHOD /path`, consumed in order; the last one repeats. */
  readonly replies?: Readonly<Record<string, readonly Reply[]>>;
  /** Assessments the provider already lists. */
  readonly listed?: readonly string[];
  /** What a reload makes the provider list, after this many waits. */
  readonly listsAfterReload?: { readonly ids: readonly string[]; readonly afterWaits: number };
  /** What the provider reports once the run has been asked for. */
  readonly afterRun?: { readonly scanning: boolean; readonly scanError?: string };
  /** What the provider was already saying before anything was pressed. */
  readonly scanErrorBefore?: string;
  readonly live?: () => boolean;
  /** How long each request takes on the scripted clock. */
  readonly latencyMs?: number;
  /** Requests that fail before any answer, by `METHOD /path`, with the error they throw. */
  readonly throws?: Readonly<Record<string, Error>>;
}

function world(setup: World = {}) {
  const events: string[] = [];
  const requests: { readonly method: string; readonly path: string; readonly body?: unknown }[] = [];
  const queues = new Map(Object.entries(setup.replies ?? {}).map(([key, replies]) => [key, [...replies]]));
  const provider = { listed: [...(setup.listed ?? [])], scanning: false, scanError: setup.scanErrorBefore };
  let reloadAt: number | undefined;
  let waits = 0;
  let time = 0;

  const ports: JourneyPorts = {
    fetch: (path, init) => {
      const method = init?.method ?? 'GET';
      requests.push({
        method,
        path,
        ...(typeof init?.body === 'string' ? { body: JSON.parse(init.body) as unknown } : {}),
      });
      time += setup.latencyMs ?? 0;
      const thrown = setup.throws?.[`${method} ${path}`];
      if (thrown != null) return Promise.reject(thrown);
      const queue = queues.get(`${method} ${path}`);
      const reply = queue == null ? undefined : queue.length > 1 ? queue.shift() : queue[0];
      if (reply == null) return Promise.resolve(new Response(JSON.stringify({ error: 'unscripted' }), { status: 500 }));
      return Promise.resolve(
        new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status ?? 200 })
      );
    },
    reloadDefinitions: () => {
      events.push('reload');
      reloadAt = waits;
    },
    setChosen: (chosen) => events.push(`choose ${chosen.kind === 'one' ? chosen.id : chosen.kind}`),
    runScan: (request) => {
      events.push(`run ${JSON.stringify(request)}`);
      if (setup.afterRun != null) {
        provider.scanning = setup.afterRun.scanning;
        provider.scanError = setup.afterRun.scanError;
      }
    },
    navigate: (to) => events.push(`navigate ${to}`),
    provider: () => ({
      listed: provider.listed,
      scanning: provider.scanning,
      ...(provider.scanError != null ? { scanError: provider.scanError } : {}),
    }),
    wait: (ms) => {
      waits += 1;
      time += ms;
      const listing = setup.listsAfterReload;
      if (listing != null && reloadAt != null && waits - reloadAt >= listing.afterWaits) {
        provider.listed = [...provider.listed, ...listing.ids];
      }
      return Promise.resolve();
    },
    clock: () => time,
    phase: (phase) => events.push(`phase ${phase}`),
    live: setup.live ?? (() => true),
  };

  return { ports, events, requests };
}

const IDLE: Reply = { body: { running: false } };
const UNFINISHED: SetupDraft = {
  name: 'Half done',
  savedAt: '2026-12-01T10:00:00Z',
  ready: false,
  troubles: [],
  resumeAt: 'purpose',
  standing: 'new',
};
const RUNNING: Reply = { body: { running: true, actor: 'someone@example.com' } };
const CREATED: Reply = {
  status: 201,
  body: {
    id: 'd1',
    versions: [{ version: 1, attribution: { name: 'Guided assessment', owners: [] }, journey: 'guided' }],
  },
};

const CREATED_AUTOMATED: Reply = {
  status: 201,
  body: {
    id: 'd1',
    versions: [{ version: 1, attribution: { name: 'Automated assessment', owners: [] }, journey: 'automated' }],
  },
};

describe('quickStartName', () => {
  it('uses the journey name when nobody has it', () => {
    expect(quickStartName('guided', [])).toBe('Guided assessment');
    expect(quickStartName('automated', ['Guided assessment'])).toBe('Automated assessment');
  });

  it('counts on from 2 when the name is taken, skipping every number already used', () => {
    expect(quickStartName('guided', ['Guided assessment'])).toBe('Guided assessment 2');
    expect(quickStartName('guided', ['Guided assessment', 'Guided assessment 2'])).toBe('Guided assessment 3');
    expect(quickStartName('automated', ['Automated assessment', 'Automated assessment 3'])).toBe(
      'Automated assessment 2'
    );
  });

  // The same name to anybody reading the run control, so it is a collision.
  it('treats a name differing only in case or surrounding space as taken', () => {
    expect(quickStartName('guided', ['  guided ASSESSMENT '])).toBe('Guided assessment 2');
  });
});

describe('quickStartDraft', () => {
  it('writes every visible workspace, the setup’s own default window, and the journey', () => {
    const draft = quickStartDraft('automated', 'Automated assessment');
    expect(draft.measurement).toEqual({ scope: { kind: 'account' }, lookbackDays: 30 });
    expect(draft.attribution.name).toBe('Automated assessment');
    expect(draft.attribution.owners).toEqual([]);
    expect(draft.attribution.purpose).toMatch(/\.$/);
    expect(draft.journey).toBe('automated');
  });

  /*
   * Absent means every pillar the build measures, which is a different claim from naming today's
   * seven. Only a guided person's own choice narrows it; the automated journey asks nothing to narrow.
   */
  it('names pillars only when a guided person chose some, sorted', () => {
    expect(quickStartDraft('guided', 'Guided assessment').measurement.pillars).toBeUndefined();
    expect(
      quickStartDraft('guided', 'Guided assessment', ['reliability', 'cost-optimization']).measurement.pillars
    ).toEqual(['cost-optimization', 'reliability']);
    expect(quickStartDraft('automated', 'Automated assessment', ['reliability']).measurement.pillars).toBeUndefined();
  });
});

describe('where a journey continues', () => {
  it('sends automated to the Dashboard and guided to the questions, for that assessment', () => {
    expect(journeyDestination('automated', 'd 1')).toBe('/overview?definitionId=d%201');
    expect(journeyDestination('guided', 'd 1')).toBe('/answers/walk?definitionId=d+1');
    expect(questionsPath('d1')).toBe('/answers/walk?definitionId=d1');
  });

  // The run dialog's saved basis, confirmed with every pillar, is the request this must equal.
  it('starts the run with the request the run dialog sends for a saved assessment', () => {
    expect(savedRunRequest('d1')).toEqual(
      confirmedScanRequest({ basis: 'saved', definitionId: 'd1', workspaceScope: 'account', workspaces: [] })
    );
  });

  it('reads an assessment with no journey as guided, through the one reading the run control uses', () => {
    expect(journeyOf(undefined)).toBe('guided');
    const version = (journey?: 'automated' | 'guided'): AssessmentDefinition => ({
      id: 'd',
      versions: [
        {
          version: 1,
          fingerprint: 'fixture-fingerprint',
          createdAt: '2026-12-01T00:00:00Z',
          createdBy: 'owner@example.com',
          measurement: { scope: { kind: 'account' }, lookbackDays: 30 },
          attribution: { name: 'Fixture assessment', owners: [] },
          ...(journey != null ? { journey } : {}),
        },
      ],
    });
    expect(journeyOfDefinition(version())).toBe('guided');
    expect(journeyOfDefinition(version('automated'))).toBe('automated');
  });
});

describe('failureFrom', () => {
  it('reads not-a-member as not allowed, naming the group when it is known', () => {
    const failure = failureFrom(
      403,
      { error: 'not-a-member', message: 'Changing an assessment is restricted…' },
      'admins'
    );
    expect(failure).toEqual({ kind: 'not-allowed', group: 'admins', detail: 'Changing an assessment is restricted…' });
  });

  /*
   * The two other refusals are faults rather than permissions. Telling somebody to ask for a group
   * they may already be in would send them the wrong way, so they keep the server's sentence.
   */
  it('keeps the server’s sentence for the refusals that are faults rather than permissions', () => {
    expect(failureFrom(403, { error: 'membership-unknown', message: 'Could not establish…' })).toEqual({
      kind: 'failed',
      detail: 'Could not establish…',
    });
    expect(failureFrom(403, { error: 'identity-mismatch', message: 'The identity forwarded…' }).kind).toBe('failed');
  });

  it('reads the run lock as a run in progress, and anything else as the server’s own words', () => {
    expect(failureFrom(409, { error: 'scan-in-progress', message: 'A scan is running.' })).toEqual({ kind: 'busy' });
    expect(failureFrom(400, { error: 'invalid-definition', message: 'A name is required.' })).toEqual({
      kind: 'failed',
      detail: 'A name is required.',
    });
    expect(failureFrom(500, undefined)).toEqual({ kind: 'failed', detail: 'The request failed with status 500.' });
  });
});

describe('startNewJourney', () => {
  it('creates, waits for the provider to list it, selects it, runs it and opens the questions', async () => {
    const { ports, events, requests } = world({
      replies: {
        'GET /api/scan/status': [IDLE, IDLE, RUNNING],
        'GET /api/definitions/drafts': [{ body: { drafts: [], durable: false } }],
        'POST /api/definitions': [CREATED],
      },
      listsAfterReload: { ids: ['d1'], afterWaits: 2 },
      afterRun: { scanning: true },
    });

    const outcome = await startNewJourney({ journey: 'guided', taken: ['Guided assessment'] }, ports, FAST);

    expect(outcome).toEqual({ kind: 'started', definitionId: 'd1', to: '/answers/walk?definitionId=d1' });
    // The order is the contract: nothing is selected before it is listed, and nothing navigates before
    // the run has been asked for.
    expect(events).toEqual([
      'phase checking',
      'phase creating',
      'phase opening',
      'reload',
      'choose d1',
      'phase starting',
      'run {"definitionId":"d1"}',
      'navigate /answers/walk?definitionId=d1',
    ]);

    const create = requests.find((one) => one.method === 'POST' && one.path === '/api/definitions');
    expect(create?.body).toEqual({
      measurement: { scope: { kind: 'account' }, lookbackDays: 30 },
      attribution: { name: 'Guided assessment 2', purpose: expect.any(String) as string, owners: [] },
      journey: 'guided',
    });
  });

  it('opens the Dashboard for an automated start', async () => {
    const { ports, events } = world({
      replies: {
        'GET /api/scan/status': [IDLE, RUNNING],
        'GET /api/definitions/drafts': [{ body: { drafts: [], durable: false } }],
        'POST /api/definitions': [CREATED_AUTOMATED],
      },
      listsAfterReload: { ids: ['d1'], afterWaits: 1 },
      afterRun: { scanning: true },
    });

    const outcome = await startNewJourney({ journey: 'automated', taken: [] }, ports, FAST);

    expect(outcome).toEqual({ kind: 'started', definitionId: 'd1', to: '/overview?definitionId=d1' });
    expect(events.at(-1)).toBe('navigate /overview?definitionId=d1');
  });

  it('sends a guided person’s pillars and nothing else of theirs', async () => {
    const { ports, requests } = world({
      replies: {
        'GET /api/scan/status': [IDLE, RUNNING],
        'GET /api/definitions/drafts': [{ body: { drafts: [], durable: false } }],
        'POST /api/definitions': [CREATED],
      },
      listsAfterReload: { ids: ['d1'], afterWaits: 1 },
      afterRun: { scanning: true },
    });

    await startNewJourney({ journey: 'guided', taken: [], pillars: ['reliability', 'cost-optimization'] }, ports, FAST);

    const create = requests.find((one) => one.method === 'POST' && one.path === '/api/definitions');
    expect((create?.body as { measurement: { pillars?: string[] } }).measurement.pillars).toEqual([
      'cost-optimization',
      'reliability',
    ]);
  });

  /*
   * Only one run at a time. A create followed by a refused run would leave an assessment nobody asked
   * to keep, so a run already going stops the start before anything is written.
   */
  it('creates nothing when a run is already in progress', async () => {
    const { ports, events, requests } = world({ replies: { 'GET /api/scan/status': [RUNNING] } });

    const outcome = await startNewJourney({ journey: 'guided', taken: [] }, ports, FAST);

    expect(outcome).toEqual({ kind: 'busy' });
    expect(requests.some((one) => one.method === 'POST')).toBe(false);
    expect(events.some((one) => one.startsWith('run') || one.startsWith('navigate'))).toBe(false);
  });

  it('names the assessor group when the create is refused for membership', async () => {
    const { ports, events } = world({
      replies: {
        'GET /api/scan/status': [IDLE],
        'GET /api/definitions/drafts': [{ body: { drafts: [], durable: false } }],
        'POST /api/definitions': [
          { status: 403, body: { error: 'not-a-member', message: 'Changing an assessment is restricted to admins.' } },
        ],
        'GET /api/scan/readiness': [{ body: { actor: 'a@example.com', group: 'admins', may: { start: false } } }],
      },
    });

    const outcome = await startNewJourney({ journey: 'automated', taken: [] }, ports, FAST);

    expect(outcome).toEqual({
      kind: 'not-allowed',
      group: 'admins',
      detail: 'Changing an assessment is restricted to admins.',
    });
    expect(events.some((one) => one.startsWith('reload') || one.startsWith('run'))).toBe(false);
  });

  it('still says not allowed when the group cannot be named', async () => {
    const { ports } = world({
      replies: {
        'GET /api/scan/status': [IDLE],
        'GET /api/definitions/drafts': [{ body: { drafts: [], durable: false } }],
        'POST /api/definitions': [{ status: 403, body: { error: 'not-a-member', message: 'Restricted.' } }],
        'GET /api/scan/readiness': [{ status: 503, body: { error: 'down' } }],
      },
    });

    expect(await startNewJourney({ journey: 'automated', taken: [] }, ports, FAST)).toEqual({
      kind: 'not-allowed',
      detail: 'Restricted.',
    });
  });

  /*
   * The create route forgets the author's unfinished new assessment, which is right for the setup and
   * wrong for a start that never touched that draft. It is written back, field for field.
   */
  it('puts the author’s unfinished setup back after the create', async () => {
    const unfinished: SetupDraft = {
      name: 'Q3 platform review',
      owners: ['alice@example.com'],
      scope: { kind: 'selected', workspaceIds: ['1', '2'] },
      lookbackDays: 90,
      journey: 'automated',
      savedAt: '2026-12-01T10:00:00Z',
      ready: false,
      troubles: [],
      resumeAt: 'sources',
      standing: 'new',
    };
    const { ports, requests } = world({
      replies: {
        'GET /api/scan/status': [IDLE, RUNNING],
        'GET /api/definitions/drafts': [{ body: { drafts: [unfinished], durable: true } }],
        'POST /api/definitions': [CREATED],
        'PUT /api/definitions/drafts': [{ body: { ...unfinished } }],
      },
      listsAfterReload: { ids: ['d1'], afterWaits: 1 },
      afterRun: { scanning: true },
    });

    await startNewJourney({ journey: 'guided', taken: [] }, ports, FAST);

    const put = requests.find((one) => one.method === 'PUT');
    expect(put?.body).toEqual({
      name: 'Q3 platform review',
      owners: ['alice@example.com'],
      scope: { kind: 'selected', workspaceIds: ['1', '2'] },
      lookbackDays: 90,
      journey: 'automated',
    });
    // After the create, never before it: before, the create would delete it again.
    const order = requests.map((one) => `${one.method} ${one.path}`);
    expect(order.indexOf('PUT /api/definitions/drafts')).toBeGreaterThan(order.indexOf('POST /api/definitions'));
  });

  it('leaves drafts alone when there is no unfinished new assessment', async () => {
    const revision: SetupDraft = {
      definitionId: 'other',
      fromVersion: 2,
      savedAt: '2026-12-01T10:00:00Z',
      ready: false,
      troubles: [],
      resumeAt: 'purpose',
      standing: 'current',
    };
    const { ports, requests } = world({
      replies: {
        'GET /api/scan/status': [IDLE, RUNNING],
        'GET /api/definitions/drafts': [{ body: { drafts: [revision], durable: true } }],
        'POST /api/definitions': [CREATED],
      },
      listsAfterReload: { ids: ['d1'], afterWaits: 1 },
      afterRun: { scanning: true },
    });

    await startNewJourney({ journey: 'guided', taken: [] }, ports, FAST);

    expect(requests.some((one) => one.method === 'PUT')).toBe(false);
  });

  // The server is the authority on what was created. Until it stores journeys an "automated" create
  // comes back guided, and continuing as automated would promise a publication it cannot make.
  it('continues on the journey the server recorded, not the one asked for', async () => {
    const { ports, events } = world({
      replies: {
        'GET /api/scan/status': [IDLE, RUNNING],
        'GET /api/definitions/drafts': [{ body: { drafts: [], durable: false } }],
        'POST /api/definitions': [{ status: 201, body: { id: 'd1', versions: [{ version: 1 }] } }],
      },
      listsAfterReload: { ids: ['d1'], afterWaits: 1 },
      afterRun: { scanning: true },
    });

    await startNewJourney({ journey: 'automated', taken: [] }, ports, FAST);

    expect(events.at(-1)).toBe('navigate /answers/walk?definitionId=d1');
  });

  it('puts the draft back even when the answer does not say which assessment was made', async () => {
    const { ports, requests } = world({
      replies: {
        'GET /api/scan/status': [IDLE],
        'GET /api/definitions/drafts': [{ body: { drafts: [UNFINISHED], durable: true } }],
        'POST /api/definitions': [{ status: 201, body: { unexpected: true } }],
        'PUT /api/definitions/drafts': [{ body: { ...UNFINISHED } }],
      },
    });

    const outcome = await startNewJourney({ journey: 'guided', taken: [] }, ports, FAST);

    expect(outcome.kind).toBe('failed');
    expect(requests.some((one) => one.method === 'PUT')).toBe(true);
  });

  // A request that failed on the way may have landed first, so the draft is written back, and the
  // sentence does not claim to know whether the assessment exists.
  it('puts the draft back and hedges honestly when the create times out', async () => {
    const timeout = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
    const { ports, requests } = world({
      replies: {
        'GET /api/scan/status': [IDLE],
        'GET /api/definitions/drafts': [{ body: { drafts: [UNFINISHED], durable: true } }],
        'PUT /api/definitions/drafts': [{ body: { ...UNFINISHED } }],
      },
      throws: { 'POST /api/definitions': timeout },
    });

    const outcome = await startNewJourney({ journey: 'guided', taken: [] }, ports, FAST);

    expect(outcome).toEqual({
      kind: 'failed',
      detail: 'The app did not answer in time. Open Assessments before trying again, because it may have been saved.',
    });
    expect(requests.some((one) => one.method === 'PUT')).toBe(true);
  });

  it('leaves the draft alone when the server refused the create outright', async () => {
    const { ports, requests } = world({
      replies: {
        'GET /api/scan/status': [IDLE],
        'GET /api/definitions/drafts': [{ body: { drafts: [UNFINISHED], durable: true } }],
        'POST /api/definitions': [{ status: 400, body: { error: 'invalid-definition', message: 'No.' } }],
      },
    });

    await startNewJourney({ journey: 'guided', taken: [] }, ports, FAST);

    expect(requests.some((one) => one.method === 'PUT')).toBe(false);
  });

  it('reports the server’s sentence when the create fails for another reason', async () => {
    const { ports } = world({
      replies: {
        'GET /api/scan/status': [IDLE],
        'GET /api/definitions/drafts': [{ body: { drafts: [], durable: false } }],
        'POST /api/definitions': [{ status: 503, body: { error: 'definitions-unavailable', message: 'No store.' } }],
      },
    });

    expect(await startNewJourney({ journey: 'guided', taken: [] }, ports, FAST)).toEqual({
      kind: 'failed',
      detail: 'No store.',
    });
  });
});

describe('runJourney', () => {
  it('runs an assessment the provider already lists without reading the list again', async () => {
    const { ports, events } = world({
      listed: ['d7'],
      replies: { 'GET /api/scan/status': [IDLE, RUNNING] },
      afterRun: { scanning: true },
    });

    const outcome = await runJourney({ definitionId: 'd7', journey: 'automated' }, ports, FAST);

    expect(outcome).toEqual({ kind: 'started', definitionId: 'd7', to: '/overview?definitionId=d7' });
    expect(events).not.toContain('reload');
    expect(events).toContain('choose d7');
  });

  /*
   * A refusal comes back in a second and would otherwise land on a page the person had already left,
   * so the start stays put and shows it, naming the assessment it saved so a retry runs that one.
   */
  it('stays and reports a refused run rather than navigating past it', async () => {
    const { ports, events } = world({
      listed: ['d1'],
      replies: { 'GET /api/scan/status': [IDLE] },
      afterRun: { scanning: false, scanError: 'No SQL warehouse is bound to this app.' },
    });

    const outcome = await runJourney({ definitionId: 'd1', journey: 'guided' }, ports, FAST);

    expect(outcome).toEqual({ kind: 'refused', detail: 'No SQL warehouse is bound to this app.', definitionId: 'd1' });
    expect(events.some((one) => one.startsWith('navigate'))).toBe(false);
  });

  /*
   * The provider reports the lock's 409 as nothing at all, deliberately, and the platform has been seen
   * to deliver one press as two requests: the first starts the run, the second is refused, and the
   * refusal is the answer this tab gets. So a request that ended without a refusal goes on to the
   * destination, which shows whichever run is going, rather than calling a started run "busy".
   */
  it('goes on when the request ended without a refusal, including a duplicate the lock turned away', async () => {
    const { ports, events } = world({
      listed: ['d1'],
      replies: { 'GET /api/scan/status': [IDLE, RUNNING] },
      afterRun: { scanning: false },
    });

    expect((await runJourney({ definitionId: 'd1', journey: 'automated' }, ports, FAST)).kind).toBe('started');
    expect(events.at(-1)).toBe('navigate /overview?definitionId=d1');
  });

  // A sentence from an earlier run is still on the provider, and re-selecting the same assessment does
  // not clear it. Only a new sentence after this request is this request's refusal.
  it('does not read an earlier run’s message as this run’s refusal', async () => {
    const { ports } = world({
      listed: ['d1'],
      scanErrorBefore: 'The run has finished, but its record could not be read.',
      replies: { 'GET /api/scan/status': [IDLE, RUNNING] },
      afterRun: { scanning: true, scanError: 'The run has finished, but its record could not be read.' },
    });

    expect((await runJourney({ definitionId: 'd1', journey: 'guided' }, ports, FAST)).kind).toBe('started');
  });

  it('reports leaving rather than an unlisted assessment when the page went while it waited', async () => {
    let alive = true;
    const { ports } = world({
      replies: { 'GET /api/scan/status': [IDLE] },
      live: () => {
        const was = alive;
        alive = false;
        return was;
      },
    });

    expect(await runJourney({ definitionId: 'missing', journey: 'guided' }, ports, FAST)).toEqual({ kind: 'left' });
  });

  /*
   * A budget is elapsed time. Counting waits alone let each slow status read stretch the six seconds,
   * so a server taking a second per answer held the start for minutes.
   */
  it('spends its admission budget in elapsed time, slow answers included', async () => {
    const { ports, requests } = world({
      listed: ['d1'],
      replies: { 'GET /api/scan/status': [IDLE] },
      afterRun: { scanning: true },
      latencyMs: 3,
    });

    const outcome = await runJourney({ definitionId: 'd1', journey: 'automated' }, ports, {
      ...FAST,
      admitEveryMs: 1,
      admitWithinMs: 5,
    });

    expect(outcome.kind).toBe('started');
    // One read before the run and at most two inside a five-unit budget at four units a turn.
    expect(requests.filter((one) => one.path === '/api/scan/status').length).toBeLessThanOrEqual(3);
  });

  // A slow admission is not a failed one: the request is still open, and the destination follows it.
  it('goes on to the destination when admission is merely slow', async () => {
    const { ports, events } = world({
      listed: ['d1'],
      replies: { 'GET /api/scan/status': [IDLE] },
      afterRun: { scanning: true },
    });

    const outcome = await runJourney({ definitionId: 'd1', journey: 'automated' }, ports, FAST);

    expect(outcome.kind).toBe('started');
    expect(events.at(-1)).toBe('navigate /overview?definitionId=d1');
  });

  it('says so when the list never shows the assessment, rather than navigating to an alarm', async () => {
    const { ports, events } = world({ replies: { 'GET /api/scan/status': [IDLE] } });

    const outcome = await runJourney({ definitionId: 'missing', journey: 'guided' }, ports, FAST);

    expect(outcome).toEqual({ kind: 'unlisted', definitionId: 'missing' });
    expect(events).toContain('reload');
    expect(events.some((one) => one.startsWith('choose') || one.startsWith('run'))).toBe(false);
  });

  it('starts nothing for a person who has left the page', async () => {
    const { ports, events } = world({
      listed: ['d1'],
      replies: { 'GET /api/scan/status': [IDLE] },
      live: () => false,
    });

    expect(await runJourney({ definitionId: 'd1', journey: 'guided' }, ports, FAST)).toEqual({ kind: 'left' });
    expect(events.some((one) => one.startsWith('run') || one.startsWith('navigate'))).toBe(false);
  });
});

describe('draftContentOf', () => {
  it('keeps what was written and drops what the server derives', () => {
    const content = draftContentOf({
      name: 'Half done',
      targets: [{ pillar: 'reliability', atLeast: 70 }],
      savedAt: '2026-12-01T10:00:00Z',
      ready: false,
      troubles: [{ step: 'scope', trouble: 'No lookback.' }],
      resumeAt: 'scope',
      standing: 'new',
    });
    expect(content).toEqual({ name: 'Half done', targets: [{ pillar: 'reliability', atLeast: 70 }] });
  });
});

describe('standingFrom', () => {
  const scan = (id: string, finishedAt: string, resultId?: string): ScanSummary => ({
    state: 'complete',
    actor: 'owner@example.com',
    executionMode: 'on-behalf-of-user',
    catalogueVersion: 'fixture',
    measuredPillars: [],
    freshPillars: [],
    counts: { pass: 0, partial: 0, fail: 0, unmeasurable: 0, notApplicable: 0 },
    pillarScores: {},
    id,
    finishedAt,
    startedAt: finishedAt,
    ...(resultId != null ? { resultId } : {}),
  });

  it('is never run for an empty history', () => {
    expect(standingFrom({ durable: true, scans: [] })).toEqual({ kind: 'not-run' });
  });

  // An empty list because the store could not be read is not an assessment nobody ran.
  it('is unknown when the history could not be read', () => {
    expect(standingFrom({ durable: true, scans: [], unreadable: 'The database did not answer.' })).toBeUndefined();
  });

  /*
   * The latest run decides it. A newer unpublished run in front of an older published one is not
   * "published": that would describe a run the person is no longer looking at.
   */
  it('reads the latest run, whatever order the history arrives in', () => {
    const history: ScanHistory = {
      durable: true,
      scans: [scan('old', '2026-11-01T10:00:00Z', 'r1'), scan('new', '2026-12-01T10:00:00Z')],
    };
    expect(standingFrom(history)).toEqual({ kind: 'unpublished', lastRunAt: '2026-12-01T10:00:00Z', runId: 'new' });

    const published: ScanHistory = { durable: true, scans: [scan('only', '2026-12-02T10:00:00Z', 'r9')] };
    expect(standingFrom(published)).toEqual({
      kind: 'published',
      lastRunAt: '2026-12-02T10:00:00Z',
      runId: 'only',
      resultId: 'r9',
    });
  });
});

describe('question counts', () => {
  const requirement = (
    pillarId: string,
    askedBecause: AttestableRequirement['askedBecause'],
    index: number
  ): AttestableRequirement => ({
    controlId: `control-${String(index)}`,
    pillarId,
    principleId: 'fixture-principle',
    title: 'Fixture practice',
    severity: 'medium',
    askedBecause,
    question: 'Does the team follow this practice?',
    cadenceDays: 90,
  });
  const list: Attestations = {
    durable: true,
    requirements: [
      requirement('reliability', 'no-telemetry', 1),
      requirement('reliability', 'not-authorised', 2),
      requirement('cost-optimization', 'no-telemetry', 3),
    ],
  };

  // The core set is the walk's own: `isCore`, the practice questions it asks first.
  it('counts the live list by pillar, the core set apart, and nothing when there is no list', () => {
    expect(questionCounts(list)).toEqual({
      total: 3,
      byPillar: { reliability: 2, 'cost-optimization': 1 },
      core: 2,
      coreByPillar: { reliability: 1, 'cost-optimization': 1 },
    });
    expect(questionCounts(undefined)).toBeUndefined();
  });

  it('sums the chosen pillars, the core set by default, and every pillar when none were chosen', () => {
    const counts = questionCounts(list);
    expect(questionsIn(counts, undefined)).toBe(2);
    expect(questionsIn(counts, undefined, 'all')).toBe(3);
    expect(questionsIn(counts, ['reliability'])).toBe(1);
    expect(questionsIn(counts, ['reliability'], 'all')).toBe(2);
    expect(questionsIn(counts, ['security-compliance-and-privacy'])).toBe(0);
    expect(questionsIn(undefined, ['reliability'])).toBeUndefined();
  });
});
