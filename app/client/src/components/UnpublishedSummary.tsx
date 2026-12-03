// The Dashboard before there is a published report.
//
// An automated run is already useful evidence. It is not the published assessment: the report is
// what owns final posture, findings, comparisons, reports and exports. Hiding every number until that
// boundary made the questionnaire an unlock for the work the scan had already done. This surface
// shows the run's indicative reading, labelled as indicative, with the one next action its journey
// has:
//
// - Automated: publish the automated report. The run is evidence only, so publishing is the whole of
//   what is left. Before anything is written the person is told the one consequence, with the count
//   the payload carries; then the pass reports which pillar of how many it is recording; a refusal
//   keeps the server's sentence and a retry continues with what is still open.
// - Guided: answer the questions that remain, then review and publish.
// - A custom run has no saved assessment, so its questions can be answered but it cannot publish.

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Ban, CheckCircle2, CircleDashed, CircleHelp, History, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { DashboardHero } from './DashboardHero';
import { estateCoverage, pillarCoverage } from './coverage';
import { Value } from './ScoreStrip';
import { PillarIcon } from './shell/PillarIcon';
import { shortPillarLabel } from './shell/pillar-label';
import { Badge, type Tone } from './ui/StatusBadge';
import { attentionReason, needsWork } from '../pages/review-summary';
import {
  ADD_ANSWERS_INSTEAD,
  ANSWER_REMAINING,
  PUBLISH_AUTOMATED,
  PUBLISH_NOW,
  REVIEW_AND_PUBLISH,
  automatedReadyLead,
  automatedReadyTitle,
  estatePosture,
  guidedReadyLead,
  guidedReadyTitle,
  heroContext,
  needsPersonCount,
  postureStatement,
  publishConsequence,
  publishProgress,
  publishStopped,
  questionnairePath,
  remainingQuestions,
} from '../pages/dashboard-language';
import { answerWalkForAssessmentPath, continuationPath, runHistoryPath } from '../assessment-continuation';
import type { InTurnState } from '../api/publish';
import type { AssessmentJourney, AssessmentReview, AttestableRequirement, Score } from '../api/types';

/** The run fields the indicative Dashboard reads before a published report exists. */
export interface UnpublishedScan {
  readonly id: string;
  readonly stamp: { readonly definition?: { readonly id: string; readonly name?: string } };
  readonly state: 'complete' | 'partial';
  /** When collection finished, for the hero's context line. */
  readonly finishedAt?: string;
  readonly requestedPillars?: readonly string[];
  readonly incompleteReason?: string;
  readonly measurement: readonly {
    readonly pillarId: string;
    readonly scanId: string;
    readonly measuredAt: string;
    readonly actor: string;
    readonly carriedForward: boolean;
  }[];
  readonly estate: {
    readonly assessed: readonly unknown[];
    readonly undeterminedReason?: string;
  };
  readonly findings: readonly unknown[];
  readonly score: Score;
  readonly finalisation?: { readonly reviewId: string };
}

/**
 * What the automated next action needs from the publish hook, and nothing it does not.
 *
 * Kept a plain value so the preview can render each phase of the pass without a server.
 */
export interface PublishControls extends Pick<InTurnState, 'phase' | 'done' | 'total' | 'current' | 'error'> {
  /** False until there is a review and a list of pillars to publish against. */
  readonly ready: boolean;
  /** Start the pass, or continue it after a stop. */
  readonly publish: () => void;
  /** Open on the consequence step, for a preview of it. */
  readonly confirming?: boolean;
}

export interface UnpublishedSummaryProps {
  readonly scan: UnpublishedScan;
  readonly pillars: readonly { readonly id: string; readonly title: string }[];
  readonly review?: AssessmentReview;
  readonly reviewLoading: boolean;
  /** The server's reason, unchanged. Absence and a failed read must not become zero progress. */
  readonly reviewIssue?: string;
  readonly requirements?: readonly AttestableRequirement[];
  readonly requirementsLoading: boolean;
  /** A failed question read is unknown, never zero remaining work. */
  readonly requirementsIssue?: string;
  /** How the assessment gathers human evidence. Absent reads as guided. */
  readonly journey?: AssessmentJourney;
  /** The publish pass, for an automated assessment. */
  readonly publish?: PublishControls;
}

interface Standing {
  readonly label: string;
  readonly tone: Tone;
  readonly Icon: LucideIcon;
}

const AWAITING: Standing = { label: 'Awaiting review', tone: 'info', Icon: CircleDashed };
const READING: Standing = { label: 'Reading status', tone: 'neutral', Icon: CircleDashed };
const UNKNOWN: Standing = { label: 'Status unavailable', tone: 'neutral', Icon: CircleHelp };
const UNMEASURED: Standing = { label: 'Not measured', tone: 'neutral', Icon: CircleHelp };

function standingOf(
  pillarId: string,
  measured: ReadonlySet<string>,
  review: AssessmentReview | undefined,
  reviewLoading: boolean,
  reviewIssue: string | undefined,
  journey: AssessmentJourney
): Standing {
  if (reviewIssue != null) return UNKNOWN;
  if (review == null && reviewLoading) return READING;

  const recorded = review?.pillars.find((one) => one.pillarId === pillarId);
  if (recorded?.kind === 'confirmed') {
    return { label: 'Confirmed', tone: 'success', Icon: CheckCircle2 };
  }
  // An automated pillar is recorded from automated evidence; the server's word for that is not the
  // customer's, and an automated journey never offered a confirm to be passed over.
  if (recorded?.kind === 'skipped') {
    return journey === 'automated'
      ? { label: 'Recorded', tone: 'success', Icon: CheckCircle2 }
      : { label: 'Skipped', tone: 'warning', Icon: Ban };
  }
  return measured.has(pillarId) ? AWAITING : UNMEASURED;
}

function countPhrase(count: number, singular: string): string {
  return `${count.toLocaleString()} ${singular}${count === 1 ? '' : 's'}`;
}

function pillarLinkLabel(
  standing: Standing,
  humanAttention: number | undefined,
  reviewable: boolean,
  inReview: boolean
) {
  if (standing.label === 'Skipped') return 'View skipped decision';
  if (standing.label === 'Confirmed') return 'View confirmed decision';
  if ((humanAttention ?? 0) > 0) {
    return `${reviewable && inReview ? 'Review' : 'Answer'} ${countPhrase(humanAttention ?? 0, 'question')}`;
  }
  return reviewable && inReview ? 'Review this pillar' : 'View pillar questions';
}

function Fact({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-wa-text-secondary">{label}</dt>
      <dd className="tabular-nums">{children}</dd>
    </div>
  );
}

function evidenceMix(observed: number, imported: number, attested: number): string {
  const parts = [`${countPhrase(observed, 'automated observation')}`];
  if (imported > 0) parts.push(`${countPhrase(imported, 'imported reading')}`);
  if (attested > 0) parts.push(`${countPhrase(attested, 'human answer')}`);
  return parts.join(' · ');
}

function measuredDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { dateStyle: 'medium' });
}

export function UnpublishedSummary({
  scan,
  pillars,
  review,
  reviewLoading,
  reviewIssue,
  requirements,
  requirementsLoading,
  requirementsIssue,
  journey = 'guided',
  publish,
}: UnpublishedSummaryProps) {
  const measured = new Set(scan.measurement.map((one) => one.pillarId));
  const reviewId = review?.id ?? scan.finalisation?.reviewId;
  const reviewable = scan.stamp.definition != null;
  const automated = reviewable && journey === 'automated';
  const shownPillars = pillars.filter((pillar) => scan.score.pillars.some((score) => score.pillarId === pillar.id));
  const reviewPillars = review?.selectedPillars ?? scan.requestedPillars;
  const decidedPillars = (reviewPillars ?? shownPillars.map((pillar) => pillar.id)).filter((id) =>
    pillars.some((pillar) => pillar.id === id)
  );
  const assessed = scan.estate.assessed.length;
  const recorded = review?.pillars.length;
  const needPerson = needsPersonCount(requirements, decidedPillars, review);
  const remaining = remainingQuestions(requirements, decidedPillars, (one) => attentionReason(one) != null);
  const scope =
    scan.estate.undeterminedReason == null ? countPhrase(assessed, 'workspace') : 'Scope could not be determined';
  const progress =
    reviewIssue != null
      ? reviewable
        ? 'Review status unavailable'
        : 'Question status unavailable'
      : !reviewable
        ? requirements == null
          ? requirementsLoading
            ? 'Reading questions'
            : 'Questions not read'
          : `${String(requirements.filter((one) => needsWork(one)).length)} questions need attention`
        : recorded != null
          ? `${String(recorded)} of ${String(reviewPillars?.length ?? shownPillars.length)} pillars recorded`
          : reviewLoading
            ? 'Reading review progress'
            : 'No review record read';
  const includesOtherEvidence = scan.score.pillars.some(
    (pillar) => pillar.composition.attested > 0 || pillar.composition['admin-collected'] > 0
  );
  const includesCarriedEvidence = scan.measurement.some((measurement) => measurement.carriedForward);
  const complete = scan.state === 'complete';
  const coverage = estateCoverage(scan.score);
  const statement = postureStatement(estatePosture(scan.score), coverage);
  const context = heroContext({
    ...(scan.stamp.definition?.name != null ? { name: scan.stamp.definition.name } : {}),
    measuredAt: scan.finishedAt ?? scan.measurement[0]?.measuredAt ?? '',
    publication: { kind: 'indicative' },
  });

  const issues = (
    <>
      {!complete && (
        <p className="flex items-start gap-2 text-wa-warning">
          <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Collection incomplete. {scan.incompleteReason ?? 'The run stopped before completing its collection plan.'}
          </span>
        </p>
      )}
      {reviewIssue != null && <p className="text-wa-danger">{reviewIssue}</p>}
      {requirementsIssue != null && <p className="text-wa-danger">{requirementsIssue}</p>}
    </>
  );

  const nextAction = automated ? (
    <AutomatedPublishAction
      title={automatedReadyTitle(complete)}
      lead={automatedReadyLead(needPerson)}
      consequence={publishConsequence(needPerson)}
      publish={publish}
      pillarTitle={(id) => pillars.find((pillar) => pillar.id === id)?.title ?? id}
      evidence={runHistoryPath(scan)}
      issues={issues}
    />
  ) : (
    <NextActionCard
      title={guidedReadyTitle(complete)}
      lead={
        reviewable
          ? guidedReadyLead(remaining)
          : 'This run has no saved assessment, so its questions can be answered but it cannot publish a report.'
      }
      issues={issues}
      action={
        !reviewable ? (
          <Link className="wa-customer-primary-action" to={continuationPath(scan, reviewId)}>
            Answer human questions
          </Link>
        ) : remaining != null && remaining > 0 && scan.stamp.definition != null ? (
          <Link className="wa-customer-primary-action" to={questionnairePath(scan.stamp.definition.id)}>
            {ANSWER_REMAINING}
          </Link>
        ) : (
          <Link className="wa-customer-primary-action" to={continuationPath(scan, reviewId)}>
            {REVIEW_AND_PUBLISH}
          </Link>
        )
      }
      secondary={
        <Link className="wa-customer-tertiary-action" to={runHistoryPath(scan)}>
          Inspect collected evidence
        </Link>
      }
    />
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-10">
      <DashboardHero context={context} statement={statement} score={scan.score} nextAction={nextAction} />

      <section aria-labelledby="indicative-pillars" className="flex flex-col gap-4">
        <header className="flex flex-col gap-1">
          <h2 id="indicative-pillars" className="wa-type-section">
            Indicative scores by pillar
          </h2>
          <p className="text-wa-text-secondary">
            {includesCarriedEvidence
              ? "Based on recorded evidence for this run. Carried-forward pillars name the earlier scan that measured them. These are not the published report's scores."
              : includesOtherEvidence
                ? "Based on this scan's recorded evidence mix. These are not the published report's scores."
                : "Based on automated observations from this scan. These are not the published report's scores."}
          </p>
        </header>

        <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Fact label="Scope read">{scope}</Fact>
          <Fact label="Pillars collected">{countPhrase(measured.size, 'pillar')}</Fact>
          <Fact label="Requirement readings">{scan.score.totalControls.toLocaleString()} recorded</Fact>
          {automated ? (
            <Fact label="Need a person">
              {needPerson == null
                ? requirementsLoading
                  ? 'Reading the requirements'
                  : 'Not read'
                : countPhrase(needPerson, 'requirement')}
            </Fact>
          ) : (
            <Fact label={reviewable ? 'Review progress' : 'Human questions'}>{progress}</Fact>
          )}
        </dl>

        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
          {shownPillars.map((pillar) => {
            const standing = standingOf(pillar.id, measured, review, reviewLoading, reviewIssue, journey);
            const inReview = !reviewable || reviewPillars == null || reviewPillars.includes(pillar.id);
            const score = scan.score.pillars.find((one) => one.pillarId === pillar.id);
            const measurement = scan.measurement.find((one) => one.pillarId === pillar.id);
            const pillarFacts = score == null ? undefined : pillarCoverage(score);
            const ofPillar = requirements?.filter((requirement) => requirement.pillarId === pillar.id);
            const humanAttention = ofPillar?.filter((requirement) => needsWork(requirement)).length;
            const humanNeeded = ofPillar?.filter((requirement) => requirement.askedBecause !== 'capped').length;
            return (
              <li key={pillar.id} className="wa-scorecard">
                <span className="flex items-start gap-1.5">
                  <span aria-hidden className="wa-icon-frame">
                    <PillarIcon pillarId={pillar.id} className="h-3.5 w-3.5" />
                  </span>
                  <span className="wa-scorecard-label pt-0.5 font-semibold text-wa-text" title={pillar.title}>
                    {shortPillarLabel(pillar.id, pillar.title)}
                  </span>
                </span>

                <span className="text-wa-text-secondary">Indicative score</span>
                {score?.score != null && score.scored > 0 ? (
                  <Value score={score.score} range={score.range} />
                ) : (
                  <span className="wa-scorecard-value flex flex-col gap-0.5">
                    <span className="wa-metric-value text-wa-unmeasured">—</span>
                    <span className="font-medium text-wa-text-muted">Not assessed</span>
                  </span>
                )}

                {pillarFacts != null && (
                  <div className="space-y-1 border-t border-wa-divider pt-2">
                    <p className="text-wa-text-secondary">
                      {pillarFacts.assessed.toLocaleString()} of {pillarFacts.applicable.toLocaleString()} applicable
                      evaluated
                    </p>
                    <p className="text-wa-text-muted">
                      {evidenceMix(
                        score?.composition.observed ?? 0,
                        score?.composition['admin-collected'] ?? 0,
                        score?.composition.attested ?? 0
                      )}
                    </p>
                    {automated ? (
                      <p className="text-wa-text-muted">
                        {requirementsIssue != null
                          ? 'Requirements that need a person unavailable'
                          : humanNeeded == null
                            ? requirementsLoading
                              ? 'Reading the requirements that need a person'
                              : 'Requirements that need a person not read'
                            : humanNeeded === 0
                              ? 'Nothing here needs a person'
                              : `${countPhrase(humanNeeded, 'requirement')} ${humanNeeded === 1 ? 'needs' : 'need'} a person and will show as not answered`}
                      </p>
                    ) : (
                      <p className={(humanAttention ?? 0) > 0 ? 'text-wa-warning' : 'text-wa-text-muted'}>
                        {requirementsIssue != null
                          ? 'Human-evidence questions unavailable'
                          : humanAttention == null && requirementsLoading
                            ? 'Reading human-evidence questions'
                            : humanAttention == null
                              ? 'Human-evidence questions not read'
                              : humanAttention > 0
                                ? `${countPhrase(humanAttention, 'human-evidence question')} ${humanAttention === 1 ? 'needs' : 'need'} attention`
                                : 'No human-evidence questions need attention'}
                      </p>
                    )}
                  </div>
                )}

                {measurement?.carriedForward === true && (
                  <p className="inline-flex items-start gap-1 text-wa-text-secondary">
                    <History aria-hidden className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>
                      Carried forward from{' '}
                      <Link
                        className="font-semibold text-wa-action hover:underline"
                        to={runHistoryPath({ id: measurement.scanId, stamp: scan.stamp })}
                      >
                        the {measuredDate(measurement.measuredAt)} scan
                      </Link>
                    </span>
                  </p>
                )}

                <div className="mt-auto flex flex-col items-start gap-2 pt-1">
                  {standing !== AWAITING && (
                    <Badge tone={standing.tone} Icon={standing.Icon}>
                      {standing.label}
                    </Badge>
                  )}
                  {/* An automated pillar has no question to answer and no decision of its own to
                      open: the publish action above records every pillar at once. */}
                  {!automated && (
                    <Link
                      className="font-semibold text-wa-action hover:underline"
                      to={
                        !inReview && scan.stamp.definition != null
                          ? answerWalkForAssessmentPath(scan.stamp.definition.id, pillar.id)
                          : continuationPath(scan, reviewId, pillar.id)
                      }
                    >
                      {pillarLinkLabel(standing, humanAttention, reviewable, inReview)}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/** The next action as a card: what it is, the one reason for it, one filled action and one text link. */
export function NextActionCard({
  title,
  lead,
  action,
  secondary,
  issues,
}: {
  readonly title: string;
  readonly lead: ReactNode;
  readonly action: ReactNode;
  readonly secondary?: ReactNode;
  readonly issues?: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3 rounded-lg border border-wa-border p-6">
      <p className="wa-type-eyebrow">Next action</p>
      <h3 id={`${id}-title`} className="wa-type-title">
        {title}
      </h3>
      <p className="text-wa-text-secondary">{lead}</p>
      {issues}
      <div className="flex flex-wrap items-center gap-3">
        {action}
        {secondary}
      </div>
    </section>
  );
}

/**
 * Publish the automated report: the action, its one consequence, the pass, and a stop.
 *
 * The consequence is a second step rather than a dialog, the way the review page asks before a
 * decision that is written once: the button that opened it is replaced, so focus moves to the
 * proceeding button, which the consequence describes. Progress is announced politely as each pillar
 * lands; a stop is an alert, because it needs the person.
 */
export function AutomatedPublishAction({
  title,
  lead,
  consequence,
  publish,
  pillarTitle,
  evidence,
  issues,
}: {
  readonly title: string;
  readonly lead: string;
  readonly consequence: string;
  readonly publish?: PublishControls;
  readonly pillarTitle: (pillarId: string) => string;
  /** The run record, for the person who wants to see what was collected before publishing. */
  readonly evidence: string;
  readonly issues?: ReactNode;
}) {
  const [confirming, setConfirming] = useState(publish?.confirming === true);
  const noticeId = useId();
  const opener = useRef<HTMLButtonElement | null>(null);
  const proceed = useRef<HTMLButtonElement | null>(null);
  const status = useRef<HTMLParagraphElement | null>(null);
  const retry = useRef<HTMLButtonElement | null>(null);
  const moved = useRef(false);
  const phase = publish?.phase ?? 'idle';

  // Every step replaces the control the person just pressed, so each one moves focus to what took
  // its place: the proceeding button (which the consequence describes), back to the opener, the
  // progress line, or the retry. Without this focus lands on the body and the new step renders
  // where nobody is told about it. Only after a press: arriving on the page moves nothing.
  useEffect(() => {
    if (!moved.current) return;
    if (phase === 'working') status.current?.focus();
    else if (phase === 'stopped') retry.current?.focus();
    else if (phase === 'idle') (confirming ? proceed : opener).current?.focus();
  }, [confirming, phase]);

  const press = (next: () => void) => () => {
    moved.current = true;
    next();
  };

  const secondary = (
    <Link className="wa-customer-tertiary-action" to="/definitions">
      {ADD_ANSWERS_INSTEAD}
    </Link>
  );

  if (phase === 'working') {
    return (
      <NextActionCard
        title={title}
        lead={lead}
        issues={issues}
        action={
          <div className="flex w-full flex-col gap-2">
            <p ref={status} tabIndex={-1} role="status" aria-atomic="true" className="font-semibold tabular-nums">
              {publish == null ? '' : publishProgress(publish.done, publish.total)}
            </p>
            <progress
              className="h-2 w-full"
              max={publish?.total ?? 1}
              value={publish?.done ?? 0}
              aria-label="Pillars recorded"
            />
            {publish?.current != null && <p className="text-wa-text-secondary">{pillarTitle(publish.current)}</p>}
          </div>
        }
      />
    );
  }

  if (phase === 'stopped') {
    return (
      <NextActionCard
        title={title}
        lead={lead}
        issues={
          <>
            {issues}
            <p role="alert" className="text-wa-danger">
              {publish?.error}
            </p>
            <p className="text-wa-text-secondary tabular-nums">
              {publish == null ? '' : publishStopped(publish.done, publish.total)}
            </p>
          </>
        }
        action={
          <button
            ref={retry}
            type="button"
            className="wa-customer-primary-action"
            disabled={publish?.ready !== true}
            onClick={press(() => publish?.publish())}
          >
            Try again
          </button>
        }
        secondary={secondary}
      />
    );
  }

  if (phase === 'finished') {
    return (
      <NextActionCard
        title={title}
        lead={lead}
        action={
          <p role="status" className="font-semibold">
            The report is published.
          </p>
        }
      />
    );
  }

  return (
    <NextActionCard
      title={title}
      lead={lead}
      issues={issues}
      action={
        confirming ? (
          <div className="flex w-full flex-col gap-3">
            <p id={noticeId} className="font-semibold">
              {consequence}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                ref={proceed}
                type="button"
                className="wa-customer-primary-action"
                aria-describedby={noticeId}
                disabled={publish?.ready !== true}
                onClick={press(() => publish?.publish())}
              >
                {PUBLISH_NOW}
              </button>
              <button
                type="button"
                className="wa-customer-secondary-action"
                onClick={press(() => setConfirming(false))}
              >
                Not now
              </button>
            </div>
          </div>
        ) : (
          <button
            ref={opener}
            type="button"
            className="wa-customer-primary-action"
            disabled={publish?.ready !== true}
            onClick={press(() => setConfirming(true))}
          >
            {PUBLISH_AUTOMATED}
          </button>
        )
      }
      secondary={
        confirming ? undefined : (
          <span className="flex flex-wrap items-center gap-3">
            {secondary}
            <Link className="wa-customer-tertiary-action" to={evidence}>
              Inspect collected evidence
            </Link>
          </span>
        )
      }
    />
  );
}
