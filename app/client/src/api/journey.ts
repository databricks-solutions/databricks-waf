// Starting an assessment in one action, on either journey.
//
// Before this, a first assessment took a six-step setup, a landing on a list whose primary button
// made a second one, and a run started from the header — and the header did not know the assessment
// existed until something re-read the list. One action now does all of it: create the assessment with
// defaults the setup would have suggested, have the provider read the list again and select it, start
// its run through the provider's own run (so the header, the Dashboard and the completion routing all
// follow it as they would a run started from the dialog), and only then go where the journey continues.
//
// Two decisions are worth reading twice.
//
// It waits for the provider before it navigates. The shell honours `?definitionId=` only for an
// assessment it has in its list, and shows "This assessment is no longer available" for one it has
// not, so navigating the moment the create returns would greet a person with an alarm about the thing
// they just made. The list is read again and the start waits until the new id is in it.
//
// And it waits, briefly, for the run to be admitted. The provider's run request is held open for the
// whole run, so there is no "started" response to wait for; a refusal, though, comes back in a second
// and would otherwise land on a page the person had already left. So the start watches for the run to
// appear in the server's status, or for the provider to report a refusal, for a few seconds — and goes
// on if neither has happened by then, because a slow admission is not a failed one.
//
// The orchestration takes its world as ports rather than reaching for React, so the order of those
// steps, the request bodies and every failure mapping are tested without a renderer — the way the run
// follower in hooks.ts is.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { ReadinessPayload } from '../../../shared/api/contract';
import { assessmentOverviewPath } from '../assessment-continuation';
import { isCore } from '../components/walk';
import type { AssessmentStanding, JourneyFailure, StartPhase } from '../components/journey/journey-language';
import { DEFAULT_LOOKBACK_DAYS } from '../pages/setup-language';
import { journeyOf, type Chosen } from './assessment-choice';
import { useAssessment } from './assessment-context';
import {
  apiErrorMessage,
  deferEffectWork,
  definitionRequest,
  type DefinitionDraft,
  type DraftContent,
  type ScanRequest,
} from './hooks';
import type {
  ApiError,
  AssessmentDefinition,
  AssessmentJourney,
  Attestations,
  ScanHistory,
  ScanStatus,
  SetupDraft,
  SetupDrafts,
} from './types';

/**
 * The journey of an assessment's current version, read the way the run control reads a choice:
 * through `journeyOf`, so an absent journey means guided in exactly one place.
 */
export function journeyOfDefinition(definition: AssessmentDefinition): AssessmentJourney {
  return journeyOf(definition.versions.at(-1));
}

/** What a quick start calls the assessment it creates, before any collision is resolved. */
export const QUICK_START_NAMES: Readonly<Record<AssessmentJourney, string>> = {
  automated: 'Automated assessment',
  guided: 'Guided assessment',
};

/**
 * Why it exists, in one sentence, so the assessments list does not show a blank purpose.
 *
 * Says where it came from and what it covers, which are the two things a reader of the list a month
 * later will want to know about an assessment nobody wrote a purpose for.
 */
export const QUICK_START_PURPOSES: Readonly<Record<AssessmentJourney, string>> = {
  automated: 'An evidence-only reading of every workspace the scanning identity can see, started from the Start page.',
  guided:
    'Automated evidence plus answers about the practices no query can read, for every workspace the scanning ' +
    'identity can see, started from the Start page.',
};

/**
 * A name nobody else's open assessment already has.
 *
 * " 2", " 3" and so on after the default, counting only assessments that are not archived: an archived
 * one cannot be run or selected, so it is not the one a person would confuse this with. Compared
 * without case or surrounding space, because "guided assessment" and "Guided assessment " are the
 * same name to anybody reading the run control.
 */
export function quickStartName(journey: AssessmentJourney, taken: readonly string[]): string {
  const base = QUICK_START_NAMES[journey];
  const used = new Set(taken.map((name) => name.trim().toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${base} ${String(suffix)}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

/**
 * The assessment a quick start writes.
 *
 * Every workspace the identity can see and the wizard's default lookback, because those are the
 * answers the setup itself opens on. Pillars are named only when a guided person chose some: absent
 * means every pillar the build measures, which is a different claim from naming all of today's, and
 * the automated journey has nothing to narrow because it asks nothing.
 */
export function quickStartDraft(
  journey: AssessmentJourney,
  name: string,
  pillars?: readonly string[]
): DefinitionDraft {
  const named = journey === 'guided' && pillars != null ? [...pillars].sort() : undefined;
  return {
    measurement: {
      scope: { kind: 'account' },
      lookbackDays: DEFAULT_LOOKBACK_DAYS,
      ...(named != null ? { pillars: named } : {}),
    },
    attribution: { name, purpose: QUICK_START_PURPOSES[journey], owners: [] },
    journey,
  };
}

/**
 * The run request for a saved assessment.
 *
 * The same request the run dialog builds when its saved basis is confirmed with every pillar
 * (`confirmedScanRequest` in RunScanDialog.tsx): the id alone, so the server takes scope, window and
 * pillars from the assessment rather than from a body that could disagree with it.
 */
export function savedRunRequest(definitionId: string): ScanRequest {
  return { definitionId };
}

/** The questionnaire for one assessment. */
export function questionsPath(definitionId: string): string {
  return `/answers/walk?${new URLSearchParams({ definitionId }).toString()}`;
}

/**
 * Where a journey continues once its run has started.
 *
 * Automated to the Dashboard, which follows the run and then shows the result to publish. Guided to
 * the questions, which can be answered while the run collects.
 */
export function journeyDestination(journey: AssessmentJourney, definitionId: string): string {
  return journey === 'automated' ? assessmentOverviewPath(definitionId) : questionsPath(definitionId);
}

/**
 * A refusal, in the terms the start reports it in.
 *
 * Only `not-a-member` is "not allowed". The gate has two other refusals and both are faults rather
 * than permissions — it could not establish membership, or the forwarded identity was not the one
 * verified — so telling the person to ask for a group they may already be in would send them the
 * wrong way. Those keep the server's own sentence.
 */
export function failureFrom(status: number, body: ApiError | undefined, group?: string): JourneyFailure {
  const detail =
    body == null
      ? `The request failed with status ${String(status)}.`
      : apiErrorMessage(body, `Status ${String(status)}`);
  if (status === 403 && body?.error === 'not-a-member') {
    return { kind: 'not-allowed', detail, ...(group != null ? { group } : {}) };
  }
  if (status === 409 && body?.error === 'scan-in-progress') return { kind: 'busy' };
  return { kind: 'failed', detail };
}

/** What can be read back from a new-assessment draft and written again unchanged. */
export function draftContentOf(draft: SetupDraft): DraftContent {
  return {
    ...(draft.name != null ? { name: draft.name } : {}),
    ...(draft.purpose != null ? { purpose: draft.purpose } : {}),
    ...(draft.owners != null ? { owners: draft.owners } : {}),
    ...(draft.scope != null ? { scope: draft.scope } : {}),
    ...(draft.lookbackDays != null ? { lookbackDays: draft.lookbackDays } : {}),
    ...(draft.pillars != null ? { pillars: draft.pillars } : {}),
    ...(draft.targets != null ? { targets: draft.targets } : {}),
    ...(draft.journey != null ? { journey: draft.journey } : {}),
    ...(draft.note != null ? { note: draft.note } : {}),
  };
}

/** What the start needs to read from the provider while it waits. It moves as React renders. */
export interface ProviderReading {
  /** Ids of the assessments the provider can select. */
  readonly listed: readonly string[];
  readonly scanning: boolean;
  readonly scanError?: string;
}

/** Everything the start touches, so the order and the bodies can be tested without React. */
export interface JourneyPorts {
  readonly fetch: (path: string, init?: RequestInit) => Promise<Response>;
  readonly reloadDefinitions: () => void;
  readonly setChosen: (chosen: Chosen) => void;
  readonly runScan: (request: ScanRequest) => void;
  readonly navigate: (to: string) => void;
  readonly provider: () => ProviderReading;
  readonly wait: (ms: number) => Promise<void>;
  /**
   * Milliseconds on a clock that only moves forward, so a budget is elapsed time rather than a count
   * of waits: a wait is followed by a request, and counting waits alone let a slow server stretch a
   * six-second budget into minutes.
   */
  readonly clock: () => number;
  readonly phase: (phase: StartPhase) => void;
  /** False once the page that asked has gone, so nothing navigates a person who has moved on. */
  readonly live: () => boolean;
}

export interface JourneyTiming {
  /** How often, and for how long, to look for the new assessment in the provider's list. */
  readonly listEveryMs: number;
  readonly listWithinMs: number;
  /** How often, and for how long, to look for the run to be admitted or refused. */
  readonly admitEveryMs: number;
  readonly admitWithinMs: number;
}

/**
 * Long enough for a list read from a database that is waking, short enough that a person who sees
 * "Opening the assessment" is not left wondering. Admission is a membership check and an insert, so a
 * few seconds covers it; past that the start goes on and the destination shows the run.
 */
export const JOURNEY_TIMING: JourneyTiming = {
  listEveryMs: 100,
  listWithinMs: 15_000,
  admitEveryMs: 400,
  admitWithinMs: 6_000,
};

/** How long a read may take before the start stops waiting for it. */
const READ_DEADLINE_MS = 15_000;
/** How long the create may take. Longer, because giving up on a write that then lands misleads. */
const CREATE_DEADLINE_MS = 60_000;

/** How a start ended. Everything other than `started` and `left` is a failure to show. */
export type JourneyOutcome =
  | { readonly kind: 'started'; readonly definitionId: string; readonly to: string }
  | { readonly kind: 'left' }
  | JourneyFailure;

export interface NewJourney {
  readonly journey: AssessmentJourney;
  /** Names of the assessments that are open, so the new one does not repeat one of them. */
  readonly taken: readonly string[];
  /** A guided person's own pillars. Absent is every pillar. */
  readonly pillars?: readonly string[];
}

const JSON_HEADERS = { 'content-type': 'application/json' } as const;

/**
 * Create an assessment with defaults, then run it and continue its journey.
 *
 * Checks for a run in progress first, because only one runs at a time and a create followed by a
 * refused run would leave a new assessment nobody asked to keep. The new assessment's draft-of-record
 * side effect is undone too: the create route forgets the author's unfinished new assessment, which is
 * right for the setup it was written for and wrong for a start that never touched that draft — so a
 * draft found beforehand is written back afterwards.
 */
export async function startNewJourney(
  request: NewJourney,
  ports: JourneyPorts,
  timing: JourneyTiming = JOURNEY_TIMING
): Promise<JourneyOutcome> {
  ports.phase('checking');
  if (await runInProgress(ports)) return { kind: 'busy' };

  ports.phase('creating');
  const unfinished = await unfinishedDraft(ports);
  const name = quickStartName(request.journey, request.taken);
  const { path, body } = definitionRequest(undefined, quickStartDraft(request.journey, name, request.pillars));

  let response: Response;
  try {
    response = await ports.fetch(path, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) });
  } catch (cause) {
    // The request may have reached the server before it failed here, and a create that landed has
    // forgotten the draft, so the draft goes back either way: writing back what was just read is
    // harmless if nothing was forgotten.
    if (unfinished != null) await keepDraft(unfinished, ports);
    return { kind: 'failed', detail: sendFailure(cause) };
  }
  if (!response.ok) return failureOf(response, ports);
  // Before anything else can return: from here the create has happened and the draft has been forgotten.
  if (unfinished != null) await keepDraft(unfinished, ports);

  const created = await definitionOf(response);
  if (created == null) {
    return { kind: 'failed', detail: 'The assessment was saved, but the response did not say which one it was.' };
  }

  // On the journey the server recorded rather than the one asked for. They are the same once the server
  // stores journeys; where it does not, the assessment is guided whatever was pressed, and continuing as
  // though it were automated would open a Dashboard promising a publication the assessment cannot make.
  return runJourney({ definitionId: created.id, journey: journeyOfDefinition(created) }, ports, timing, {
    checked: true,
  });
}

/** Why a request did not get an answer, in words that do not pretend to know whether it landed. */
function sendFailure(cause: unknown): string {
  const name = cause instanceof Error ? cause.name : '';
  if (name === 'TimeoutError' || name === 'AbortError') {
    return 'The app did not answer in time. Open Assessments before trying again, because it may have been saved.';
  }
  return cause instanceof Error ? cause.message : 'The request could not be sent.';
}

export interface ExistingJourney {
  readonly definitionId: string;
  readonly journey: AssessmentJourney;
}

/**
 * Run a saved assessment and continue its journey: the same steps as a new one, without the create.
 *
 * Used by "Run it now" after the setup, "Run now" on the assessments list and "Run … again" on the
 * Start page, so the three cannot drift into three different ideas of what running one involves.
 */
export async function runJourney(
  request: ExistingJourney,
  ports: JourneyPorts,
  timing: JourneyTiming = JOURNEY_TIMING,
  options: { readonly checked?: boolean } = {}
): Promise<JourneyOutcome> {
  const id = request.definitionId;
  if (options.checked !== true) {
    ports.phase('checking');
    if (await runInProgress(ports)) return { kind: 'busy' };
  }

  ports.phase('opening');
  if (!ports.provider().listed.includes(id)) {
    ports.reloadDefinitions();
    const listed = await until(
      () => ports.provider().listed.includes(id),
      ports,
      timing.listEveryMs,
      timing.listWithinMs
    );
    if (!ports.live()) return { kind: 'left' };
    if (!listed) return { kind: 'unlisted', definitionId: id };
  }
  // Checked before anything a person would notice, so leaving mid-way does not start a run on a page
  // they will never see. The assessment, if one was made, stays on the assessments list.
  if (!ports.live()) return { kind: 'left' };
  ports.setChosen({ kind: 'one', id });

  ports.phase('starting');
  // What the provider was already saying, so a sentence left over from an earlier run is not read as
  // this one's refusal. Selecting the assessment that is already selected resets none of it.
  const before = ports.provider().scanError;
  ports.runScan(savedRunRequest(id));
  const admitted = await admission(ports, timing, before);
  if (admitted.kind === 'refused') return { kind: 'refused', detail: admitted.detail, definitionId: id };

  if (!ports.live()) return { kind: 'left' };
  const to = journeyDestination(request.journey, id);
  ports.navigate(to);
  return { kind: 'started', definitionId: id, to };
}

/**
 * Whether the run just asked for was let in.
 *
 * Read from both sides because neither alone is enough. The provider knows about this tab's request —
 * still open, refused with a reason, or ended — and the server's status knows whether a run exists.
 * The first look is one interval after the request, which is many renders later, so by then the
 * provider's reading describes the request rather than the moment before it.
 */
async function admission(
  ports: JourneyPorts,
  timing: JourneyTiming,
  before: string | undefined
): Promise<{ readonly kind: 'admitted' | 'unknown' } | { readonly kind: 'refused'; readonly detail: string }> {
  const end = ports.clock() + timing.admitWithinMs;
  while (ports.clock() < end) {
    await ports.wait(timing.admitEveryMs);
    const reading = ports.provider();
    if (reading.scanError != null && reading.scanError !== before)
      return { kind: 'refused', detail: reading.scanError };
    // The request ended without a refusal. That is admission, or the lock answering 409 for a second
    // copy of this same request — which the platform has been observed to send, and which the provider
    // deliberately reports as nothing — or, rarely, a run somebody else started in the second since the
    // check above. The destination shows whichever run is going, so all three continue.
    if (!reading.scanning) return { kind: 'admitted' };
    if ((await statusOf(ports))?.running === true) return { kind: 'admitted' };
  }
  return { kind: 'unknown' };
}

async function runInProgress(ports: JourneyPorts): Promise<boolean> {
  // A status that cannot be read is not a run in progress. The start goes on, and the lock is the
  // authority if one is.
  return (await statusOf(ports))?.running === true;
}

async function statusOf(ports: JourneyPorts): Promise<ScanStatus | undefined> {
  try {
    const response = await ports.fetch('/api/scan/status', { headers: { accept: 'application/json' } });
    if (!response.ok) return undefined;
    return (await response.json()) as ScanStatus;
  } catch {
    return undefined;
  }
}

async function failureOf(response: Response, ports: JourneyPorts): Promise<JourneyFailure> {
  const body = await bodyOf(response);
  const group = response.status === 403 && body?.error === 'not-a-member' ? await assessorGroup(ports) : undefined;
  return failureFrom(response.status, body, group);
}

/** The group a refusal is about, named by the readiness read rather than parsed out of a sentence. */
async function assessorGroup(ports: JourneyPorts): Promise<string | undefined> {
  try {
    const response = await ports.fetch('/api/scan/readiness', { headers: { accept: 'application/json' } });
    if (!response.ok) return undefined;
    const readiness = (await response.json()) as Partial<ReadinessPayload>;
    return typeof readiness.group === 'string' && readiness.group.trim() !== '' ? readiness.group : undefined;
  } catch {
    return undefined;
  }
}

async function unfinishedDraft(ports: JourneyPorts): Promise<SetupDraft | undefined> {
  try {
    const response = await ports.fetch('/api/definitions/drafts', { headers: { accept: 'application/json' } });
    if (!response.ok) return undefined;
    const drafts = (await response.json()) as SetupDrafts;
    return drafts.drafts.find((draft) => draft.definitionId == null);
  } catch {
    return undefined;
  }
}

/** Best effort. The assessment exists either way, and a draft that cannot be put back says so on the setup. */
async function keepDraft(draft: SetupDraft, ports: JourneyPorts): Promise<void> {
  try {
    await ports.fetch('/api/definitions/drafts', {
      method: 'PUT',
      headers: JSON_HEADERS,
      body: JSON.stringify(draftContentOf(draft)),
    });
  } catch {
    /* Deliberately swallowed. See above. */
  }
}

async function bodyOf(response: Response): Promise<ApiError | undefined> {
  try {
    return (await response.json()) as ApiError;
  } catch {
    return undefined;
  }
}

async function definitionOf(response: Response): Promise<AssessmentDefinition | undefined> {
  try {
    const body = (await response.json()) as Partial<AssessmentDefinition> | null;
    return body != null && typeof body.id === 'string' ? (body as AssessmentDefinition) : undefined;
  } catch {
    return undefined;
  }
}

async function until(ready: () => boolean, ports: JourneyPorts, everyMs: number, withinMs: number): Promise<boolean> {
  if (ready()) return true;
  const end = ports.clock() + withinMs;
  while (ports.clock() < end) {
    await ports.wait(everyMs);
    if (!ports.live()) return false;
    if (ready()) return true;
  }
  return false;
}

/** Which journey a start is for, and which assessment once there is one. */
export interface JourneyAttempt {
  readonly journey: AssessmentJourney;
  readonly definitionId?: string;
}

/** The start as a page holds it. */
export interface JourneyStart {
  /** Create an assessment on this journey and continue it. */
  readonly start: (journey: AssessmentJourney, options?: { readonly pillars?: readonly string[] }) => void;
  /** Run a saved assessment and continue its journey. */
  readonly run: (definitionId: string, journey: AssessmentJourney) => void;
  /** True from the press until the start has navigated or failed. */
  readonly working: boolean;
  /** The start under way, or the one that failed, so a failure can say what to retry. */
  readonly attempt?: JourneyAttempt;
  readonly phase?: StartPhase;
  readonly failure?: JourneyFailure;
  /** Clears a failure, for the person who has read it. */
  readonly dismiss: () => void;
}

/**
 * The start, wired to the provider and the router.
 *
 * The provider is read through a ref that every render refreshes, because the start is one async
 * function spanning several renders: the list it waits for and the refusal it watches for both arrive
 * as new provider values, and a closure would see only the values from the click.
 */
export function useJourneyStart(): JourneyStart {
  const assessment = useAssessment();
  const navigate = useNavigate();
  const [state, setState] = useState<{
    readonly working: boolean;
    readonly attempt?: JourneyAttempt;
    readonly phase?: StartPhase;
    readonly failure?: JourneyFailure;
  }>({ working: false });

  const latest = useRef(assessment);
  useEffect(() => {
    latest.current = assessment;
  });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const busy = useRef(false);

  const ports = useMemo<JourneyPorts>(
    () => ({
      // Every request has a deadline, so a server that never answers cannot leave the start holding
      // its one-at-a-time guard for ever. The create gets longer than the reads: it is a write that
      // may wait on a waking database, and abandoning it early is the one timeout that misleads.
      fetch: (path, init) =>
        fetch(path, {
          ...init,
          signal: init?.signal ?? AbortSignal.timeout(init?.method === 'POST' ? CREATE_DEADLINE_MS : READ_DEADLINE_MS),
        }),
      reloadDefinitions: () => latest.current.reloadDefinitions(),
      setChosen: (chosen) => latest.current.setChosen(chosen),
      runScan: (request) => latest.current.runScan(request),
      navigate: (to) => void navigate(to),
      provider: () => ({
        listed: latest.current.choices.map((choice) => choice.id),
        scanning: latest.current.scanning,
        ...(latest.current.scanError != null ? { scanError: latest.current.scanError } : {}),
      }),
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      clock: () => performance.now(),
      phase: (phase) => {
        if (alive.current) setState((was) => ({ ...was, phase }));
      },
      live: () => alive.current,
    }),
    [navigate]
  );

  const settle = useCallback((outcome: JourneyOutcome) => {
    busy.current = false;
    if (!alive.current) return;
    if (outcome.kind === 'started' || outcome.kind === 'left') {
      setState({ working: false });
      return;
    }
    // A refusal after the create names the assessment it made, so a retry runs that one rather than
    // creating a second.
    const made = outcome.kind === 'refused' || outcome.kind === 'unlisted' ? outcome.definitionId : undefined;
    setState((was) => ({
      working: false,
      failure: outcome,
      ...(was.attempt != null ? { attempt: { ...was.attempt, ...(made != null ? { definitionId: made } : {}) } } : {}),
    }));
  }, []);

  const start = useCallback<JourneyStart['start']>(
    (journey, options = {}) => {
      // One at a time. A second press while the first is still creating would make a second assessment.
      if (busy.current) return;
      busy.current = true;
      setState({ working: true, attempt: { journey } });
      const taken = latest.current.choices.map((choice) => choice.name);
      void startNewJourney({ journey, taken, ...(options.pillars != null ? { pillars: options.pillars } : {}) }, ports)
        .catch((cause: unknown): JourneyOutcome => ({
          kind: 'failed',
          detail: cause instanceof Error ? cause.message : 'The assessment could not be started.',
        }))
        .then(settle);
    },
    [ports, settle]
  );

  const run = useCallback<JourneyStart['run']>(
    (definitionId, journey) => {
      if (busy.current) return;
      busy.current = true;
      setState({ working: true, attempt: { journey, definitionId } });
      void runJourney({ definitionId, journey }, ports)
        .catch((cause: unknown): JourneyOutcome => ({
          kind: 'failed',
          detail: cause instanceof Error ? cause.message : 'The run could not be started.',
        }))
        .then(settle);
    },
    [ports, settle]
  );

  const dismiss = useCallback(() => setState({ working: busy.current }), []);

  return {
    start,
    run,
    dismiss,
    working: state.working,
    ...(state.attempt != null ? { attempt: state.attempt } : {}),
    ...(state.working && state.phase != null ? { phase: state.phase } : {}),
    ...(state.failure != null ? { failure: state.failure } : {}),
  };
}

/** A read the Start page needs, with only the states it renders. */
export interface Read<T> {
  readonly data?: T;
  readonly loading: boolean;
  readonly error?: string;
}

/**
 * One GET, cancelled when the asker goes.
 *
 * Kept here rather than borrowed from hooks.ts, whose reader is private to it: these are the Start
 * page's reads, and none of them is scoped to the assessment the rest of the product is reading.
 */
function useRead<T>(path: string | null): Read<T> {
  const [state, setState] = useState<Read<T>>({ loading: path != null });
  const [asked, setAsked] = useState(path);
  if (asked !== path) {
    setAsked(path);
    setState({ loading: path != null });
  }

  useEffect(() => {
    if (path == null) return;
    let live = true;
    let controller: AbortController | undefined;
    const cancel = deferEffectWork(() => {
      controller = new AbortController();
      void fetch(path, { headers: { accept: 'application/json' }, signal: controller.signal })
        .then(async (response) => {
          if (!live) return;
          if (!response.ok) {
            const body = await bodyOf(response);
            setState({
              loading: false,
              error: body == null ? response.statusText : apiErrorMessage(body, response.statusText),
            });
            return;
          }
          const data = (await response.json()) as T;
          if (live) setState({ loading: false, data });
        })
        .catch((cause: unknown) => {
          if (!live || controller?.signal.aborted) return;
          setState({ loading: false, error: cause instanceof Error ? cause.message : 'The request failed.' });
        });
    });
    return () => {
      live = false;
      cancel();
      controller?.abort();
    };
  }, [path]);

  return state;
}

/**
 * The questions a new guided assessment would carry, read live.
 *
 * Unscoped on purpose. The count is about the journey, not about whichever assessment the product
 * has selected: a selected assessment's list is shaped by its own last run and its own answers, and a
 * card offering to start a new one should not quote that. On an install with no runs outside an
 * assessment this is the catalogue's static question set, which is what a never-run assessment asks.
 */
export function useLiveQuestions(): Read<Attestations> {
  return useRead<Attestations>('/api/attestations');
}

/** Whether this reader may start one, asked before they press anything. */
export function useStartReadiness(): Read<ReadinessPayload> {
  return useRead<ReadinessPayload>('/api/scan/readiness');
}

/**
 * How many questions each pillar carries, as the questionnaire will put them.
 *
 * Two sets, because the questionnaire asks in two: the core set first — the practice questions, by
 * the walk's own `isCore` — and the rest only when the reader chooses to keep going. A count that
 * quoted the whole list would promise a first pass twice as long as the one the walk opens with.
 */
export interface QuestionCounts {
  readonly total: number;
  readonly byPillar: Readonly<Record<string, number>>;
  readonly core: number;
  readonly coreByPillar: Readonly<Record<string, number>>;
}

export function questionCounts(attestations: Attestations | undefined): QuestionCounts | undefined {
  if (attestations == null) return undefined;
  const byPillar: Record<string, number> = {};
  const coreByPillar: Record<string, number> = {};
  let core = 0;
  for (const requirement of attestations.requirements) {
    byPillar[requirement.pillarId] = (byPillar[requirement.pillarId] ?? 0) + 1;
    if (isCore(requirement)) {
      core += 1;
      coreByPillar[requirement.pillarId] = (coreByPillar[requirement.pillarId] ?? 0) + 1;
    }
  }
  return { total: attestations.requirements.length, byPillar, core, coreByPillar };
}

/** Questions across a set of pillars, in the core set or all of them; absent pillars is every pillar. */
export function questionsIn(
  counts: QuestionCounts | undefined,
  pillars: readonly string[] | undefined,
  set: 'core' | 'all' = 'core'
): number | undefined {
  if (counts == null) return undefined;
  const per = set === 'core' ? counts.coreByPillar : counts.byPillar;
  if (pillars == null) return set === 'core' ? counts.core : counts.total;
  return pillars.reduce((sum, pillar) => sum + (per[pillar] ?? 0), 0);
}

/**
 * Where an assessment stands, from its run history.
 *
 * The latest run decides it. A newer run that is not published sits in front of an older one that is,
 * and saying "Published" about it would describe a run the person is no longer looking at.
 */
export function standingFrom(history: ScanHistory): AssessmentStanding | undefined {
  // The server says so when the store could not be read, precisely so an empty list is not read as
  // "never run". Unknown is the honest standing then, and the row falls back to the Dashboard.
  if (history.unreadable != null) return undefined;
  const latest = [...history.scans].sort((a, b) => b.finishedAt.localeCompare(a.finishedAt))[0];
  if (latest == null) return { kind: 'not-run' };
  if (latest.resultId != null) {
    return { kind: 'published', lastRunAt: latest.finishedAt, runId: latest.id, resultId: latest.resultId };
  }
  return { kind: 'unpublished', lastRunAt: latest.finishedAt, runId: latest.id };
}

/**
 * The standings of a handful of assessments, one history read each.
 *
 * For the rows the Start page shows and no more, which is what keeps this cheap: the history of an
 * assessment is a list of summaries, and the page asks for three or four of them. One that cannot be
 * read is simply absent, and its row offers the Dashboard rather than guessing.
 */
export function useStandings(ids: readonly string[]): ReadonlyMap<string, AssessmentStanding> {
  const key = [...new Set(ids)].sort().join('\n');
  const [standings, setStandings] = useState<ReadonlyMap<string, AssessmentStanding>>(new Map());

  useEffect(() => {
    const wanted = key === '' ? [] : key.split('\n');
    if (wanted.length === 0) return;
    let live = true;
    const controller = new AbortController();
    const cancel = deferEffectWork(() => {
      void Promise.all(
        wanted.map(async (id): Promise<readonly [string, AssessmentStanding] | undefined> => {
          try {
            const response = await fetch(`/api/scans?${new URLSearchParams({ definitionId: id }).toString()}`, {
              headers: { accept: 'application/json' },
              signal: controller.signal,
            });
            if (!response.ok) return undefined;
            const standing = standingFrom((await response.json()) as ScanHistory);
            return standing == null ? undefined : ([id, standing] as const);
          } catch {
            return undefined;
          }
        })
      ).then((read) => {
        if (!live) return;
        setStandings(new Map(read.filter((one): one is readonly [string, AssessmentStanding] => one != null)));
      });
    });
    return () => {
      live = false;
      cancel();
      controller.abort();
    };
  }, [key]);

  return standings;
}
