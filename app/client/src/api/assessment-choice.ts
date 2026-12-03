// Which assessment a run answers to, and which one the rest of the product is reading.
//
// Shared by the run control and the provider so the button and every list agree. Recency is the
// default among several, for the reason the control gives: an unstamped default on an install that
// has defined three assessments is the defect the control exists to close.

import { describeScope } from '../pages/definitions-language';
import type { AssessmentDefinition, AssessmentJourney, DefinitionMeasurement, DefinitionVersion } from './types';

export interface AssessmentChoice {
  readonly id: string;
  readonly name: string;
  readonly scope: string;
  /** The exact current question, for a run confirmation that must not infer it from the sentence. */
  readonly measurement: DefinitionMeasurement;
  /** When its current version was written, which is what orders the list and picks the default. */
  readonly definedAt: string;
  /**
   * How the current version gathers the evidence only a person can give.
   *
   * Absent on every version written before journeys existed, and on a version that says nothing,
   * which is read as guided: see `journeyOf`. Carried as the field rather than resolved here so a
   * caller can tell "this version chose guided" from "this version predates the choice" if it ever
   * needs to, and so the absent case keeps meaning what the contract says it means.
   */
  readonly journey?: AssessmentJourney;
  /**
   * The version numbers that were automated, when any was.
   *
   * A report answers to the version it was published under, not to the current one. An assessment
   * published from automated evidence and later switched to guided still owns a report nobody
   * answered a question for, and that report must go on saying so after the switch.
   */
  readonly automatedVersions?: readonly number[];
}

/** The journey a choice runs, with absence read as guided, as the contract defines it. */
export function journeyOf(choice: Pick<AssessmentChoice, 'journey'> | undefined): AssessmentJourney {
  return choice?.journey ?? 'guided';
}

/** As much of a published record as says whether a person's evidence is in it. */
export interface PublishedRecord {
  readonly pillars: readonly { readonly kind: 'confirmed' | 'skipped' }[];
  readonly attestationIds: readonly string[];
  readonly finalAssessment?: { readonly definition: { readonly version: number } };
}

/**
 * The journey a published report is presented under.
 *
 * The record decides first: a report is evidence only when no pillar was confirmed and no answer was
 * cited, and only such a report may be called automated. Then the assessment decides whether it is
 * presented as one: the version it was published under was automated, or the assessment is automated
 * now (a run collected under a guided version and published from automated evidence after a switch is
 * still a report nobody answered for, and must not be said in the guided words about skipped pillars).
 * A report with a person's evidence in it is a guided report, whatever the assessment became later.
 */
export function publishedJourneyOf(
  choice: Pick<AssessmentChoice, 'journey' | 'automatedVersions'> | undefined,
  record: PublishedRecord | undefined
): AssessmentJourney {
  if (record == null) return journeyOf(choice);
  const evidenceOnly = record.attestationIds.length === 0 && record.pillars.every((one) => one.kind === 'skipped');
  if (!evidenceOnly) return 'guided';
  const version = record.finalAssessment?.definition.version;
  return journeyOf(choice) === 'automated' || versionJourneyOf(choice, version) === 'automated'
    ? 'automated'
    : 'guided';
}

/**
 * The journey of one version of a choice, for a record published under that version.
 *
 * Falls back to the current journey when the record names no version, which is every record that
 * is not a published report.
 */
export function versionJourneyOf(
  choice: Pick<AssessmentChoice, 'journey' | 'automatedVersions'> | undefined,
  version: number | undefined
): AssessmentJourney {
  if (version == null) return journeyOf(choice);
  return choice?.automatedVersions?.includes(version) === true ? 'automated' : 'guided';
}

/** Chosen nothing yet, chosen an assessment, or chosen to read without one. */
export type Chosen =
  { readonly kind: 'unset' } | { readonly kind: 'none' } | { readonly kind: 'one'; readonly id: string };

export function choicesFrom(definitions: readonly AssessmentDefinition[]): readonly AssessmentChoice[] {
  const named: AssessmentChoice[] = [];
  for (const definition of definitions) {
    if (definition.archivedAt != null) continue;
    const current: DefinitionVersion | undefined = definition.versions.at(-1);
    if (current == null) continue;
    const automatedVersions = definition.versions
      .filter((version) => version.journey === 'automated')
      .map((version) => version.version);
    named.push({
      id: definition.id,
      name: current.attribution.name,
      scope: describeScope(current),
      measurement: current.measurement,
      definedAt: current.createdAt,
      ...(current.journey != null ? { journey: current.journey } : {}),
      ...(automatedVersions.length > 0 ? { automatedVersions } : {}),
    });
  }
  return named.sort((a, b) => b.definedAt.localeCompare(a.definedAt) || a.name.localeCompare(b.name));
}

export function selectedChoice(chosen: Chosen, choices: readonly AssessmentChoice[]): AssessmentChoice | undefined {
  if (chosen.kind === 'none') return undefined;
  if (chosen.kind === 'one') return choices.find((choice) => choice.id === chosen.id);
  return choices[0];
}

/**
 * The query value every product read should send.
 *
 * `undefined` while definitions are still loading, so lists do not fetch the unscoped view for a
 * frame and then replace it. `null` when the reader chose to work without an assessment, or when
 * none exist. A string is the selected definition.
 */
export function definitionIdOf(
  loading: boolean,
  loaded: boolean,
  chosen: Chosen,
  selected: AssessmentChoice | undefined
): string | null | undefined {
  if (loading && !loaded) return undefined;
  if (chosen.kind === 'none' || selected == null) return null;
  return selected.id;
}
