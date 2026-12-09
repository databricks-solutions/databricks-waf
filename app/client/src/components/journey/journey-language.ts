// The two ways to assess, in the words a reader meets them with.
//
// One module for every surface that names a journey — the chooser on /start, the setup wizard, the
// assessments list — because the names are a promise and a promise worded three ways is three
// promises. "Evidence only" on one page and "fully automatic" on another would leave a reader
// wondering which one the app keeps.
//
// Every line here is held to the rule the rest of the product is: no count, duration or claim that
// the payload does not carry. The guided card's question count is therefore an argument, read from
// the live question list, and nothing here says how long anything takes. A time estimate was the
// obvious thing to put on a card like this and the one thing the app has no field for.

import type { AssessmentJourney } from '../../api/types';
import { JOURNEY_LABEL } from '../journey-words';

/** The order the chooser offers them in. Guided first, because it is the suggested one. */
export const JOURNEY_ORDER: readonly AssessmentJourney[] = ['guided', 'automated'];

/** The one the chooser suggests, and the only card with a filled button. */
export const SUGGESTED_JOURNEY: AssessmentJourney = 'guided';

export interface JourneyCopy {
  /** The customer name, as a label wherever an assessment's journey is shown. */
  readonly name: string;
  /** One line under the name. */
  readonly tagline: string;
  /** What comes out, in three short lines. Guided's second line is the live count; see `guidedGets`. */
  readonly gets: readonly string[];
  /** What the reader has to bring. */
  readonly needs: string;
  /** Who it suits, which is advice rather than a claim about the result. */
  readonly bestFor: string;
  /** The button that starts a new one. Names the action, so it reads alone in a list of buttons. */
  readonly start: string;
  /** One line for the setup wizard's choice, saying what choosing it changes beyond the tagline. */
  readonly consequence: string;
}

export const JOURNEY_COPY: Readonly<Record<AssessmentJourney, JourneyCopy>> = {
  guided: {
    name: JOURNEY_LABEL.guided,
    tagline: 'Evidence plus your answers.',
    gets: [
      'The same automated evidence',
      'Questions about the practices the app cannot read',
      'Your answers in the score, labelled as stated, not read',
    ],
    needs:
      'Someone who knows how the platform is run. Answer before, during or after collection; answers save as you go.',
    bestFor: 'A review that needs answers the app cannot read for itself',
    start: 'Start guided assessment',
    consequence: 'Adds questions about the practices the app cannot read. Answers are labelled as stated, not read.',
  },
  automated: {
    name: JOURNEY_LABEL.automated,
    tagline: 'Evidence only. No questions.',
    gets: [
      'A score from what the app can measure',
      'Practices only a person can confirm stay out of the score, and the report says so',
      'A report you can publish from automated evidence alone',
    ],
    needs:
      'Nobody to answer questions. It reads with your access, so anything you cannot see is reported as not measured.',
    bestFor: 'A first look, or a regular re-run',
    start: 'Start automated assessment',
    consequence: 'Practices only a person can confirm stay unanswered and out of the score, and the report says so.',
  },
};

/** The chooser's heading and the line under it. */
export const CHOOSER = {
  heading: 'How do you want to assess your platform?',
  lead: 'Both read the same evidence. Guided adds your answers about the practices no check can reach.',
  getsLabel: 'What you get',
  needsLabel: 'What it needs',
  bestForLabel: 'Best for',
  suggested: 'Suggested for a first assessment',
  // True because the assessments list offers "Add answers" on an automated assessment, and the server
  // always allows that move. The reverse is refused once answers are on record, so it is not offered.
  reversible: 'You can add answers to an automated assessment later.',
  // When those later answers count, said exactly: from the next pillar confirmed in review, which the
  // next run's review includes, and never by rewriting a report that is already published.
  reversibleDetail:
    'They count when a pillar is next confirmed in review, and the next run’s review includes them. A report ' +
    'that is already published stays as it was.',
  exit: 'Not now, open the Dashboard',
  choosePillars: 'Choose pillars',
  pillarsLegend: 'Pillars to ask about',
  noPillars: 'Choose at least one pillar.',
  createAnother: 'Create another',
} as const;

/**
 * Guided's second line, with the number of practice questions the chosen pillars carry.
 *
 * The practice questions are the questionnaire's core set, the ones it asks first (`isCore` in
 * components/walk.ts), so this is the number a reader meets on the first pass. `more` is the rest,
 * asked only if they keep going; the line says there are more without promising a first pass that
 * long. Undefined `count` is "not known yet", and the line then says what the questions are about
 * without a number, rather than a zero that would read as "no questions".
 */
export function guidedQuestionsLine(count: number | undefined, pillars: number | undefined, more = 0): string {
  if (count == null) return JOURNEY_COPY.guided.gets[1] ?? '';
  // Nothing ticked is a state the picker holds the start in; say what it is rather than "0 across 0".
  if (pillars === 0) return 'No pillars chosen yet, so no questions';
  const questions = plural(count, 'practice question');
  const across = pillars == null ? questions : `${questions} across ${plural(pillars, 'pillar')}`;
  return more > 0 ? `${across}, then more if you keep going` : across;
}

/** The card's three lines, with the live count in Guided's. */
export function journeyGets(
  journey: AssessmentJourney,
  count?: number,
  pillars?: number,
  more?: number
): readonly string[] {
  const lines = JOURNEY_COPY[journey].gets;
  if (journey !== 'guided') return lines;
  return lines.map((line, index) => (index === 1 ? guidedQuestionsLine(count, pillars, more) : line));
}

/** What a new one would cover, said under the button so "one action" never hides its scope. */
export function newScopeLine(pillars: number | undefined, offered: number, lookbackDays: number): string {
  const covering =
    pillars == null || pillars === offered ? 'every pillar' : `${plural(pillars, 'pillar')} of ${String(offered)}`;
  return `Every workspace you can see, ${covering}, the last ${plural(lookbackDays, 'day')}.`;
}

/** One row of the comparison under the cards. */
export interface ComparisonRow {
  readonly aspect: string;
  readonly guided: string;
  readonly automated: string;
}

/**
 * What each journey produces, row by row.
 *
 * The rows are the five things the two journeys differ on, and nothing about time: neither journey's
 * duration is in any payload. The question count is the live one when it is known.
 */
export function comparisonRows(questions: number | undefined, more = 0): readonly ComparisonRow[] {
  return [
    {
      aspect: 'Automated evidence',
      automated: 'System tables and workspace APIs, read as you',
      guided: 'The same',
    },
    {
      aspect: 'Questions',
      automated: 'None',
      guided:
        questions == null
          ? 'About the practices no check can reach'
          : more > 0
            ? `${plural(questions, 'practice question')} first, then ${String(more)} more about settings the app cannot settle`
            : plural(questions, 'practice question'),
    },
    {
      aspect: 'What the score covers',
      automated: 'What the app can measure',
      guided: 'What the app can measure, plus the practices you answer',
    },
    {
      aspect: 'Confidence',
      automated: 'Follows from how much was measured',
      guided: 'Follows from how much was measured or answered, with answers marked as stated',
    },
    {
      aspect: 'Publishing',
      automated: 'From automated evidence alone',
      guided: 'Once each pillar has been reviewed',
    },
  ];
}

export const COMPARISON_CAPTION = 'What each journey produces';

/**
 * Where an assessment stands, as far as its run history says.
 *
 * Three states, and they are the latest run's: never run, run and not published, run and published.
 * "In progress" is deliberately not one of them. The run status the app polls does not name the
 * assessment it belongs to, so a row cannot honestly claim the run is its own; the header's band says
 * a run is going, and whose.
 */
export type AssessmentStanding =
  | { readonly kind: 'not-run' }
  | { readonly kind: 'unpublished'; readonly lastRunAt: string; readonly runId: string }
  | { readonly kind: 'published'; readonly lastRunAt: string; readonly runId: string; readonly resultId: string };

/** The standing as one line. */
export function describeStanding(standing: AssessmentStanding): string {
  if (standing.kind === 'not-run') return 'Not run yet.';
  const when = `Last run ${describeDate(standing.lastRunAt)}.`;
  return standing.kind === 'published' ? `${when} Published.` : `${when} Not published yet.`;
}

/** The one next thing for an assessment, given its journey and where it stands. */
export type NextStep =
  | { readonly kind: 'run'; readonly label: string }
  | { readonly kind: 'questions'; readonly label: string }
  | { readonly kind: 'dashboard'; readonly label: string };

/**
 * What to do next with one assessment.
 *
 * A run that has not been published is finished differently by each journey: an automated one is
 * published from the Dashboard, a guided one needs its answers. A published one is read on the
 * Dashboard, which is also the safe answer when the standing could not be read.
 */
export function nextStep(journey: AssessmentJourney, standing: AssessmentStanding | undefined): NextStep {
  if (standing?.kind === 'not-run') return { kind: 'run', label: 'Run it now' };
  if (standing?.kind === 'unpublished' && journey === 'guided') return { kind: 'questions', label: 'Open questions' };
  return { kind: 'dashboard', label: 'Open Dashboard' };
}

/** Whether a row also offers a second run: only once there is a result to compare the next one to. */
export function offersRunAgain(standing: AssessmentStanding | undefined): boolean {
  return standing?.kind === 'published';
}

/**
 * The chooser card's primary action when an assessment of that journey already exists.
 *
 * Running the existing one is the primary path and creating another becomes a link, because a second
 * "Guided assessment" is rarely what somebody who already has one came back for. A guided assessment
 * whose run is waiting on answers continues rather than runs: starting another run would put a newer
 * reading in front of the questions they had not finished.
 */
export function existingAction(
  journey: AssessmentJourney,
  name: string,
  standing: AssessmentStanding | undefined
): { readonly kind: 'run' | 'questions'; readonly label: string } {
  if (journey === 'guided' && standing?.kind === 'unpublished') return { kind: 'questions', label: `Continue ${name}` };
  if (standing?.kind === 'not-run') return { kind: 'run', label: `Run ${name}` };
  return { kind: 'run', label: `Run ${name} again` };
}

/** What stops both journeys while somebody else's run is going. */
export const RUNNING_REASON = 'A run is already in progress. A new one can start when it finishes.';

/**
 * Why neither journey can start now, or nothing when both can.
 *
 * A refusal the server has already stated wins. A run in progress is the other reason, except when it is
 * the run this start just asked for: that one is the start succeeding, not something in its way.
 */
export function startReason(blocked: string | undefined, running: boolean, working: boolean): string | undefined {
  if (blocked != null) return blocked;
  if (running && !working) return RUNNING_REASON;
  return undefined;
}

/** What the button says while the start is under way, so the wait names its work. */
export type StartPhase = 'checking' | 'creating' | 'opening' | 'starting';

export function describePhase(phase: StartPhase): string {
  switch (phase) {
    case 'checking':
      return 'Checking whether a run is already going…';
    case 'creating':
      return 'Creating the assessment…';
    case 'opening':
      return 'Opening the assessment…';
    case 'starting':
      return 'Starting the run…';
  }
}

/** Why a start did not happen, in the reader's terms. */
export type JourneyFailure =
  | { readonly kind: 'not-allowed'; readonly group?: string; readonly detail: string }
  | { readonly kind: 'busy' }
  | { readonly kind: 'refused'; readonly detail: string; readonly definitionId: string }
  | { readonly kind: 'unlisted'; readonly definitionId: string }
  | { readonly kind: 'failed'; readonly detail: string };

export interface FailureCopy {
  readonly title: string;
  /** The server's own sentence where there is one, shown under the title rather than instead of it. */
  readonly detail?: string;
}

/**
 * A failure as a title and, where it helps, the server's sentence.
 *
 * The title is ours and plain; the detail is the server's and specific. Both, because the server's
 * paragraph about group membership is accurate and long, and the person reading it first needs to
 * know in one line that nothing was started and why.
 */
export function describeFailure(failure: JourneyFailure): FailureCopy {
  switch (failure.kind) {
    case 'not-allowed':
      return {
        title:
          failure.group != null
            ? `Starting an assessment is limited to members of the ${failure.group} group, and you are not one. ` +
              'Ask a workspace admin to add you to it directly.'
            : 'Starting an assessment is limited to members of the assessor group, and you are not one. ' +
              'Ask a workspace admin to add you to it directly.',
      };
    case 'busy':
      return {
        title: 'A run is already in progress. Only one runs at a time, so this one was not started.',
      };
    case 'refused':
      return {
        title: 'The assessment is saved, but its run was refused.',
        detail: failure.detail,
      };
    case 'unlisted':
      return {
        title: 'The assessment is saved, but the list of assessments could not be read again to open it.',
        detail: 'It is on the Assessments page, where it can be run.',
      };
    case 'failed':
      return { title: 'Nothing was started.', detail: failure.detail };
  }
}

/**
 * "Add answers" on an automated assessment, and the confirmation that precedes it.
 *
 * The confirmation says the three things the move does: it is a new version that changes nothing
 * else, the answers count from the next pillar confirmed in review (a published report is not
 * rewritten), and it is one-way once an answer is on record, because the server refuses the return.
 */
export const ADD_ANSWERS = {
  action: 'Add answers',
  working: 'Adding answers…',
  confirm: 'Make it guided',
  keep: 'Keep it automated',
  open: 'Open its questions',
} as const;

export function describeAddAnswers(name: string): readonly string[] {
  return [
    `Add answers to ${name}? It becomes a guided assessment, as a new version that changes nothing else.`,
    'Answers you record count when a pillar is next confirmed in review, and the next run’s review includes ' +
      'them. A report that is already published stays as it was.',
    'Once an answer is on record, it cannot go back to automated.',
  ];
}

export function describeAddedAnswers(name: string): string {
  return `${name} is now guided.`;
}

/** The readiness refusal that stops both buttons before anybody presses one. */
export function describePermission(group: string): string {
  return (
    `Starting an assessment is limited to members of the ${group} group, and you are not one. ` +
    'You can still read everything here. Ask a workspace admin to add you to the group directly.'
  );
}

/** A day a reader recognises, in their own locale. */
export function describeDate(iso: string): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return iso;
  return when.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function plural(count: number, noun: string): string {
  return `${String(count)} ${noun}${count === 1 ? '' : 's'}`;
}
