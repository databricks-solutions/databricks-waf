// Recording several pillar decisions in turn, and the one button that publishes an automated report.
//
// An automated assessment carries no answers, so the only decision its review can take for a pillar
// is the one that records the pillar without a person's evidence: the server's skip. Publishing from
// automated evidence is therefore that decision on every selected pillar still open, one at a time,
// through the same route a reviewer uses. The last one produces the report in the same write. There
// is no endpoint that does all of them at once, on purpose: each pillar is still written once, by the
// person who pressed the button, with the audit act the route already records.
//
// One at a time means a pass can stop part-way, and that is a state rather than a failure to hide.
// A pillar that was recorded stays recorded, the server's sentence for the one that was refused is
// shown as it came, and trying again continues with the pillars still open. A pillar somebody else
// recorded in the meantime is not an error either: the stored review is read again after a refusal,
// and a pillar it shows as recorded counts as done.
//
// The customer never reads "skip" from here. The decision is the server's `skipped` kind; what the
// person did is publish a report from automated evidence, and the copy beside this says so.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { assessmentOverviewPath } from '../assessment-continuation';
import { useAssessment } from './assessment-context';
import { useAssessmentId } from './assessment-id';
import { readReview, writePillarDecision, type PillarWrite } from './hooks';
import type { AssessmentResult, AssessmentReview } from './types';

export type DecisionKind = 'confirm' | 'skip';

export interface InTurnProgress {
  /** Pillars with a record, of `total`. A pillar recorded by somebody else counts as done. */
  readonly done: number;
  readonly total: number;
  /** The pillar being written now. Absent before the first write and after the last. */
  readonly current?: string;
}

export type InTurnOutcome =
  /** The last write produced the report, or the review already had one. */
  | { readonly kind: 'published'; readonly review: AssessmentReview; readonly result: AssessmentResult }
  /** Every pillar asked for has a record and other selected pillars remain, so nothing published. */
  | { readonly kind: 'recorded'; readonly review: AssessmentReview }
  /** A write was refused or failed. Pillars recorded before it stay recorded. */
  | {
      readonly kind: 'stopped';
      readonly review: AssessmentReview;
      readonly pillarId: string;
      readonly message: string;
    };

export interface InTurnPorts {
  readonly write: (pillarId: string) => Promise<PillarWrite>;
  /** The stored review, read again after a refusal. Undefined when it cannot be read. */
  readonly reread: () => Promise<AssessmentReview | undefined>;
  /** Every review a write or a recheck returned, so a page can show each pillar as it lands. */
  readonly onWritten?: (review: AssessmentReview) => void;
  readonly onProgress?: (progress: InTurnProgress) => void;
  /** False once the caller has moved on, so no further write starts. */
  readonly live?: () => boolean;
}

/** The pillars of `pillarIds` that `review` has no record for, in the order given. */
export function undecided(pillarIds: readonly string[], review: Pick<AssessmentReview, 'pillars'>): readonly string[] {
  const recorded = new Set(review.pillars.map((one) => one.pillarId));
  return pillarIds.filter((pillarId) => !recorded.has(pillarId));
}

/**
 * The pillars a review records against, in catalogue order.
 *
 * The review's own selected set where it carries one. A legacy review names none and was opened
 * against the whole catalogue, which is how the review page and the server both read it.
 */
export function reviewPillarIds(
  review: Pick<AssessmentReview, 'selectedPillars'>,
  cataloguePillarIds: readonly string[]
): readonly string[] {
  if (review.selectedPillars == null) return cataloguePillarIds;
  const wanted = new Set(review.selectedPillars);
  return cataloguePillarIds.filter((pillarId) => wanted.has(pillarId));
}

/**
 * Record one decision on each pillar of `pillarIds` that has none, in order, and say how it ended.
 *
 * Pure apart from the ports, so the order, the recheck after a refusal and the stop can be tested
 * without a browser. Returns undefined when `live` turned false part-way and nothing was published:
 * the caller has gone, and no further write starts. A write that published the report is returned
 * either way, because the report exists whether or not anybody is watching.
 *
 * A pillar is written at most once per pass. A write the server accepted whose review still does
 * not show the pillar, or a refusal the recheck cannot explain, stops the pass with a sentence rather
 * than writing the same pillar again.
 */
export async function recordInTurn(
  review: AssessmentReview,
  pillarIds: readonly string[],
  ports: InTurnPorts
): Promise<InTurnOutcome | undefined> {
  const live = ports.live ?? (() => true);
  const total = pillarIds.length;
  const attempted = new Set<string>();
  let latest = review;

  for (;;) {
    if (latest.result != null) {
      ports.onProgress?.({ done: total, total });
      return { kind: 'published', review: latest, result: latest.result };
    }

    const remaining = undecided(pillarIds, latest);
    const done = total - remaining.length;
    const pillarId = remaining[0];
    if (pillarId == null) {
      ports.onProgress?.({ done, total });
      return { kind: 'recorded', review: latest };
    }
    if (attempted.has(pillarId)) {
      return {
        kind: 'stopped',
        review: latest,
        pillarId,
        message: 'The decision was accepted but the review does not show it yet. Reload the page before trying again.',
      };
    }

    attempted.add(pillarId);
    ports.onProgress?.({ done, total, current: pillarId });
    if (!live()) return undefined;

    const outcome = await ports.write(pillarId);
    // A write that produced the report is reported whoever is still listening: the report exists,
    // and a caller that has moved on can still hand it to whatever outlives it.
    if (outcome.written?.result != null) {
      // The page hears about it only while it is still the page that asked.
      if (live()) {
        ports.onWritten?.(outcome.written);
        ports.onProgress?.({ done: total, total });
      }
      return { kind: 'published', review: outcome.written, result: outcome.written.result };
    }
    if (!live()) return undefined;

    if (outcome.written != null) {
      latest = outcome.written;
      ports.onWritten?.(latest);
      continue;
    }

    // A refusal can be somebody else's record landing first. Only the stored review can say so.
    const fresh = await ports.reread();
    if (!live()) return undefined;
    if (fresh != null) {
      latest = fresh;
      ports.onWritten?.(fresh);
      if (fresh.result != null || fresh.pillars.some((one) => one.pillarId === pillarId)) continue;
    }
    return { kind: 'stopped', review: latest, pillarId, message: outcome.error };
  }
}

export interface InTurnState {
  /** `stopped` keeps the sentence and the pillar; `finished` means every pillar asked for is recorded. */
  readonly phase: 'idle' | 'working' | 'stopped' | 'finished';
  /** Set on `finished` when the last write produced the report, as against recording pillars only. */
  readonly published?: boolean;
  readonly done: number;
  readonly total: number;
  readonly current?: string;
  /** The server's sentence for the write that stopped the pass, unchanged. */
  readonly error?: string;
  readonly failedPillarId?: string;
}

export interface RecordInTurn extends InTurnState {
  /**
   * Start a pass, or after a stop continue it.
   *
   * Takes the review the caller is showing, and uses whichever of that and the newest review this
   * hook has seen holds more records, so a retry never rewrites a pillar the last pass recorded.
   */
  readonly run: (review: AssessmentReview, pillarIds: readonly string[]) => void;
  /** The newest review a write or a recheck returned, for a caller whose own read cannot be patched. */
  readonly review?: AssessmentReview;
  /** Back to idle, keeping nothing but the records already written. */
  readonly reset: () => void;
}

const IDLE: InTurnState = { phase: 'idle', done: 0, total: 0 };

/** Whichever of two copies of one review holds more of it. */
function newer(left: AssessmentReview, right: AssessmentReview | undefined): AssessmentReview {
  if (right == null || right.id !== left.id) return left;
  if (left.result != null) return left;
  if (right.result != null) return right;
  return right.pillars.length > left.pillars.length ? right : left;
}

/**
 * `recordInTurn` with its state, for one review at a time.
 *
 * Scoped like `useRecordPillar`: switching assessment changes the scope without changing the route,
 * and a pass that lands afterwards must not report onto the assessment the reader moved to. Leaving
 * the page stops a pass after the write in flight, which leaves every pillar either recorded or open.
 */
export function useRecordInTurn(
  kind: DecisionKind,
  handlers: {
    readonly onWritten?: (review: AssessmentReview) => void;
    /**
     * The last write produced the report. `present` is false when the page that started the pass has
     * gone: the report should still reach what outlives the page, but nobody should be moved.
     */
    readonly onPublished?: (result: AssessmentResult, review: AssessmentReview, present: boolean) => void;
  } = {},
  /**
   * What the pass is about, such as the run whose review it records. A new key is a new pass: the
   * state and the newest review seen belong to the old one, and a page that stays mounted across two
   * runs must not show the first run's finished pass over the second.
   */
  key?: string
): RecordInTurn {
  const definitionId = useAssessmentId();
  const [state, setState] = useState<InTurnState>(IDLE);
  const [seen, setSeen] = useState<AssessmentReview | undefined>(undefined);
  const nonce = useRef(0);
  const working = useRef(false);
  const mounted = useRef(true);
  const latestHandlers = useRef(handlers);
  useEffect(() => {
    latestHandlers.current = handlers;
  });

  const scopeKey = `${definitionId ?? ''}|${key ?? ''}`;
  const [scope, setScope] = useState(scopeKey);
  if (scope !== scopeKey) {
    setScope(scopeKey);
    setState(IDLE);
    setSeen(undefined);
    // Then-handlers read this after await. Bumped here rather than in an effect, so a write that
    // lands in the frame between the switch and the effect cannot report onto the new assessment.
    // eslint-disable-next-line react-hooks/refs -- stale passes must not report onto the new scope
    nonce.current += 1;
    // eslint-disable-next-line react-hooks/refs -- the stopped pass is no longer working
    working.current = false;
  }

  // A pass outliving its page stops after the write in flight rather than writing on unseen.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      working.current = false;
    };
  }, []);

  const run = useCallback(
    (review: AssessmentReview, pillarIds: readonly string[]) => {
      if (working.current) return;
      working.current = true;
      nonce.current += 1;
      const started = nonce.current;
      // Same scope: the assessment and the pass this was started for. A switch makes it stale.
      const current = () => nonce.current === started;
      const live = () => current() && mounted.current;
      const from = newer(review, seen);
      const remaining = undecided(pillarIds, from);
      setState({ phase: 'working', done: pillarIds.length - remaining.length, total: pillarIds.length });

      void recordInTurn(from, pillarIds, {
        write: (pillarId) => writePillarDecision(from.id, pillarId, kind, definitionId),
        reread: () => readReview(from.id, definitionId),
        live,
        onWritten: (written) => {
          setSeen(written);
          latestHandlers.current.onWritten?.(written);
        },
        onProgress: (progress) => {
          setState({
            phase: 'working',
            done: progress.done,
            total: progress.total,
            ...(progress.current != null ? { current: progress.current } : {}),
          });
        },
      }).then((outcome) => {
        // A pass for an assessment the reader has switched away from reports nothing at all: its
        // report belongs to the assessment left behind, and the provider now holds another one.
        if (!current()) return;
        working.current = false;
        if (outcome == null) return;
        if (!mounted.current) {
          if (outcome.kind === 'published') latestHandlers.current.onPublished?.(outcome.result, outcome.review, false);
          return;
        }
        if (outcome.kind === 'stopped') {
          const left = undecided(pillarIds, outcome.review).length;
          setState({
            phase: 'stopped',
            done: pillarIds.length - left,
            total: pillarIds.length,
            error: outcome.message,
            failedPillarId: outcome.pillarId,
          });
          return;
        }
        setSeen(outcome.review);
        setState({
          phase: 'finished',
          done: pillarIds.length,
          total: pillarIds.length,
          ...(outcome.kind === 'published' ? { published: true } : {}),
        });
        if (outcome.kind === 'published') latestHandlers.current.onPublished?.(outcome.result, outcome.review, true);
      });
    },
    [definitionId, kind, seen]
  );

  const reset = useCallback(() => {
    if (working.current) return;
    setState(IDLE);
  }, []);

  return { ...state, ...(seen != null ? { review: seen } : {}), run, reset };
}

export type PublishAutomated = RecordInTurn;

/**
 * Publish a review from automated evidence: one button, every open pillar, then the Dashboard.
 *
 * The last write returns the published report, which is handed to the provider the way the review
 * page hands over a confirm of its last pillar, so the Dashboard shows it without waiting on a read.
 * The Dashboard is where the person goes next whichever page they published from.
 */
export function usePublishAutomated(
  onWritten?: (review: AssessmentReview) => void,
  /** The run whose review this publishes, so a page that stays mounted starts afresh for the next one. */
  key?: string
): PublishAutomated {
  const { acceptResult, definitionId } = useAssessment();
  const navigate = useNavigate();
  return useRecordInTurn(
    'skip',
    {
      ...(onWritten != null ? { onWritten } : {}),
      onPublished: (result, review, present) => {
        acceptResult(result);
        // Only the person still on the page is taken to the Dashboard; one who left is not moved.
        if (present) void navigate(assessmentOverviewPath(review.definitionId ?? definitionId ?? null));
      },
    },
    key
  );
}
