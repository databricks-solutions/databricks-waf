/**
 * The destination after an interactive run completes.
 *
 * The run id travels beside it for the provider's identity contract, but it is never used to invent
 * a review address: the server-created review id is the only route that can be exact.
 *
 * Where the run lands depends on what the person can do next, which is the journey's question:
 *
 * - An automated assessment has nothing to answer and publishes from the Dashboard, so the run lands
 *   there, on the assessment it ran for.
 * - A guided assessment opens its review, unless the person is answering questions. Answers are saved
 *   as they go and the run finishing changes nothing about the question in front of them, so they stay
 *   where they are. `completedReview` stays set, so the questionnaire can say the run has finished.
 * - A custom run cannot be reviewed, so it opens its own questions, as it always has.
 */
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { journeyOf } from './api/assessment-choice';
import { useAssessment } from './api/assessment-context';
import { answerWalkPath, assessmentOverviewPath, reviewPath } from './assessment-continuation';
import type { AssessmentJourney } from './api/types';

export interface CompletedRun {
  readonly runId: string;
  readonly reviewId: string;
  readonly definitionId: string | null;
}

/** The questionnaire's two routes, where a finished run must not move the person. */
const ANSWERING = new Set(['/answers', '/answers/walk']);

export function completedReviewPath(completed: CompletedRun | undefined): string | undefined {
  if (completed == null) return undefined;
  return completed.definitionId == null
    ? answerWalkPath(completed.runId)
    : reviewPath(completed.reviewId, completed.definitionId);
}

/**
 * Where an interactive completion goes, or nowhere.
 *
 * `pathname` is where the person is when the run finishes. It is read once, at completion: the
 * decision is about that moment, and a person who stayed on the questionnaire and later opened another
 * page has not asked to be sent to the review.
 */
export function completedRunDestination(
  completed: CompletedRun | undefined,
  journey: AssessmentJourney,
  pathname: string
): string | undefined {
  if (completed == null) return undefined;
  if (completed.definitionId == null) return answerWalkPath(completed.runId);
  if (journey === 'automated') return assessmentOverviewPath(completed.definitionId);
  if (ANSWERING.has(pathname)) return undefined;
  return reviewPath(completed.reviewId, completed.definitionId);
}

/**
 * The route transition after an interactive completion, taken once per completed run.
 *
 * Inside the router, because the decision needs the location; the provider above the router owns the
 * run lifecycle and only reports what completed. Scheduled completion never sets `completedReview`, so
 * it stays inbox work without moving anybody.
 */
export function useCompletedRunRoute(): void {
  const { completedReview, choices } = useAssessment();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const handled = useRef<string | undefined>(undefined);
  const journey = journeyOf(choices.find((one) => one.id === completedReview?.definitionId));

  useEffect(() => {
    if (completedReview == null || handled.current === completedReview.reviewId) return;
    handled.current = completedReview.reviewId;
    const to = completedRunDestination(completedReview, journey, pathname);
    if (to != null) void navigate(to);
  }, [completedReview, journey, navigate, pathname]);
}
