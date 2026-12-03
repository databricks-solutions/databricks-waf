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

  it('calls an evidence-only report automated when the assessment was or is automated', () => {
    expect(publishedJourneyOf({ journey: 'guided', automatedVersions: [1] }, evidenceOnly)).toBe('automated');
    expect(publishedJourneyOf({ journey: 'automated', automatedVersions: [2] }, evidenceOnly)).toBe('automated');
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
