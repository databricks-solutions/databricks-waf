// The start decision stays short; comparison and scope controls open on request.
import { ArrowRight, ListChecks, ScanSearch } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import type { JourneyStart, QuestionCounts } from '../../api/journey';
import { questionsIn } from '../../api/journey';
import type { AssessmentJourney } from '../../api/types';
import {
  CHOOSER,
  COMPARISON_CAPTION,
  JOURNEY_COPY,
  JOURNEY_ORDER,
  comparisonRows,
  describePhase,
  existingAction,
  type AssessmentStanding,
} from './journey-language';
import { JourneyNotice } from './JourneyNotice';

export const CHOOSER_TOUR = 'mode-chooser';
export interface OfferedPillar {
  readonly id: string;
  readonly title: string;
}
export interface ExistingAssessment {
  readonly id: string;
  readonly name: string;
  readonly scope: string;
  readonly pillars?: readonly string[];
  readonly standing?: AssessmentStanding;
}
export interface JourneyChooserProps {
  readonly pillars: readonly OfferedPillar[];
  readonly questions?: QuestionCounts;
  readonly existing: Readonly<Partial<Record<AssessmentJourney, ExistingAssessment>>>;
  readonly lookbackDays: number;
  readonly starter: Pick<JourneyStart, 'start' | 'run' | 'working' | 'attempt' | 'phase' | 'failure' | 'dismiss'>;
  readonly blocked?: string;
  readonly running?: boolean;
  readonly questionsTo: (definitionId: string) => string;
  readonly onExit: () => void;
  readonly showFailure?: boolean;
  readonly reasonId?: string;
}
export function startReason(blocked: string | undefined, running: boolean, working: boolean): string | undefined {
  if (blocked != null) return blocked;
  if (running && !working) return 'A run is in progress. Follow it on the Overview.';
  return undefined;
}

export function JourneyChooser({
  pillars,
  questions,
  existing,
  lookbackDays,
  starter,
  blocked,
  running = false,
  questionsTo,
  onExit,
  showFailure = true,
  reasonId: givenReasonId,
}: JourneyChooserProps) {
  const id = useId();
  const reasonId = givenReasonId ?? `${id}-reason`;
  const [chosen, setChosen] = useState<readonly string[] | undefined>(undefined);
  const reason = startReason(blocked, running, starter.working);
  return (
    <section
      id="journeys"
      tabIndex={-1}
      data-tour={CHOOSER_TOUR}
      aria-labelledby={`${id}-title`}
      className="wa-start-choice"
    >
      <div className="wa-start-section-heading">
        <h2 id={`${id}-title`} className="wa-type-section">
          Choose your approach
        </h2>
        <span>Same checks. Your choice of evidence.</span>
      </div>
      {reason != null && (
        <div id={reasonId} className="wa-notice-warning" role="status">
          <p>
            {reason}{' '}
            {blocked == null && (
              <Link to="/overview" className="text-wa-action underline">
                Follow run
              </Link>
            )}
          </p>
        </div>
      )}
      <div className="wa-start-cards">
        {JOURNEY_ORDER.map((journey) => {
          const guided = journey === 'guided';
          const current = existing[journey];
          const action = current == null ? undefined : existingAction(journey, current.name, current.standing);
          const mine = starter.working && starter.attempt?.journey === journey;
          const noPillars = guided && current == null && chosen?.length === 0;
          const disabled = reason != null || starter.working || noPillars;
          const Icon = guided ? ListChecks : ScanSearch;
          const count = questionsIn(questions, current?.pillars ?? chosen, 'all');
          const label = mine
            ? 'Starting…'
            : (action?.label ?? (guided ? 'Start guided assessment' : 'Start automated assessment'));
          const press = () => {
            if (disabled) return;
            if (current != null) starter.run(current.id, journey);
            else starter.start(journey, guided && chosen != null ? { pillars: chosen } : {});
          };
          return (
            <section
              key={journey}
              data-journey={journey}
              aria-labelledby={`${id}-${journey}`}
              className="wa-start-card"
            >
              <div className="wa-start-card-top">
                <span className="wa-start-mode-icon">
                  <Icon aria-hidden="true" />
                </span>
                {guided && <span className="wa-start-recommendation">Recommended</span>}
              </div>
              <h3 id={`${id}-${journey}`}>{JOURNEY_COPY[journey].name}</h3>
              <p className="wa-start-card-lead">
                {guided ? 'Checks + your team’s answers' : 'Checks only, no questionnaire'}
              </p>
              <p id={`${id}-${journey}-detail`} className="wa-start-card-detail">
                {guided
                  ? 'Add context for practices that data cannot show.'
                  : 'Publish from automated evidence. Practices that need answers stay unmeasured.'}
              </p>
              {current != null && (
                <p className="wa-start-existing">
                  Continue: <strong>{current.name}</strong>
                </p>
              )}
              <div className="wa-start-card-action">
                {action?.kind === 'questions' && current != null ? (
                  <Link
                    className={guided ? 'wa-customer-primary-action' : 'wa-customer-secondary-action'}
                    to={questionsTo(current.id)}
                  >
                    {label}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    className={guided ? 'wa-customer-primary-action' : 'wa-customer-secondary-action'}
                    aria-disabled={disabled || undefined}
                    aria-busy={mine || undefined}
                    aria-describedby={`${id}-${journey}-detail${reason != null ? ` ${reasonId}` : ''}`}
                    onClick={press}
                  >
                    {label}
                    <ArrowRight aria-hidden="true" />
                  </button>
                )}
                {current != null && (
                  <button
                    type="button"
                    className="wa-customer-tertiary-action"
                    aria-disabled={disabled || undefined}
                    onClick={() => {
                      if (!disabled) starter.start(journey);
                    }}
                  >
                    Start another
                  </button>
                )}
              </div>
              <div className="wa-start-card-extra">
                {guided && current == null && (
                  <PillarPicker pillars={pillars} questions={questions} chosen={chosen} onChosen={setChosen} />
                )}
                {guided && count != null && (
                  <span className="wa-start-question-count">{count} questions available. Answers save as you go.</span>
                )}
                {!guided && <span className="wa-start-question-count">Switch to Guided to add answers later.</span>}
              </div>
            </section>
          );
        })}
      </div>
      <p className="wa-start-defaults">
        New assessments cover all visible workspaces, {pillars.length || 'all'} pillars and {lookbackDays} days.
        <Link to="/definitions/setup">Customize scope</Link>
      </p>
      <div className="wa-start-feedback" role="status" aria-live="polite">
        {starter.working && starter.phase != null ? describePhase(starter.phase) : ''}
      </div>
      {showFailure && starter.failure != null && (
        <JourneyNotice
          failure={starter.failure}
          attempt={starter.attempt}
          onDismiss={starter.dismiss}
          onRetry={(attempt) => starter.run(attempt.definitionId, attempt.journey)}
        />
      )}
      <div className="wa-start-secondary">
        <details>
          <summary>Compare approaches</summary>
          <Comparison questions={questionsIn(questions, chosen, 'all')} />
        </details>
        <button type="button" className="wa-customer-tertiary-action" onClick={onExit}>
          Open Overview
          <ArrowRight aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

/**
 * Which pillars a new guided assessment asks about.
 *
 * A native disclosure, closed by default because every pillar is the answer most people want, and
 * one disclosure in the view is all the pattern allows. Ticking every box again goes back to "every
 * pillar" rather than to a list of today's seven, which is the same distinction the setup makes.
 */
export function PillarPicker({
  pillars,
  questions,
  chosen,
  onChosen,
  open,
}: {
  readonly pillars: readonly OfferedPillar[];
  readonly questions?: QuestionCounts;
  readonly chosen: readonly string[] | undefined;
  readonly onChosen: (pillars: readonly string[] | undefined) => void;
  /** Open on first render; for a test or a deep link, since a person opens it themselves. */
  readonly open?: boolean;
}) {
  const picked = new Set(chosen ?? pillars.map((pillar) => pillar.id));

  function toggle(id: string): void {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    const ids = pillars.map((pillar) => pillar.id).filter((one) => next.has(one));
    onChosen(ids.length === pillars.length ? undefined : ids);
  }

  return (
    <details className="group" {...(open === true ? { open: true } : {})}>
      <summary className="cursor-pointer text-wa-action">{CHOOSER.choosePillars}</summary>
      <fieldset className="mt-3 flex flex-col gap-2">
        <legend className="wa-label">{CHOOSER.pillarsLegend}</legend>
        {pillars.map((pillar) => {
          const count = questions?.byPillar[pillar.id];
          return (
            <label key={pillar.id} className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1 shrink-0"
                checked={picked.has(pillar.id)}
                onChange={() => toggle(pillar.id)}
              />
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <span className="text-wa-text">{pillar.title}</span>
                {count != null && (
                  <span className="text-wa-text-muted">{`${String(count)} question${count === 1 ? '' : 's'}`}</span>
                )}
              </span>
            </label>
          );
        })}
        {picked.size === 0 && (
          <p className="text-wa-danger" role="alert">
            {CHOOSER.noPillars}
          </p>
        )}
      </fieldset>
    </details>
  );
}

/** What each journey produces, as a table a screen reader can move through by row. */
function Comparison({ questions }: { readonly questions?: number }) {
  const rows = comparisonRows(questions);
  return (
    <table className="wa-table" data-responsive-records>
      <caption className="wa-type-title pb-3 text-left">{COMPARISON_CAPTION}</caption>
      <thead>
        <tr>
          <th scope="col">
            <span className="sr-only">What differs</span>
          </th>
          {JOURNEY_ORDER.map((journey) => (
            <th key={journey} scope="col">
              {JOURNEY_COPY[journey].name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.aspect}>
            <th scope="row" className="static h-auto py-2 text-left whitespace-normal">
              {row.aspect}
            </th>
            {JOURNEY_ORDER.map((journey) => (
              <td key={journey} data-label={JOURNEY_COPY[journey].name}>
                {row[journey]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
