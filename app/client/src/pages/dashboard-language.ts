// What the Dashboard may say, in one place, because most of it is a statement about a number.
//
// The hero leads with whatever limits trust in the posture, the way the design brief's pattern 5d
// lays it out: a settled score says the score first and its coverage second; a directional one says
// its coverage first and the range second; a score too thin to read is not printed at all. Every
// clause restates a field the payload carries. Nothing here predicts how long a run will take, how
// far a score will move, or what the platform will do next.
//
// The automated journey publishes by recording every open pillar without a person's evidence. The
// server's word for that decision is `skipped`; nothing in this module says it. The customer's words
// are "Publish automated report" and "published from automated evidence".
//
// The pattern is review-language.ts: the constraint beside the sentence, and a test that holds it.

import {
  CONFIDENCE_LABEL,
  confidenceOf,
  estateCoverage,
  isDirectional,
  type CoverageFacts,
} from '../components/coverage';
import type { Posture } from '../components/coverage';
import type { Gap } from '../components/evidence-gaps';
import { elapsed } from './run-language';
import type { AssessmentJourney, AttestableRequirement, AssessmentReview, Score, ScanStatus } from '../api/types';

/**
 * The estate's posture kind, by the rule `postureOf` applies to a pillar.
 *
 * The estate score carries `overall` where a pillar carries `score`, so the rule is restated rather
 * than called. A run with no overall score is `insufficient`, never `unassessed`: something was run,
 * and "not assessed yet" would be false about it. `unassessed` is the Dashboard before any run.
 */
export function estatePosture(score: Score): Posture {
  const coverage = estateCoverage(score);
  if (score.overall == null) return { kind: 'insufficient' };
  if (coverage.scored <= 2 && coverage.applicable >= 8) return { kind: 'insufficient' };
  if (isDirectional(score.range)) {
    return { kind: 'directional', score: score.overall, ...(score.range != null ? { range: score.range } : {}) };
  }
  return { kind: 'scored', score: score.overall };
}

/** The two clauses of the hero statement: what limits trust first, in primary ink, then the other fact. */
export interface PostureStatement {
  readonly lead: string;
  readonly support: string;
}

/**
 * The hero statement for one posture kind.
 *
 * `insufficient` never prints a number: 0.0 on a page of numbers reads as a failed estate, the
 * misreading `coverage.ts` exists to prevent. Its gaps are the requirements with no outcome.
 */
export function postureStatement(posture: Posture, coverage: CoverageFacts): PostureStatement {
  const assessed = `${coverage.assessed.toLocaleString()} of ${coverage.applicable.toLocaleString()} requirements are assessed.`;
  if (posture.kind === 'scored') {
    return { lead: `Posture is ${String(Math.round(posture.score))} out of 100.`, support: assessed };
  }
  if (posture.kind === 'directional') {
    const range = posture.range;
    return {
      lead: assessed,
      support:
        range == null
          ? `Posture so far is ${String(Math.round(posture.score))} and can still move.`
          : `Posture so far is ${String(Math.round(range.low))} to ${String(Math.round(range.high))} and can still move.`,
    };
  }
  if (posture.kind === 'insufficient') {
    const open = coverage.unmeasured;
    return {
      lead: 'Too little is measured to score this estate.',
      support: `${open.toLocaleString()} evidence ${open === 1 ? 'gap is' : 'gaps are'} open.`,
    };
  }
  return { lead: 'This estate has not been assessed yet.', support: 'Choose how to assess it.' };
}

/** Whether a hero is showing the published report or a run that has not been published yet. */
export type HeroPublication =
  { readonly kind: 'published'; readonly at: string; readonly automated: boolean } | { readonly kind: 'indicative' };

export const INDICATIVE_LABEL = 'Indicative, not yet published';
export const PUBLISHED_FROM_AUTOMATED = 'Published from automated evidence';

/**
 * The context line above the statement: which assessment, when it was measured, and whether this is
 * the published report. The last clause is what keeps an indicative reading from passing as posture.
 */
export function heroContext(input: {
  readonly name?: string;
  readonly measuredAt: string;
  readonly publication: HeroPublication;
}): readonly string[] {
  const publication =
    input.publication.kind === 'indicative'
      ? INDICATIVE_LABEL
      : `${input.publication.automated ? PUBLISHED_FROM_AUTOMATED : 'Published'} ${onDate(input.publication.at)}`;
  return [
    ...(input.name != null && input.name.trim() !== '' ? [input.name] : []),
    `Measured ${onDate(input.measuredAt)}`,
    publication,
  ];
}

/** One supporting fact beside the statement: a label, a value and one line of qualification. */
export interface HeroSignal {
  readonly label: string;
  readonly value: string;
  /** The unit or denominator, set apart from the figure because it is not the measurement. */
  readonly unit?: string;
  readonly detail: string;
}

export function coverageSignal(coverage: CoverageFacts): HeroSignal {
  return {
    label: 'Coverage',
    value: String(Math.round(coverage.percent)),
    unit: '%',
    detail: `${coverage.assessed.toLocaleString()} of ${coverage.applicable.toLocaleString()} assessed`,
  };
}

/**
 * The posture signal. A directional value is a range, said as one, because a single number would be
 * read as settled; an insufficient one shows no value at all.
 */
export function postureSignal(posture: Posture): HeroSignal {
  if (posture.kind === 'scored') {
    return {
      label: 'Posture',
      value: String(Math.round(posture.score)),
      unit: '/100',
      detail: 'Of what was evaluated',
    };
  }
  if (posture.kind === 'directional') {
    const range = posture.range;
    return {
      label: 'Posture',
      value:
        range == null
          ? String(Math.round(posture.score))
          : `${String(Math.round(range.low))} to ${String(Math.round(range.high))}`,
      detail: 'Directional, can still move',
    };
  }
  return {
    label: 'Posture',
    value: '—',
    detail: posture.kind === 'insufficient' ? 'Too little measured' : 'Not assessed',
  };
}

/**
 * Confidence in the app's own labels, from coverage alone, with the one reason it is that.
 *
 * The reason is the input `confidenceOf` used: whether most of what was evaluated rests on answers,
 * and otherwise how much of the applicable framework was evaluated.
 */
export function confidenceSignal(coverage: CoverageFacts): HeroSignal {
  const confidence = confidenceOf(coverage);
  const detail =
    confidence === 'none'
      ? coverage.excludedByDecision > 0
        ? 'Nothing is in the score'
        : 'Nothing is evaluated yet'
      : coverage.attestedPercent > 50
        ? 'Most of what is evaluated rests on answers'
        : coverage.percent >= 80
          ? 'Coverage is high'
          : coverage.percent >= 50
            ? 'Coverage is moderate'
            : 'Coverage is low';
  return { label: 'Confidence', value: CONFIDENCE_LABEL[confidence], detail };
}

/** One part of the composition bar: what the applicable requirements rest on. */
export interface CompositionPart {
  readonly key: 'measured' | 'answered' | 'unmeasured';
  readonly label: string;
  readonly count: number;
  /** Share of the applicable requirements, 0 to 100. */
  readonly percent: number;
}

/**
 * Measured, answered and unmeasured, as shares of the applicable requirements.
 *
 * The three add up to the applicable count: assessed and unmeasured do by construction, and the
 * answered part is taken out of the assessed one rather than added to it. Answered comes from the
 * scored composition, which can be smaller than the assessed count where the catalogue aliases a
 * requirement, so it is capped at the assessed count rather than allowed to overrun it.
 */
export function compositionParts(coverage: CoverageFacts): readonly CompositionPart[] {
  const answered = Math.min(coverage.attested, coverage.assessed);
  const share = (count: number) => (coverage.applicable === 0 ? 0 : (count / coverage.applicable) * 100);
  return [
    {
      key: 'measured',
      label: 'Measured',
      count: coverage.assessed - answered,
      percent: share(coverage.assessed - answered),
    },
    { key: 'answered', label: 'Answered', count: answered, percent: share(answered) },
    { key: 'unmeasured', label: 'Unmeasured', count: coverage.unmeasured, percent: share(coverage.unmeasured) },
  ];
}

/**
 * The measurement gaps as an automated assessment can act on them.
 *
 * An automated assessment refuses answers, so a gap whose action is answering offers the switch to
 * Guided instead, which lives on the assessments page. Every other gap is unchanged.
 */
export function journeyGaps(gaps: readonly Gap[], journey: AssessmentJourney): readonly Gap[] {
  if (journey === 'guided') return gaps;
  return gaps.map((gap) =>
    ANSWERED_BY_A_PERSON.has(gap.id) || gap.action?.to === '/answers'
      ? { ...gap, action: { label: 'Add answers', to: '/definitions' } }
      : gap
  );
}

/** The gaps only an answer closes: practices no telemetry observes, and access no install can hold. */
const ANSWERED_BY_A_PERSON: ReadonlySet<string> = new Set(['attestation', 'blocked-scope']);

/** The imperative title of a measurement gap's action, in the words of the journey that owns it. */
export function gapActionTitle(gap: Gap, journey: AssessmentJourney = 'guided'): string {
  const count = gap.blocked.toLocaleString();
  if (gap.id === 'attestation') {
    return journey === 'automated'
      ? `Add answers for ${count} practice requirements`
      : `Answer ${count} practice requirements`;
  }
  if (gap.id === 'blocked-scope') {
    return journey === 'automated'
      ? `Add answers for ${count} requirements this app cannot read`
      : `Answer ${count} requirements this app cannot read`;
  }
  if (gap.id === 'unreadable') return `Restore evidence for ${count} unreadable requirements`;
  if (gap.id === 'unbuilt') return `Review ${count} requirements without an automated check`;
  if (gap.id === 'unassessed-pillars') return `Review ${count} requirements this version does not assess`;
  if (gap.id === 'not-applicable') return `Review ${count} excluded requirement${gap.blocked === 1 ? '' : 's'}`;
  if (gap.id === 'silent-signals') {
    return `Inspect ${count} collector${gap.blocked === 1 ? '' : 's'} that returned nothing`;
  }
  if (gap.counted) return `Resolve ${count} unanswered requirements`;
  return `Review ${gap.title.toLowerCase()}`;
}

/* ------------------------------------------------------------------------------------------------ */
/* Before a published report: the indicative state, by journey.                                     */
/* ------------------------------------------------------------------------------------------------ */

export const PUBLISH_AUTOMATED = 'Publish automated report';
export const PUBLISH_NOW = 'Publish now';
export const ADD_ANSWERS_INSTEAD = 'Add answers instead';
export const ANSWER_REMAINING = 'Answer the remaining questions';
export const REVIEW_AND_PUBLISH = 'Review and publish';

export function automatedReadyTitle(complete: boolean): string {
  return complete ? 'Your automated results are ready' : 'Automated results from a partial run';
}

export function guidedReadyTitle(complete: boolean): string {
  return complete ? 'Your indicative results are ready' : 'Indicative results from the partial run';
}

/**
 * The requirements a publication from automated evidence leaves without an answer.
 *
 * The server freezes, for each pillar it records without a person's evidence, every requirement in
 * that pillar a person would have to answer that is not optional; a capped measurement stands on
 * its own reading and is not among them. A pillar already confirmed keeps its answers. So this
 * counts the non-optional requirements of every selected pillar that is not confirmed, from the
 * question set the app read for the run. Unknown while that set is unread, never zero.
 */
export function needsPersonCount(
  requirements: readonly Pick<AttestableRequirement, 'pillarId' | 'askedBecause'>[] | undefined,
  pillarIds: readonly string[],
  review: Pick<AssessmentReview, 'pillars'> | undefined
): number | undefined {
  if (requirements == null) return undefined;
  const confirmed = new Set(
    (review?.pillars ?? []).filter((one) => one.kind === 'confirmed').map((one) => one.pillarId)
  );
  const counted = new Set(pillarIds.filter((pillarId) => !confirmed.has(pillarId)));
  return requirements.filter((one) => counted.has(one.pillarId) && one.askedBecause !== 'capped').length;
}

/**
 * The one consequence said before publishing from automated evidence.
 *
 * With the count when the question set was read, and without one when it was not: a sentence that
 * guessed a number would be the claim the payload does not carry.
 */
export function publishConsequence(needPerson: number | undefined): string {
  if (needPerson == null) {
    return 'Requirements that need a person will show as not answered and stay out of the score.';
  }
  if (needPerson === 0) return 'No requirement in this run needs a person, so none is left unanswered.';
  return `${needPerson.toLocaleString()} ${needPerson === 1 ? 'requirement that needs a person' : 'requirements that need a person'} will show as not answered and stay out of the score.`;
}

/** The line under the automated result's title, before the person has pressed anything. */
export function automatedReadyLead(needPerson: number | undefined): string {
  const tail =
    needPerson == null
      ? 'Requirements only a person can settle stay unanswered.'
      : needPerson === 0
        ? 'Nothing in this run needs a person.'
        : `${needPerson.toLocaleString()} ${needPerson === 1 ? 'requirement only a person can settle stays' : 'requirements only a person can settle stay'} unanswered.`;
  return `These scores come from automated evidence only and are not published yet. ${tail}`;
}

/** While a pass is writing: which pillar of how many. Counts the pillar being written as the current one. */
export function publishProgress(done: number, total: number): string {
  const at = Math.min(done + 1, total);
  return `Publishing ${String(at)} of ${String(total)} ${total === 1 ? 'pillar' : 'pillars'}`;
}

/** After a refused write: what is recorded, and what trying again does. */
export function publishStopped(done: number, total: number): string {
  return `${String(done)} of ${String(total)} ${total === 1 ? 'pillar is' : 'pillars are'} recorded. Trying again continues with the rest.`;
}

/**
 * Whether a guided assessment still has a question that holds up its review, among the pillars
 * the run covers. A due answer still counts, so it is not one; an optional capped one is not either.
 */
export function remainingQuestions(
  requirements: readonly AttestableRequirement[] | undefined,
  pillarIds: readonly string[],
  needsAnswer: (requirement: AttestableRequirement) => boolean
): number | undefined {
  if (requirements == null) return undefined;
  const covered = new Set(pillarIds);
  return requirements.filter((one) => covered.has(one.pillarId) && needsAnswer(one)).length;
}

export function guidedReadyLead(remaining: number | undefined): string {
  if (remaining == null) return 'Answer the questions only a person can settle, then review and publish the report.';
  if (remaining === 0)
    return 'Every question this run needs answered has an answer that counts. Review and publish the report.';
  return `${remaining.toLocaleString()} ${remaining === 1 ? 'question needs' : 'questions need'} an answer before the review can confirm every pillar.`;
}

/** The walk for a saved assessment's own questions, not a run's: the questionnaire the Guided journey opens. */
export function questionnairePath(definitionId: string): string {
  return `/answers/walk?${new URLSearchParams({ definitionId }).toString()}`;
}

/* ------------------------------------------------------------------------------------------------ */
/* While a run collects, and before anything has run.                                               */
/* ------------------------------------------------------------------------------------------------ */

export const COLLECTING_LEAD = 'Collecting evidence for this estate.';
export const COLLECTING_SUPPORT = 'Indicative results appear here when the run finishes.';

/**
 * The run band's facts, as a list: who started it, how long it has run, what it has done.
 *
 * No percentage and no estimate, for the reason RunInFlight gives: the number of calls a run makes is
 * not known when it starts, so any denominator would be invented.
 */
export function collectingFacts(run: ScanStatus | undefined, now: number): readonly { label: string; value: string }[] {
  if (run == null) return [{ label: 'Status', value: 'Starting a run' }];
  const started =
    run.trigger === 'scheduled' ? 'The schedule' : run.actor != null && run.actor !== '' ? run.actor : 'Not reported';
  const calls = run.callsMade;
  const work =
    run.running && calls == null
      ? 'Collecting on another instance'
      : calls == null || calls === 0
        ? 'Planning the queries it will run'
        : calls === 1
          ? '1 query'
          : `${calls.toLocaleString()} queries and API calls`;
  return [
    { label: 'Started by', value: started },
    ...(run.startedAt != null ? [{ label: 'Running for', value: elapsed(run.startedAt, now) }] : []),
    { label: 'So far', value: work },
  ];
}

export const START_ACTION = 'Choose a mode';
export const RUN_FIRST = 'Run assessment';

/** The line under "not assessed yet" once an assessment exists but has never run. */
export function notYetRunSupport(journey: AssessmentJourney): string {
  return journey === 'automated'
    ? 'Run it to collect evidence, then publish the automated report.'
    : 'Run it to collect evidence. You can answer its questions before, during or after the run.';
}

function onDate(value: string): string {
  const when = new Date(value);
  if (Number.isNaN(when.getTime())) return 'on an unrecorded date';
  return when.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/** The phrase a row ends with, so a test and the meter agree on what is said for each kind. */
export function postureWords(posture: Posture | undefined): string {
  if (posture == null || posture.kind === 'unassessed') return 'Not assessed';
  if (posture.kind === 'insufficient') return 'Too little measured';
  if (posture.kind === 'directional') {
    return posture.range == null
      ? `${String(Math.round(posture.score))}, can still move`
      : `${String(Math.round(posture.range.low))} to ${String(Math.round(posture.range.high))}`;
  }
  return `${String(Math.round(posture.score))}/100`;
}
