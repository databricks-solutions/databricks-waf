import { describe, expect, it } from 'vitest';
import { choicesFrom, journeyOf, publishedJourneyOf, versionJourneyOf } from './assessment-choice';
import type { AssessmentDefinition, DefinitionVersion } from './types';

function version(number: number, over: Partial<DefinitionVersion> = {}): DefinitionVersion {
  return {
    version: number,
    fingerprint: `fingerprint-${String(number)}`,
    createdAt: `2026-12-0${String(number)}T00:00:00.000Z`,
    createdBy: 'owner@example.com',
    measurement: { scope: { kind: 'account' }, lookbackDays: 30 },
    attribution: { name: 'Production review', owners: [] },
    ...over,
  };
}

function definition(versions: readonly DefinitionVersion[]): AssessmentDefinition {
  return { id: 'assessment-1', versions };
}

describe('the journey an assessment runs', () => {
  it('reads an absent journey as guided, as the contract defines it', () => {
    expect(journeyOf(undefined)).toBe('guided');
    expect(journeyOf({})).toBe('guided');
    expect(journeyOf({ journey: 'automated' })).toBe('automated');
  });

  it('carries the current version journey and every automated version onto the choice', () => {
    const [choice] = choicesFrom([
      definition([version(1, { journey: 'automated' }), version(2, { journey: 'guided' })]),
    ]);

    expect(choice?.journey).toBe('guided');
    expect(choice?.automatedVersions).toEqual([1]);
  });

  it('leaves both fields off a definition written before journeys existed', () => {
    const [choice] = choicesFrom([definition([version(1)])]);

    expect(choice).not.toHaveProperty('journey');
    expect(choice).not.toHaveProperty('automatedVersions');
    expect(journeyOf(choice)).toBe('guided');
  });

  it('keeps a report published under an automated version automated after a switch to guided', () => {
    const choice = { journey: 'guided' as const, automatedVersions: [1] };

    expect(versionJourneyOf(choice, 1)).toBe('automated');
    expect(versionJourneyOf(choice, 2)).toBe('guided');
    expect(versionJourneyOf(choice, undefined)).toBe('guided');
    expect(versionJourneyOf({ journey: 'automated' }, undefined)).toBe('automated');
  });
});

describe('the journey a published report is presented under', () => {
  const skipped = { kind: 'skipped' as const };
  const confirmed = { kind: 'confirmed' as const };
  const evidenceOnly = {
    pillars: [skipped, skipped],
    attestationIds: [],
    finalAssessment: { definition: { version: 1 } },
  };

  it('uses the published version after switches in either direction', () => {
    expect(publishedJourneyOf({ journey: 'guided', automatedVersions: [1] }, evidenceOnly)).toBe('automated');
    expect(publishedJourneyOf({ journey: 'automated', automatedVersions: [2] }, evidenceOnly)).toBe('guided');
  });

  it('keeps archived version history available without offering it for new runs', () => {
    const archived = { ...definition([version(1, { journey: 'automated' })]), archivedAt: '2026-12-03T00:00:00Z' };
    expect(choicesFrom([archived])).toEqual([]);
    const [historical] = choicesFrom([archived], true);
    expect(publishedJourneyOf(historical, evidenceOnly)).toBe('automated');
  });

  it('uses the immutable run version for legacy reports and never infers their mode from today', () => {
    const legacy = { pillars: [skipped], attestationIds: [] };
    const choice = { journey: 'automated' as const, automatedVersions: [2] };
    expect(publishedJourneyOf(choice, legacy)).toBe('guided');
    expect(publishedJourneyOf(choice, legacy, 1)).toBe('guided');
    expect(publishedJourneyOf(choice, legacy, 2)).toBe('automated');
  });

  it('never calls a report with a confirmed pillar or a cited answer evidence only', () => {
    expect(
      publishedJourneyOf(
        { journey: 'automated', automatedVersions: [1] },
        { ...evidenceOnly, pillars: [confirmed, skipped] }
      )
    ).toBe('guided');
    expect(
      publishedJourneyOf({ journey: 'automated', automatedVersions: [1] }, { ...evidenceOnly, attestationIds: ['a-1'] })
    ).toBe('guided');
  });

  it('keeps a guided assessment whose reviewer skipped every pillar in the guided words', () => {
    expect(publishedJourneyOf({ journey: 'guided' }, evidenceOnly)).toBe('guided');
    expect(publishedJourneyOf(undefined, evidenceOnly)).toBe('guided');
  });

  it('falls back to the assessment journey when there is no report', () => {
    expect(publishedJourneyOf({ journey: 'automated' }, undefined)).toBe('automated');
  });
});
