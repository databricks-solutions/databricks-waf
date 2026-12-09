import { describe, expect, it } from 'vitest';
import { estateCoverage } from '../components/coverage';
import type { Gap } from '../components/evidence-gaps';
import {
  ADD_ANSWERS_INSTEAD,
  INDICATIVE_LABEL,
  PUBLISH_AUTOMATED,
  automatedReadyLead,
  automatedReadyTitle,
  collectingFacts,
  compositionParts,
  confidenceSignal,
  coverageSignal,
  estatePosture,
  gapActionTitle,
  guidedReadyLead,
  heroContext,
  journeyGaps,
  needsPersonCount,
  notYetRunSupport,
  postureSignal,
  postureStatement,
  postureWords,
  publishConsequence,
  publishProgress,
  publishStopped,
  questionnairePath,
  remainingQuestions,
} from './dashboard-language';
import type { AttestableRequirement, AssessmentReview, Score } from '../api/types';

const SETTLED: Score = {
  overall: 82,
  range: { low: 78, high: 86 },
  totalControls: 184,
  scoredControls: 158,
  counts: { pass: 143, fail: 12, partial: 6, unmeasurable: 8, 'not-applicable': 15, 'satisfied-by-architecture': 0 },
  composition: { observed: 147, attested: 11, 'admin-collected': 0 },
  pillars: [],
};

const DIRECTIONAL: Score = {
  ...SETTLED,
  overall: 79,
  range: { low: 24, high: 98 },
  scoredControls: 43,
  counts: { pass: 34, fail: 5, partial: 4, unmeasurable: 111, 'not-applicable': 30, 'satisfied-by-architecture': 0 },
  composition: { observed: 43, attested: 0, 'admin-collected': 0 },
};

const THIN: Score = {
  ...SETTLED,
  overall: 0,
  range: { low: 0, high: 100 },
  scoredControls: 1,
  counts: { pass: 0, fail: 1, partial: 0, unmeasurable: 168, 'not-applicable': 15, 'satisfied-by-architecture': 0 },
  composition: { observed: 1, attested: 0, 'admin-collected': 0 },
};

function requirement(pillarId: string, askedBecause: AttestableRequirement['askedBecause']): AttestableRequirement {
  return {
    controlId: `${pillarId}-${askedBecause}`,
    pillarId,
    principleId: 'p',
    title: 'Question',
    severity: 'medium',
    askedBecause,
    question: 'Is it so?',
    cadenceDays: 90,
  };
}

describe('the hero statement leads with whatever limits trust', () => {
  it('says a settled score first, then what it covers', () => {
    const coverage = estateCoverage(SETTLED);
    const posture = estatePosture(SETTLED);

    expect(posture.kind).toBe('scored');
    expect(postureStatement(posture, coverage)).toEqual({
      lead: 'Posture is 82 out of 100.',
      support: '161 of 169 requirements are assessed.',
    });
  });

  it('says coverage first for a directional score, and the range as the range', () => {
    const posture = estatePosture(DIRECTIONAL);

    expect(posture.kind).toBe('directional');
    expect(postureStatement(posture, estateCoverage(DIRECTIONAL))).toEqual({
      lead: '43 of 154 requirements are assessed.',
      support: 'Posture so far is 24 to 98 and can still move.',
    });
  });

  it('never prints a number for a score too thin to read', () => {
    const posture = estatePosture(THIN);
    const statement = postureStatement(posture, estateCoverage(THIN));

    expect(posture.kind).toBe('insufficient');
    expect(statement.lead).toBe('Too little is measured to score this estate.');
    expect(statement.support).toBe('168 evidence gaps are open.');
    expect(`${statement.lead} ${statement.support}`).not.toMatch(/\b0(\.0)?\b/);
    expect(postureSignal(posture).value).toBe('—');
  });

  it('calls a run with no overall score insufficient rather than unassessed', () => {
    expect(estatePosture({ ...SETTLED, overall: undefined }).kind).toBe('insufficient');
  });

  it('invites a choice of mode before anything has run', () => {
    expect(postureStatement({ kind: 'unassessed' }, estateCoverage(SETTLED))).toEqual({
      lead: 'This estate has not been assessed yet.',
      support: 'Choose how to assess it.',
    });
  });
});

describe('the hero context line', () => {
  it('says the reading is indicative until a report is published', () => {
    const line = heroContext({
      name: 'Production review',
      measuredAt: '2026-12-02T09:12:00.000Z',
      publication: { kind: 'indicative' },
    });

    expect(line[0]).toBe('Production review');
    expect(line[1]).toMatch(/^Measured Dec 2, 2026/);
    expect(line[2]).toBe(INDICATIVE_LABEL);
  });

  it('names a report published from automated evidence in the customer words', () => {
    const line = heroContext({
      measuredAt: '2026-12-02T09:12:00.000Z',
      publication: { kind: 'published', at: '2026-12-02T10:00:00.000Z', automated: true },
    });

    expect(line).toHaveLength(2);
    expect(line[1]).toMatch(/^Published from automated evidence Dec 2, 2026/);
    expect(line.join(' ').toLowerCase()).not.toContain('skip');
  });
});

describe('the supporting signals', () => {
  it('states coverage, posture and confidence separately', () => {
    const coverage = estateCoverage(SETTLED);

    expect(coverageSignal(coverage)).toEqual({
      label: 'Coverage',
      value: '95',
      unit: '%',
      detail: '161 of 169 assessed',
    });
    expect(postureSignal(estatePosture(SETTLED))).toEqual({
      label: 'Posture',
      value: '82',
      unit: '/100',
      detail: 'Of what was evaluated',
    });
    expect(confidenceSignal(coverage)).toEqual({ label: 'Confidence', value: 'High', detail: 'Coverage is high' });
    expect(postureSignal(estatePosture(DIRECTIONAL)).value).toBe('24 to 98');
    expect(confidenceSignal(estateCoverage(DIRECTIONAL)).value).toBe('Low');
  });

  it('splits the applicable requirements into parts that add up', () => {
    const coverage = estateCoverage(SETTLED);
    const parts = compositionParts(coverage);

    expect(parts.map((one) => [one.label, one.count])).toEqual([
      ['Measured', 150],
      ['Answered', 11],
      ['Unmeasured', 8],
    ]);
    expect(parts.reduce((sum, one) => sum + one.count, 0)).toBe(coverage.applicable);
    expect(Math.round(parts.reduce((sum, one) => sum + one.percent, 0))).toBe(100);
  });
});

describe('measurement gaps by journey', () => {
  const answer: Gap = {
    id: 'blocked-scope',
    title: 'Access no install of this app can hold',
    blocked: 6,
    pillars: ['Security'],
    resolve: 'Answer them yourself instead.',
    counted: true,
    action: { label: 'Answer these', to: '/answers' },
  };
  const view: Gap = {
    ...answer,
    id: 'attestation',
    action: { label: 'View requirements', to: '/investigate?outcome=unmeasurable' },
  };

  it('offers the switch to answers where an automated assessment cannot answer', () => {
    // Both kinds only an answer closes offer the switch, whatever their guided link was.
    expect(journeyGaps([answer, view], 'automated').map((one) => one.action)).toEqual([
      { label: 'Add answers', to: '/definitions' },
      { label: 'Add answers', to: '/definitions' },
    ]);
    const unreadable: Gap = { ...view, id: 'unreadable', action: { label: 'Review access', to: '/checks' } };
    expect(journeyGaps([unreadable], 'automated')).toEqual([unreadable]);
    expect(journeyGaps([answer], 'guided')).toEqual([answer]);
    expect(gapActionTitle(answer, 'automated')).toBe('Add answers for 6 requirements this app cannot read');
    expect(gapActionTitle(view, 'automated')).toBe('Add answers for 6 practice requirements');
    expect(gapActionTitle(view)).toBe('Answer 6 practice requirements');
  });
});

describe('publishing from automated evidence', () => {
  const pillars = ['cost-optimization', 'reliability'];
  const requirements = [
    requirement('cost-optimization', 'no-telemetry'),
    requirement('cost-optimization', 'capped'),
    requirement('reliability', 'inconclusive'),
    requirement('security', 'no-telemetry'),
  ];

  it('counts the requirements a publication leaves unanswered from the question set it read', () => {
    expect(needsPersonCount(requirements, pillars, undefined)).toBe(2);
    expect(needsPersonCount(undefined, pillars, undefined)).toBeUndefined();
    const confirmed = {
      pillars: [
        {
          id: 'p',
          reviewId: 'r',
          runId: 'run',
          pillarId: 'reliability',
          kind: 'confirmed' as const,
          attestationIds: [],
          by: 'a',
          at: '2026-12-03T00:00:00.000Z',
        },
      ],
    } satisfies Pick<AssessmentReview, 'pillars'>;
    expect(needsPersonCount(requirements, pillars, confirmed)).toBe(1);
  });

  it('says the one consequence with the count it read, and without one when it read none', () => {
    expect(publishConsequence(63)).toBe(
      '63 requirements that need a person will show as not answered and stay out of the score.'
    );
    expect(publishConsequence(1)).toBe(
      '1 requirement that needs a person will show as not answered and stay out of the score.'
    );
    expect(publishConsequence(undefined)).toBe(
      'Requirements that need a person will show as not answered and stay out of the score.'
    );
    expect(publishConsequence(0)).not.toMatch(/\b0\b/);
  });

  it('reports progress by pillar and what a retry does, never calling it skipping', () => {
    expect(publishProgress(2, 7)).toBe('Publishing 3 of 7 pillars');
    expect(publishProgress(7, 7)).toBe('Publishing 7 of 7 pillars');
    expect(publishProgress(0, 1)).toBe('Publishing 1 of 1 pillar');
    expect(publishStopped(2, 7)).toBe('2 of 7 pillars are recorded. Trying again continues with the rest.');
    const words = [
      PUBLISH_AUTOMATED,
      ADD_ANSWERS_INSTEAD,
      automatedReadyTitle(true),
      automatedReadyTitle(false),
      automatedReadyLead(5),
      automatedReadyLead(undefined),
      publishConsequence(5),
      publishProgress(1, 7),
      publishStopped(1, 7),
    ];
    for (const sentence of words) expect(sentence.toLowerCase()).not.toContain('skip');
  });
});

describe('the guided journey before publication', () => {
  it('counts only the questions that hold up the review, among the pillars the run covers', () => {
    const requirements = [requirement('reliability', 'no-telemetry'), requirement('security', 'no-telemetry')];
    expect(remainingQuestions(requirements, ['reliability'], () => true)).toBe(1);
    expect(remainingQuestions(requirements, ['reliability'], () => false)).toBe(0);
    expect(remainingQuestions(undefined, ['reliability'], () => true)).toBeUndefined();
    expect(guidedReadyLead(3)).toBe('3 questions need an answer before the review can confirm every pillar.');
    expect(guidedReadyLead(0)).toContain('Review and publish the report.');
    expect(questionnairePath('assessment 1')).toBe('/answers/walk?definitionId=assessment+1');
  });

  it('says what running does for each journey without promising a duration', () => {
    expect(notYetRunSupport('automated')).toBe('Run it to collect evidence, then publish the automated report.');
    expect(notYetRunSupport('guided')).toContain('before, during or after the run');
    expect(notYetRunSupport('automated').toLowerCase()).not.toContain('question');
  });
});

describe('a run that is collecting', () => {
  it('restates who started it, how long it has run and what it has done, with no estimate', () => {
    const facts = collectingFacts(
      { running: true, startedAt: '2026-12-03T00:00:00.000Z', actor: 'owner@example.com', callsMade: 1204 },
      Date.parse('2026-12-03T00:02:14.000Z')
    );

    expect(facts).toEqual([
      { label: 'Started by', value: 'owner@example.com' },
      { label: 'Running for', value: '2m 14s' },
      { label: 'So far', value: '1,204 queries and API calls' },
    ]);
    expect(JSON.stringify(facts)).not.toMatch(/%|remaining|left|about/i);
  });

  it('names the schedule and the moment before the first report', () => {
    expect(collectingFacts(undefined, 0)).toEqual([{ label: 'Status', value: 'Starting a run' }]);
    expect(collectingFacts({ running: true, trigger: 'scheduled', callsMade: 0 }, 0)).toEqual([
      { label: 'Started by', value: 'The schedule' },
      { label: 'So far', value: 'Planning the queries it will run' },
    ]);
  });
});

describe('a pillar row in the comparable list', () => {
  it('prints a settled score, a range for a directional one, and no number for a thin one', () => {
    expect(postureWords({ kind: 'scored', score: 72.4 })).toBe('72/100');
    expect(postureWords({ kind: 'directional', score: 41, range: { low: 23, high: 93 } })).toBe('23 to 93');
    expect(postureWords({ kind: 'insufficient' })).toBe('Too little measured');
    expect(postureWords({ kind: 'unassessed' })).toBe('Not assessed');
    expect(postureWords(undefined)).toBe('Not assessed');
  });
});

describe('confidence when nothing is in the score', () => {
  it('does not say nothing was evaluated when decisions took the requirements out', () => {
    const none = { ...estateCoverage(THIN), scored: 0 };

    expect(confidenceSignal(none).detail).toBe('Nothing is evaluated yet');
    expect(confidenceSignal({ ...none, excludedByDecision: 3 }).detail).toBe('Nothing is in the score');
  });
});
