import { describe, expect, it } from 'vitest';
import {
  ATTENTION_REASONS,
  attentionReason,
  automatedUnanswered,
  earliestDueBy,
  needsWork,
  pillarToWrite,
  readyPillars,
  recordedOf,
  resumePillar,
  skippedUnresolved,
  summarisePillars,
  undecidedPillars,
} from './review-summary';
import type { AssessmentReview, AttestableRequirement, Finding, PillarReview } from '../api/types';

const PILLARS = ['operational-excellence', 'security', 'reliability'] as const;

function requirement(
  over: Partial<AttestableRequirement> & Pick<AttestableRequirement, 'controlId' | 'pillarId'>
): AttestableRequirement {
  return {
    principleId: 'p',
    title: over.controlId,
    severity: 'high',
    askedBecause: 'no-telemetry',
    question: 'Is it so?',
    cadenceDays: 180,
    ...over,
  };
}

function answered(state: 'current' | 'due' | 'expired'): NonNullable<AttestableRequirement['attestation']> {
  return {
    id: 'a1',
    controlId: 'OE-01-01',
    answer: 'met',
    statement: 'Yes.',
    owner: 'platform@example.com',
    attestedBy: 'admin@example.com',
    attestedAt: '2026-01-01T00:00:00.000Z',
    reviewBy: '2026-07-01T00:00:00.000Z',
    state,
  };
}

function finding(over: Partial<Finding> & Pick<Finding, 'controlId' | 'pillarId'>): Finding {
  return {
    principleId: 'p',
    title: over.controlId,
    outcome: 'pass',
    severity: 'low',
    coverage: { mode: 'complete' },
    evidence: [],
    ...over,
  };
}

function review(pillars: readonly PillarReview[] = []): AssessmentReview {
  return {
    id: 'rev-1',
    runId: 'run-1',
    openedBy: 'admin@example.com',
    openedAt: '2026-08-01T00:00:00.000Z',
    pillars,
    answers: [],
    durable: true,
  };
}

function recorded(pillarId: string, kind: PillarReview['kind'] = 'confirmed'): PillarReview {
  return {
    id: `rec-${pillarId}`,
    reviewId: 'rev-1',
    runId: 'run-1',
    pillarId,
    kind,
    by: 'admin@example.com',
    at: '2026-08-02T00:00:00.000Z',
    ...(kind === 'confirmed' ? { attestationIds: ['a1'] } : {}),
  };
}

describe('why a requirement needs attention', () => {
  it('leaves a current answer off the list', () => {
    expect(
      attentionReason(
        requirement({ controlId: 'OE-01-01', pillarId: 'operational-excellence', attestation: answered('current') })
      )
    ).toBeNull();
  });

  it('asks an unanswered requirement', () => {
    expect(attentionReason(requirement({ controlId: 'OE-01-01', pillarId: 'operational-excellence' }))).toBe(
      'unanswered'
    );
  });

  it('asks a lapsed answer as expired, not as unanswered', () => {
    expect(
      attentionReason(
        requirement({ controlId: 'OE-01-01', pillarId: 'operational-excellence', attestation: answered('expired') })
      )
    ).toBe('expired');
  });

  it('leaves a due answer off the list, because it still counts until its review date', () => {
    expect(
      attentionReason(
        requirement({ controlId: 'OE-01-01', pillarId: 'operational-excellence', attestation: answered('due') })
      )
    ).toBeNull();
  });

  it('does not ask a capped requirement nobody has answered, because the measurement already stands', () => {
    const capped = requirement({ controlId: 'OE-01-06', pillarId: 'operational-excellence', askedBecause: 'capped' });
    expect(attentionReason(capped)).toBeNull();
  });

  it('does not ask a capped requirement whose answer has lapsed, because the cap simply stands again', () => {
    const capped = requirement({
      controlId: 'OE-01-06',
      pillarId: 'operational-excellence',
      askedBecause: 'capped',
      attestation: answered('expired'),
    });
    expect(attentionReason(capped)).toBeNull();
  });

  it('leaves a due capped answer off the list, because it still counts and is not a question this review asks', () => {
    const capped = requirement({
      controlId: 'OE-01-06',
      pillarId: 'operational-excellence',
      askedBecause: 'capped',
      attestation: answered('due'),
    });
    expect(attentionReason(capped)).toBeNull();
  });

  it('names inconclusive only when the scan handed over a question nobody has answered', () => {
    expect(
      attentionReason(
        requirement({
          controlId: 'SE-01-01',
          pillarId: 'security',
          askedBecause: 'inconclusive',
        })
      )
    ).toBe('inconclusive');
  });

  it('does not relabel a due inconclusive answer as inconclusive', () => {
    // The field that moved is the attestation state, and a due answer still counts, so it is not asked.
    expect(
      attentionReason(
        requirement({
          controlId: 'SE-01-01',
          pillarId: 'security',
          askedBecause: 'inconclusive',
          attestation: answered('due'),
        })
      )
    ).toBeNull();
  });

  it('has no changed or event-triggered reason, because no field carries either', () => {
    expect(ATTENTION_REASONS).toEqual(['expired', 'unanswered', 'inconclusive']);
    expect(ATTENTION_REASONS).not.toContain('changed');
    expect(ATTENTION_REASONS).not.toContain('event-triggered');
  });
});

describe('a pillar summary', () => {
  it('keeps a capped requirement nobody has answered with the findings the app measured, and cites nothing for it', () => {
    const [excellence] = summarisePillars(
      ['operational-excellence'],
      review(),
      [finding({ controlId: 'OE-01-06', pillarId: 'operational-excellence', outcome: 'partial' })],
      [
        requirement({ controlId: 'OE-01-06', pillarId: 'operational-excellence', askedBecause: 'capped' }),
        requirement({
          controlId: 'OE-03-01',
          pillarId: 'operational-excellence',
          askedBecause: 'capped',
          attestation: answered('current'),
        }),
      ]
    );

    expect(excellence?.automatic.map((one) => one.controlId)).toEqual(['OE-01-06']);
    expect(excellence?.reused.map((one) => one.controlId)).toEqual(['OE-03-01']);
    expect(excellence?.attention).toEqual([]);
    // What the server freezes: one counting answer, and nothing for the one nobody gave.
    expect(excellence?.cited).toBe(1);
  });

  it('splits automatic, reused and attention from the fields rather than from a second opinion', () => {
    const summaries = summarisePillars(
      PILLARS,
      review(),
      [
        finding({ controlId: 'OE-MEASURED', pillarId: 'operational-excellence' }),
        finding({ controlId: 'OE-01-01', pillarId: 'operational-excellence' }),
      ],
      [
        requirement({
          controlId: 'OE-01-01',
          pillarId: 'operational-excellence',
          title: 'Rehearse recovery',
          attestation: answered('current'),
        }),
        requirement({ controlId: 'OE-01-02', pillarId: 'operational-excellence', title: 'Name an owner' }),
        requirement({
          controlId: 'SE-01-01',
          pillarId: 'security',
          title: 'Review access',
          attestation: answered('expired'),
        }),
      ]
    );

    const excellence = summaries[0];
    expect(excellence?.automatic.map((one) => one.controlId)).toEqual(['OE-MEASURED']);
    expect(excellence?.reused.map((one) => one.controlId)).toEqual(['OE-01-01']);
    expect(excellence?.attention.map((one) => one.requirement.controlId)).toEqual(['OE-01-02']);

    const security = summaries[1];
    expect(security?.attention.map((one) => one.reason)).toEqual(['expired']);
    expect(security?.reused).toEqual([]);
  });

  it('counts the exact current answers a confirm freezes', () => {
    const [excellence] = summarisePillars(
      ['operational-excellence'],
      review(),
      [
        finding({
          controlId: 'OE-01-01',
          pillarId: 'operational-excellence',
          attested: {
            id: 'att-lapsed-since',
            bearing: 'outcome',
            by: 'admin@example.com',
            at: '2026-01-01T00:00:00.000Z',
            statement: 'Yes.',
            owner: 'platform@example.com',
            reviewBy: '2026-07-01T00:00:00.000Z',
          },
        }),
      ],
      [
        requirement({
          controlId: 'OE-01-01',
          pillarId: 'operational-excellence',
          attestation: answered('expired'),
        }),
        requirement({
          controlId: 'OE-01-02',
          pillarId: 'operational-excellence',
          attestation: answered('current'),
        }),
      ]
    );

    expect(excellence?.reused.map((one) => one.controlId)).toEqual(['OE-01-02']);
    expect(excellence?.cited).toBe(1);
  });

  it('accepts a current answer even when the earlier run finding predates attestation ids', () => {
    const [excellence] = summarisePillars(
      ['operational-excellence'],
      review(),
      [finding({ controlId: 'OE-01-01', pillarId: 'operational-excellence' })],
      [
        requirement({
          controlId: 'OE-01-01',
          pillarId: 'operational-excellence',
          attestation: answered('current'),
        }),
      ]
    );

    expect(excellence?.reused).toHaveLength(1);
    expect(excellence?.cited).toBe(1);
  });

  it('does not treat an attestable finding as automatic', () => {
    const [excellence] = summarisePillars(
      ['operational-excellence'],
      review(),
      [finding({ controlId: 'OE-01-01', pillarId: 'operational-excellence' })],
      [requirement({ controlId: 'OE-01-01', pillarId: 'operational-excellence' })]
    );
    expect(excellence?.automatic).toEqual([]);
    expect(excellence?.attention).toHaveLength(1);
  });

  it('carries the pillar record when one exists', () => {
    const skip = recorded('reliability', 'skipped');
    const [row] = summarisePillars(['reliability'], review([skip]), [], []);
    expect(row?.recorded).toEqual(skip);
  });

  it('puts due answers with the ones that count, mandatory or capped, and cites them', () => {
    const [row] = summarisePillars(
      ['operational-excellence'],
      review(),
      [],
      [
        requirement({
          controlId: 'OE-01-01',
          pillarId: 'operational-excellence',
          attestation: answered('due'),
        }),
        requirement({
          controlId: 'OE-01-06',
          pillarId: 'operational-excellence',
          askedBecause: 'capped',
          attestation: answered('due'),
        }),
        requirement({
          controlId: 'OE-01-07',
          pillarId: 'operational-excellence',
          askedBecause: 'capped',
          attestation: answered('expired'),
        }),
        requirement({ controlId: 'OE-01-08', pillarId: 'operational-excellence', askedBecause: 'capped' }),
      ]
    );
    expect(row?.reused.map((one) => one.controlId)).toEqual(['OE-01-01', 'OE-01-06']);
    expect(row?.attention).toEqual([]);
    expect(row?.cited).toBe(2);
  });

  it('keeps expired and unanswered mandatory requirements on the attention list', () => {
    const [row] = summarisePillars(
      ['operational-excellence'],
      review(),
      [],
      [
        requirement({ controlId: 'OE-01-01', pillarId: 'operational-excellence', attestation: answered('expired') }),
        requirement({ controlId: 'OE-01-02', pillarId: 'operational-excellence' }),
      ]
    );
    expect(row?.attention.map((one) => one.requirement.controlId)).toEqual(['OE-01-01', 'OE-01-02']);
    expect(row?.cited).toBe(0);
  });

  it('orders attention expired, then unanswered, then inconclusive', () => {
    const [row] = summarisePillars(
      ['operational-excellence'],
      review(),
      [],
      [
        requirement({
          controlId: 'OE-01-04',
          pillarId: 'operational-excellence',
          title: 'Handed over',
          askedBecause: 'inconclusive',
        }),
        requirement({ controlId: 'OE-01-03', pillarId: 'operational-excellence', title: 'Unanswered later' }),
        requirement({
          controlId: 'OE-01-02',
          pillarId: 'operational-excellence',
          title: 'Lapsed one',
          attestation: answered('expired'),
        }),
      ]
    );
    expect(row?.attention.map((one) => one.reason)).toEqual(['expired', 'unanswered', 'inconclusive']);
  });
});

describe('what calls for work beyond the review gate', () => {
  it('counts a due answer, which a review does not wait on but a reader should see coming', () => {
    const base = { controlId: 'OE-01-01', pillarId: 'operational-excellence' } as const;
    expect(needsWork(requirement({ ...base, attestation: answered('due') }))).toBe(true);
    expect(needsWork(requirement({ ...base, askedBecause: 'capped', attestation: answered('due') }))).toBe(true);
    expect(needsWork(requirement({ ...base, attestation: answered('current') }))).toBe(false);
    expect(needsWork(requirement({ ...base, askedBecause: 'capped' }))).toBe(false);
    expect(needsWork(requirement(base))).toBe(true);
  });
});

describe('the earliest date a due answer stops counting', () => {
  const base = { controlId: 'OE-01-01', pillarId: 'operational-excellence' } as const;
  const dueBy = (reviewBy: string) => ({ ...answered('due'), reviewBy });

  it('is the earliest review date among the due answers a confirm would cite', () => {
    const [row] = summarisePillars(
      ['operational-excellence'],
      review(),
      [],
      [
        requirement({ ...base, attestation: dueBy('2026-09-20T00:00:00.000Z') }),
        requirement({ ...base, controlId: 'OE-01-02', attestation: dueBy('2026-09-05T00:00:00.000Z') }),
        requirement({
          ...base,
          controlId: 'OE-01-03',
          attestation: { ...answered('current'), reviewBy: '2026-08-30T00:00:00.000Z' },
        }),
      ]
    );
    expect(row == null ? undefined : earliestDueBy(row)).toBe('2026-09-05T00:00:00.000Z');
  });

  it('reads every pillar of the review, not only the one on screen, and ignores a skipped pillar', () => {
    const pillars = ['operational-excellence', 'security-compliance-and-privacy', 'reliability'];
    const summaries = summarisePillars(
      pillars,
      review([recorded('reliability', 'skipped')]),
      [],
      [
        requirement({ ...base, attestation: dueBy('2026-09-20T00:00:00.000Z') }),
        requirement({
          controlId: 'SCP-01-01',
          pillarId: 'security-compliance-and-privacy',
          attestation: dueBy('2026-09-10T00:00:00.000Z'),
        }),
        requirement({
          controlId: 'REL-01-01',
          pillarId: 'reliability',
          attestation: dueBy('2026-09-01T00:00:00.000Z'),
        }),
      ]
    );

    // The pillar on screen alone would say 20 September.
    const onScreen = summaries[0];
    expect(onScreen == null ? 'missing' : earliestDueBy(onScreen)).toBe('2026-09-20T00:00:00.000Z');
    expect(earliestDueBy(summaries)).toBe('2026-09-10T00:00:00.000Z');
  });

  it('is absent when every cited answer is current', () => {
    const [row] = summarisePillars(
      ['operational-excellence'],
      review(),
      [],
      [requirement({ ...base, attestation: answered('current') })]
    );
    expect(row == null ? 'missing' : earliestDueBy(row)).toBeUndefined();
  });
});

describe('what a skip leaves behind', () => {
  it('counts mandatory answers and questions but not capped ones, whose measurement stands either way', () => {
    const [row] = summarisePillars(
      ['operational-excellence'],
      review(),
      [],
      [
        requirement({ controlId: 'OE-01-01', pillarId: 'operational-excellence', attestation: answered('due') }),
        requirement({ controlId: 'OE-01-02', pillarId: 'operational-excellence' }),
        requirement({
          controlId: 'OE-01-06',
          pillarId: 'operational-excellence',
          askedBecause: 'capped',
          attestation: answered('current'),
        }),
        requirement({
          controlId: 'OE-01-07',
          pillarId: 'operational-excellence',
          askedBecause: 'capped',
          attestation: answered('due'),
        }),
      ]
    );
    expect(row == null ? -1 : skippedUnresolved(row)).toBe(2);
  });
});

describe('resume', () => {
  it('keeps the pillar the URL named', () => {
    const summaries = summarisePillars(PILLARS, review([recorded('operational-excellence')]), [], []);
    expect(resumePillar(summaries, 'reliability')).toBe('reliability');
  });

  it('resumes at the first pillar with no record when the URL names none', () => {
    const summaries = summarisePillars(PILLARS, review([recorded('operational-excellence')]), [], []);
    expect(resumePillar(summaries, null)).toBe('security');
  });

  it('falls to the first pillar when every one has a record', () => {
    const summaries = summarisePillars(PILLARS, review(PILLARS.map((id) => recorded(id))), [], []);
    expect(resumePillar(summaries, null)).toBe('operational-excellence');
  });

  it('ignores a pillar the catalogue does not name', () => {
    const summaries = summarisePillars(PILLARS, review([recorded('operational-excellence')]), [], []);
    expect(resumePillar(summaries, 'not-a-pillar')).toBe('security');
  });

  it('rewrites the URL when the named pillar is not one it can show', () => {
    expect(pillarToWrite('not-a-pillar', 'security')).toBe('security');
    expect(pillarToWrite(null, 'security')).toBe('security');
    expect(pillarToWrite('security', 'security')).toBeNull();
    expect(pillarToWrite('security', undefined)).toBeNull();
  });
});

describe('recordedOf', () => {
  it('returns the record for that pillar and nothing else', () => {
    const skip = recorded('security', 'skipped');
    expect(recordedOf(review([recorded('operational-excellence'), skip]), 'security')).toEqual(skip);
    expect(recordedOf(review([skip]), 'reliability')).toBeUndefined();
  });
});

describe('which pillars a confirm pass takes', () => {
  const requirements = [
    requirement({ controlId: 'OE-01-01', pillarId: 'operational-excellence', attestation: answered('current') }),
    requirement({ controlId: 'SEC-01-01', pillarId: 'security' }),
  ];

  it('takes only unrecorded pillars with nothing left to answer', () => {
    const summaries = summarisePillars(PILLARS, review([]), [], requirements);

    expect(readyPillars(summaries).map((one) => one.pillarId)).toEqual(['operational-excellence', 'reliability']);
    expect(undecidedPillars(summaries).map((one) => one.pillarId)).toEqual([...PILLARS]);
  });

  it('leaves out a pillar that already has a record, whatever its piles say', () => {
    const summaries = summarisePillars(PILLARS, review([recorded('reliability', 'skipped')]), [], requirements);

    expect(readyPillars(summaries).map((one) => one.pillarId)).toEqual(['operational-excellence']);
    expect(undecidedPillars(summaries).map((one) => one.pillarId)).toEqual(['operational-excellence', 'security']);
  });
});

describe('what an automated report leaves without an answer', () => {
  it('counts open pillars from their piles and recorded ones from what the server froze', () => {
    const requirements = [
      requirement({ controlId: 'SEC-01-01', pillarId: 'security' }),
      requirement({ controlId: 'SEC-01-02', pillarId: 'security', askedBecause: 'capped' }),
      requirement({ controlId: 'REL-01-01', pillarId: 'reliability' }),
    ];
    const frozen = { ...recorded('operational-excellence', 'skipped'), unresolvedControlIds: ['OE-1', 'OE-2'] };
    const summaries = summarisePillars(PILLARS, review([frozen]), [], requirements);

    // Two frozen on the recorded pillar, one open in each of the others; the capped one stands measured.
    expect(automatedUnanswered(summaries)).toBe(4);
    expect(automatedUnanswered(summarisePillars(PILLARS, review([recorded('security')]), [], requirements))).toBe(1);
  });
});
