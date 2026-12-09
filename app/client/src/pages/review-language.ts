// What the review surface may say, in one place because most of it is a refusal rather than a label.
//
// A skip is `kind: 'skipped'`. It may not be called a review of the pillar, and its requirements may
// not be called answered. Confirm includes the exact attestation ids that still count at that moment
// (the server freezes them into the record); it may not say the live store still matches later, or
// that the pillar has been reviewed in any stronger sense than the field. Changed and event-triggered
// have no field, so they are not reasons this page can name.
//
// The words are the customer's: a confirm "includes" answers and "cannot be changed later", rather
// than freezing them or being written once. The meaning is the same and the tests hold it.
//
// An automated assessment never reads the word skip. Its pillars are recorded from automated evidence,
// and the server's `skipped` kind is how that is stored, not what the person did.
//
// The pattern is schedule-language.ts: the constraint sits beside the sentence, and a test holds it.

import type { AssessmentResult, AssessmentReview, PillarReview } from '../api/types';
import type { AttentionReason } from './review-summary';

export const KIND_LABEL: Readonly<Record<PillarReview['kind'], string>> = {
  confirmed: 'Confirmed',
  skipped: 'Skipped',
};

export const ATTENTION_LABEL: Readonly<Record<AttentionReason, string>> = {
  unanswered: 'Not yet answered',
  expired: 'Lapsed',
  inconclusive: 'Scan could not tell',
};

export function attentionCountPhrase(count: number): string {
  if (count === 0) return 'None need attention';
  if (count === 1) return '1 needs attention';
  return `${String(count)} need attention`;
}

/**
 * A pillar's line in the review's status list: its record, or what stands between it and a confirm.
 *
 * "Ready to confirm" is the attention pile being empty, which is the same test the server applies
 * before it accepts a confirm. It is not a claim that the pillar has been looked at.
 */
export function pillarCaption(recorded: PillarReview | undefined, attention: number): string {
  if (recorded != null) return KIND_LABEL[recorded.kind];
  if (attention === 0) return 'Ready to confirm';
  return `${String(attention)} ${attention === 1 ? 'question' : 'questions'} to answer`;
}

export function recordedPhrase(record: PillarReview): string {
  const when = onDate(record.at);
  if (record.kind === 'skipped') return `Skipped by ${record.by} on ${when}.`;
  const cited = record.attestationIds?.length ?? 0;
  if (cited === 0) return `Confirmed by ${record.by} on ${when}.`;
  return `Confirmed by ${record.by} on ${when}, including ${plural(cited, 'answer')}.`;
}

export function progressPhrase(recorded: number, total: number): string {
  if (total === 0) return 'This build has no pillars to decide.';
  if (recorded === total) return `All ${String(total)} pillars are decided.`;
  return `${String(recorded)} of ${String(total)} pillars decided.`;
}

export function waitingPhrase(reviews: readonly AssessmentReview[], pillarCount: number): string {
  if (reviews.length === 0) return 'No run is waiting to be reviewed.';
  if (reviews.length === 1) {
    const one = reviews[0];
    if (one == null) return 'No run is waiting to be reviewed.';
    return `A run is waiting: ${progressPhrase(one.pillars.length, reviewPillarCount(one, pillarCount))}`;
  }
  return `${String(reviews.length)} runs are waiting to be reviewed.`;
}

/** Exact selected scope when this review carries it; full catalogue only for a legacy review. */
export function reviewPillarCount(review: AssessmentReview, catalogueCount: number): number {
  return review.selectedPillars?.length ?? catalogueCount;
}

export function openedPhrase(review: AssessmentReview): string {
  return `Opened by ${review.openedBy} on ${onDate(review.openedAt)}.`;
}

export function finalisedPhrase(result: AssessmentResult): string {
  return `Every selected pillar has a record. Finalised by ${result.finalisedBy} on ${onDate(result.finalisedAt)}.`;
}

export function automaticPhrase(count: number): string {
  if (count === 0) return 'This run measured none of this pillar without asking a person.';
  return `This run measured ${plural(count, 'requirement')} without asking a person.`;
}

/**
 * How many answers to this pillar are current in the store as it stands now.
 *
 * Read from `/api/attestations` for the reviewed run. The word this sentence turns on is "now":
 * the answer is current at the decision boundary, not merely something the earlier scan carried.
 */
export function reusedPhrase(count: number): string {
  if (count === 0) return 'No answer in this pillar counts now.';
  return `${plural(count, 'answer')} in this pillar ${count === 1 ? 'counts' : 'count'} now.`;
}

/**
 * What a confirm of this pillar would freeze, counted from the accepted answers that still count:
 * current ones and those inside their renewal window.
 *
 * Zero is a real answer for a pillar whose reviewed run handed no requirement to a person.
 */
export function citedPhrase(count: number): string {
  if (count === 0) {
    return 'No answer in this pillar still counts, so confirming it includes none.';
  }
  return `Confirming includes exactly the ${count === 1 ? '1 answer that still counts' : `${String(count)} answers that still count`}, shown here.`;
}

/**
 * The confirm is written once. Naming the pillar is what tells a reader they had the wrong row.
 *
 * Says what the immutable record will contain. The server rechecks the same evidence at write time,
 * so a date boundary or concurrent change refuses the decision instead of accepting stale browser state.
 */
export function confirmNotice(pillarTitle: string, cited: number, dueBy?: string): string {
  return `Confirm ${pillarTitle}? ${citedPhrase(cited)}${dueNotice(dueBy)} ${CONFIRM_IS_FINAL}`;
}

/** Said with every confirm: the server writes a confirm once and refuses a second record for the pillar. */
const CONFIRM_IS_FINAL = 'A confirmed pillar cannot be changed later.';

/**
 * What a due answer in the confirm costs: the review has to finish before it lapses.
 *
 * The server refuses to publish a report that cites an answer that expired before the last selected
 * pillar was recorded, and a confirm already written cannot be reopened, so the only remedy then is a
 * new scan and review. Said before the confirm, where it can still change what somebody does.
 */
function dueNotice(dueBy: string | undefined): string {
  if (dueBy == null) return '';
  return (
    ' Some of these answers are due for renewal. Decide every pillar of this review ' +
    `before ${onDate(dueBy)}, when the earliest stops counting, or a new scan and review will be needed.`
  );
}

/**
 * A skip is a record, not an absence, and it is not a review of the pillar.
 *
 * "Cannot be confirmed afterwards" restates the duplicate refusal. "Not a review of it" is the
 * field: `kind` is `skipped`.
 */
export function skipNotice(pillarTitle: string, unresolved: number): string {
  const consequence =
    unresolved === 0
      ? 'Nothing in it needs a person.'
      : `Its ${unresolved === 1 ? '1 requirement that needs' : `${String(unresolved)} requirements that need`} a person will show as not answered in the report, even where an answer is on record.`;
  return `Skip ${pillarTitle}? ${consequence} A skipped pillar cannot be confirmed later, and skipping it is not a review of it.`;
}

/**
 * The review route's write contract: the seventh accepted pillar record creates the result in the
 * same transaction. This is about this application's own behaviour, not a prediction about a later
 * platform job, and is shown only when every other selected pillar already has a record.
 */
export function finalDecisionNotice(): string {
  return 'This is the last pillar to decide, so this decision also publishes the report.';
}

export const CONFIRM_ALL_READY = 'Confirm all ready pillars';

/**
 * What confirming every ready pillar does, said before any of it is written.
 *
 * Names the pillars, because a count cannot say which ones a reader is about to make final. Says it
 * publishes only when the ready pillars are every pillar still open: then the last confirm is the
 * last record, and the server publishes the report in that write.
 */
export function confirmAllNotice(titles: readonly string[], publishes: boolean, dueBy?: string): string {
  const which =
    titles.length === 1
      ? `Confirm the ready pillar, ${titles[0] ?? ''}? It includes the answers that still count in it.`
      : `Confirm ${String(titles.length)} ready pillars: ${andList(titles)}? Each includes the answers that still count in it.`;
  const last = publishes
    ? ` ${titles.length === 1 ? 'It is the last pillar' : 'They are the last pillars'} to decide, so this also publishes the report.`
    : '';
  return `${which}${dueNotice(dueBy)} ${CONFIRM_IS_FINAL}${last}`;
}

/** While a confirm pass is writing: which ready pillar of how many. */
export function confirmAllProgress(done: number, total: number): string {
  return `Confirming ${String(Math.min(done + 1, total))} of ${String(total)} ${total === 1 ? 'pillar' : 'pillars'}`;
}

/** After a refused confirm in the pass: what is decided, and what trying again does. */
export function confirmAllStopped(done: number, total: number): string {
  return `${String(done)} of ${String(total)} ready ${total === 1 ? 'pillar is' : 'pillars are'} decided. Trying again continues with the rest.`;
}

/** What an automated run measured, for the one panel an automated review shows. */
export function automatedMeasuredPhrase(assessed: number, applicable: number): string {
  return `This run evaluated ${assessed.toLocaleString()} of ${applicable.toLocaleString()} applicable requirements from automated evidence.`;
}

/**
 * How many requirements the automated report leaves without an answer, from the review's own
 * records where a pillar has one and from the questions this page read where it does not.
 */
export function automatedUnansweredPhrase(count: number): string {
  if (count === 0) return 'Nothing in this run needs a person.';
  return `${count.toLocaleString()} ${count === 1 ? 'requirement only a person can settle' : 'requirements only a person can settle'} will show as not answered and stay out of the score.`;
}

/** A pillar's line in the automated status list. Never the server's word for the record. */
export function automatedPillarCaption(
  recorded: PillarReview | undefined,
  evaluated: number,
  needPerson: number
): string {
  const facts = `${evaluated.toLocaleString()} evaluated · ${needPerson.toLocaleString()} ${needPerson === 1 ? 'needs' : 'need'} a person`;
  return `${recorded == null ? 'Not yet recorded' : 'Recorded'} · ${facts}`;
}

function onDate(value: string): string {
  const when = new Date(value);
  if (Number.isNaN(when.getTime())) return 'an unrecorded date';
  return when.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function plural(count: number, noun: string): string {
  return `${String(count)} ${noun}${count === 1 ? '' : 's'}`;
}

/** `a`, `a and b`, `a, b and c`. */
function andList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${String(items.at(-1))}`;
}
