// Picking up where you left off.
//
// Shown only when something exists to pick up, and above the chooser for that reason: a returning reader
// came back for one of these, not for a new one. Each row is one assessment with its journey, where its
// latest run stands, and the one next thing to do with it — so the row answers "what now" rather than
// listing everything an assessment can do, which the assessments page still does.
//
// The rows are the most recent few, not all of them, because each standing is a history read and the
// list page is one link away for anybody who wants the rest. An unfinished setup is listed first when
// there is one: it is the work most likely to be lost by starting something new.

import { Link } from 'react-router';
import { assessmentOverviewPath } from '../../assessment-continuation';
import type { JourneyStart } from '../../api/journey';
import { questionsPath } from '../../api/journey';
import type { AssessmentJourney } from '../../api/types';
import { CONTINUE } from '../orientation-language';
import { describeStanding, nextStep, offersRunAgain, type AssessmentStanding } from './journey-language';
import { JourneyTag } from '../JourneyTag';

/** How many assessments the Start page lists before sending a reader to the full list. */
export const CONTINUE_ROWS = 3;

export interface ContinueItem {
  readonly id: string;
  readonly name: string;
  readonly journey: AssessmentJourney;
  readonly standing?: AssessmentStanding;
}

export interface ContinueListProps {
  readonly items: readonly ContinueItem[];
  /** A new assessment somebody started writing and did not finish. */
  readonly unfinished?: { readonly name?: string };
  /** How many open assessments there are, so the link to the rest says whether there are more. */
  readonly total: number;
  readonly starter: Pick<JourneyStart, 'run' | 'working' | 'attempt'>;
  /**
   * The id of the sentence saying why a run cannot start now, when one cannot.
   *
   * An id rather than the sentence, because the page states the reason once, beside the chooser, and
   * every disabled button points at that one sentence instead of repeating it.
   */
  readonly blockedBy?: string;
}

export function ContinueList({ items, unfinished, total, starter, blockedBy }: ContinueListProps) {
  return (
    <section aria-labelledby="continue-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h2 id="continue-heading" className="wa-type-section">
          {CONTINUE.heading}
        </h2>
        <Link className="wa-customer-tertiary-action" to="/definitions">
          {total > items.length ? `${CONTINUE.all} (${String(total)})` : CONTINUE.all}
        </Link>
      </div>

      <ul className="divide-y divide-wa-divider rounded-xl border border-wa-border bg-wa-surface">
        {unfinished != null && (
          <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-4" data-continue="unfinished">
            <div className="flex min-w-0 flex-col gap-1">
              <h3 className="wa-type-title">{unfinished.name ?? CONTINUE.unnamed}</h3>
              <p className="text-wa-text-secondary">{CONTINUE.unfinished}</p>
            </div>
            <Link className="wa-customer-secondary-action" to="/definitions/setup">
              {CONTINUE.pickUp}
            </Link>
          </li>
        )}
        {items.map((item) => (
          <ContinueRow key={item.id} item={item} starter={starter} {...(blockedBy != null ? { blockedBy } : {})} />
        ))}
      </ul>
    </section>
  );
}

function ContinueRow({
  item,
  starter,
  blockedBy,
}: {
  readonly item: ContinueItem;
  readonly starter: ContinueListProps['starter'];
  readonly blockedBy?: string;
}) {
  const step = nextStep(item.journey, item.standing);
  const mine = starter.working && starter.attempt?.definitionId === item.id;
  const cannotRun = blockedBy != null || starter.working;
  const reason = blockedBy != null ? { 'aria-describedby': blockedBy } : {};
  const run = (): void => {
    if (cannotRun) return;
    starter.run(item.id, item.journey);
  };

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-4" data-continue={item.id}>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="wa-type-title min-w-0">{item.name}</h3>
          <JourneyTag journey={item.journey} />
        </div>
        {item.standing != null && (
          <p className="text-wa-text-secondary" data-standing={item.standing.kind}>
            {describeStanding(item.standing)}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {offersRunAgain(item.standing) && (
          <button
            type="button"
            className="wa-customer-tertiary-action"
            aria-label={`${CONTINUE.runAgain}: ${item.name}`}
            aria-disabled={cannotRun || undefined}
            {...reason}
            onClick={run}
          >
            {mine ? 'Starting the run…' : CONTINUE.runAgain}
          </button>
        )}
        {step.kind === 'run' ? (
          <button
            type="button"
            className="wa-customer-secondary-action"
            aria-label={`${step.label}: ${item.name}`}
            aria-disabled={cannotRun || undefined}
            aria-busy={mine || undefined}
            {...reason}
            onClick={run}
          >
            {mine ? 'Starting the run…' : step.label}
          </button>
        ) : (
          <Link
            className="wa-customer-secondary-action"
            aria-label={`${step.label}: ${item.name}`}
            to={step.kind === 'questions' ? questionsPath(item.id) : assessmentOverviewPath(item.id)}
          >
            {step.label}
          </Link>
        )}
      </div>
    </li>
  );
}
