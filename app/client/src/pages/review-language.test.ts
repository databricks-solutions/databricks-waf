import { describe, expect, it } from 'vitest';
import {
  ATTENTION_LABEL,
  KIND_LABEL,
  automaticPhrase,
  attentionCountPhrase,
  automatedMeasuredPhrase,
  automatedPillarCaption,
  automatedUnansweredPhrase,
  citedPhrase,
  confirmAllNotice,
  confirmAllProgress,
  confirmAllStopped,
  confirmNotice,
  finalisedPhrase,
  finalDecisionNotice,
  openedPhrase,
  pillarCaption,
  progressPhrase,
  recordedPhrase,
  reviewPillarCount,
  reusedPhrase,
  skipNotice,
  waitingPhrase,
} from './review-language';
import type { AssessmentResult, AssessmentReview, PillarReview } from '../api/types';

const CONFIRMED: PillarReview = {
  id: 'p1',
  reviewId: 'r1',
  runId: 'run-1',
  pillarId: 'reliability',
  kind: 'confirmed',
  attestationIds: ['a1', 'a2'],
  by: 'admin@example.com',
  at: '2026-08-02T00:00:00.000Z',
};

const SKIPPED: PillarReview = {
  id: 'p2',
  reviewId: 'r1',
  runId: 'run-1',
  pillarId: 'reliability',
  kind: 'skipped',
  by: 'admin@example.com',
  at: '2026-08-02T00:00:00.000Z',
};

const REVIEW: AssessmentReview = {
  id: 'r1',
  runId: 'run-1',
  openedBy: 'admin@example.com',
  openedAt: '2026-08-01T00:00:00.000Z',
  pillars: [CONFIRMED],
  answers: [],
  durable: true,
};

describe('kind labels', () => {
  it('calls a skip skipped, not reviewed', () => {
    expect(KIND_LABEL.skipped).toBe('Skipped');
    expect(KIND_LABEL.skipped.toLowerCase()).not.toContain('review');
    expect(KIND_LABEL.confirmed).toBe('Confirmed');
  });
});

describe('attention labels', () => {
  it('names the four reasons the fields support, and not changed or event-triggered', () => {
    expect(ATTENTION_LABEL.unanswered).toBe('Not yet answered');
    expect(ATTENTION_LABEL.expired).toBe('Lapsed');
    expect(ATTENTION_LABEL.inconclusive).toBe('Scan could not tell');
    expect(Object.keys(ATTENTION_LABEL)).not.toContain('changed');
    expect(Object.keys(ATTENTION_LABEL)).not.toContain('event-triggered');
  });
});

describe('captions', () => {
  it('shows the kind once a record exists, even when questions still need attention', () => {
    // Confirm-current does not answer the outstanding ones. The caption restates the record, not a
    // claim that the pillar is finished as a questionnaire.
    expect(pillarCaption(CONFIRMED, 4)).toBe('Confirmed');
    expect(pillarCaption(SKIPPED, 4)).toBe('Skipped');
  });

  it('says what stands between an unrecorded pillar and a confirm', () => {
    expect(pillarCaption(undefined, 0)).toBe('Ready to confirm');
    expect(pillarCaption(undefined, 1)).toBe('1 question to answer');
    expect(pillarCaption(undefined, 3)).toBe('3 questions to answer');
    expect(pillarCaption(undefined, 0).toLowerCase()).not.toContain('review');
  });
});

describe('a recorded pillar', () => {
  it('attributes a skip without calling it a review', () => {
    const sentence = recordedPhrase(SKIPPED);
    expect(sentence).toMatch(/^Skipped by admin@example.com on /);
    expect(sentence.toLowerCase()).not.toContain('review');
    expect(sentence.toLowerCase()).not.toContain('answered');
  });

  it('attributes a confirm and restates how many answers it included, in plain words', () => {
    expect(recordedPhrase(CONFIRMED)).toMatch(/^Confirmed by admin@example.com on /);
    expect(recordedPhrase(CONFIRMED)).toContain('including 2 answers');
    expect(recordedPhrase(CONFIRMED)).not.toContain('freez');
  });

  it('does not invent a count when the confirm cited none', () => {
    expect(recordedPhrase({ ...CONFIRMED, attestationIds: [] })).toMatch(/^Confirmed by admin@example.com on /);
    expect(recordedPhrase({ ...CONFIRMED, attestationIds: [] })).not.toContain('citing');
  });
});

describe('progress', () => {
  it('restates the recorded count against the catalogue count', () => {
    expect(progressPhrase(0, 7)).toBe('0 of 7 pillars decided.');
    expect(progressPhrase(7, 7)).toBe('All 7 pillars are decided.');
  });
});

describe('waiting', () => {
  it('does not pick a run when several are open', () => {
    const second: AssessmentReview = { ...REVIEW, id: 'r2', pillars: [] };
    expect(waitingPhrase([REVIEW, second], 7)).toBe('2 runs are waiting to be reviewed.');
  });

  it('restates how far the one open review has got', () => {
    expect(waitingPhrase([REVIEW], 7)).toBe('A run is waiting: 1 of 7 pillars decided.');
  });

  it('uses the review selected set for its denominator and the catalogue only for legacy reviews', () => {
    expect(reviewPillarCount({ ...REVIEW, selectedPillars: ['reliability'] }, 7)).toBe(1);
    expect(reviewPillarCount(REVIEW, 7)).toBe(7);
    expect(waitingPhrase([{ ...REVIEW, pillars: [], selectedPillars: ['reliability'] }], 7)).toContain('0 of 1');
  });
});

describe('notices', () => {
  it('names the pillar on confirm and counts the exact answers that still count it includes', () => {
    const sentence = confirmNotice('Reliability', 3);
    expect(sentence).toContain('Confirm Reliability?');
    expect(sentence).toContain('exactly the 3 answers that still count, shown here');
    expect(sentence).toContain('cannot be changed later');
    expect(sentence).not.toContain('freez');
    expect(sentence).not.toContain('renewal');
    expect(sentence.toLowerCase()).not.toContain('still current in the live');
    expect(sentence.toLowerCase()).not.toContain('reviewed');
  });

  it('warns with the earliest renewal date when the confirm cites a due answer', () => {
    const sentence = confirmNotice('Reliability', 3, '2026-09-01T00:00:00.000Z');
    expect(sentence).toContain('due for renewal');
    expect(sentence).toMatch(/Decide every pillar of this review before .*2026/);
    expect(sentence).toContain('new scan and review');
    expect(sentence).toContain('A confirmed pillar cannot be changed later.');
  });

  it('says a confirm records nothing when the run named no answer, rather than omitting the count', () => {
    // The reachable case this was wrong about: findings recorded before `attested.id` existed cite
    // nothing, and a notice that says only "this is written once" lets somebody write an empty record
    // believing it carried the answers listed above it.
    const sentence = confirmNotice('Reliability', 0);
    expect(sentence).toContain('includes none');
    expect(sentence).not.toMatch(/\b0 answers\b/);
  });

  it('names the pillar, unresolved count and consequence on skip without calling it a review', () => {
    const sentence = skipNotice('Reliability', 4);
    expect(sentence).toContain('Skip Reliability?');
    expect(sentence).toContain('4 requirements that need a person');
    expect(sentence).toContain('will show as not answered in the report');
    expect(sentence).toContain('cannot be confirmed later');
    expect(sentence).toContain('skipping it is not a review of it');
    expect(sentence).not.toMatch(/this pillar (was|has been|is) reviewed/i);
    expect(skipNotice('Reliability', 1)).toContain('1 requirement that needs a person');
    expect(skipNotice('Reliability', 0)).not.toMatch(/\b0\b/);
  });

  it('states the application result boundary only for the final decision surface to opt into', () => {
    expect(finalDecisionNotice()).toContain('last pillar to decide');
    expect(finalDecisionNotice()).toContain('publishes the report');
    expect(finalDecisionNotice()).not.toContain('platform');
  });

  it('names every ready pillar before confirming them, and says plainly when that publishes', () => {
    const some = confirmAllNotice(['Cost optimization', 'Reliability', 'Security'], false);
    expect(some).toContain('Confirm 3 ready pillars: Cost optimization, Reliability and Security?');
    expect(some).toContain('cannot be changed later');
    expect(some).not.toContain('publishes');

    const last = confirmAllNotice(['Reliability'], true, '2026-09-01T00:00:00.000Z');
    expect(last).toContain('Confirm the ready pillar, Reliability?');
    expect(last).toContain('It is the last pillar to decide, so this also publishes the report.');
    expect(last).toContain('due for renewal');
    expect(confirmAllNotice(['A', 'B'], true)).toContain('They are the last pillars to decide');
  });

  it('reports a confirm pass by pillar and what a retry does', () => {
    expect(confirmAllProgress(1, 3)).toBe('Confirming 2 of 3 pillars');
    expect(confirmAllProgress(0, 1)).toBe('Confirming 1 of 1 pillar');
    expect(confirmAllStopped(1, 3)).toBe('1 of 3 ready pillars are decided. Trying again continues with the rest.');
  });
});

describe('attribution', () => {
  it('restates who opened the review', () => {
    expect(openedPhrase(REVIEW)).toMatch(/^Opened by admin@example.com on /);
  });

  it('restates who finalised, without saying the score is published', () => {
    const result: AssessmentResult = {
      id: 'res-1',
      reviewId: 'r1',
      runId: 'run-1',
      finalisedBy: 'admin@example.com',
      finalisedAt: '2026-08-03T00:00:00.000Z',
      pillars: [CONFIRMED],
      attestationIds: ['a1'],
    };
    const sentence = finalisedPhrase(result);
    expect(sentence).toMatch(/^Every selected pillar has a record\. Finalised by admin@example.com on /);
    expect(sentence.toLowerCase()).not.toContain('publish');
    expect(sentence.toLowerCase()).not.toContain('score');
  });
});

describe('counts', () => {
  it('does not call measured findings answered', () => {
    expect(automaticPhrase(2)).toBe('This run measured 2 requirements without asking a person.');
    expect(automaticPhrase(0).toLowerCase()).not.toContain('answered');
  });

  it('says when an answer is current without claiming a confirm reuses it', () => {
    // "Reused" would overstate the live store before the reviewer has made the decision.
    expect(reusedPhrase(1)).toBe('1 answer in this pillar counts now.');
    expect(reusedPhrase(2)).toBe('2 answers in this pillar count now.');
    expect(reusedPhrase(1).toLowerCase()).not.toContain('reus');
    expect(reusedPhrase(0).toLowerCase()).not.toContain('reus');
    expect(attentionCountPhrase(0)).toBe('None need attention');
  });

  it('says the confirm includes exactly the evidence that still counts', () => {
    expect(citedPhrase(2)).toContain('exactly the 2 answers that still count');
    expect(citedPhrase(1)).toContain('exactly the 1 answer that still counts');
    expect(citedPhrase(0)).toContain('No answer in this pillar still counts');
  });
});

describe('an automated review', () => {
  it('says what the run measured and what it leaves without an answer, never that it skips', () => {
    const sentences = [
      automatedMeasuredPhrase(161, 169),
      automatedUnansweredPhrase(63),
      automatedUnansweredPhrase(1),
      automatedUnansweredPhrase(0),
      automatedPillarCaption(undefined, 18, 9),
      automatedPillarCaption(SKIPPED, 18, 1),
    ];

    expect(sentences[0]).toBe('This run evaluated 161 of 169 applicable requirements from automated evidence.');
    expect(sentences[1]).toBe(
      '63 requirements only a person can settle will show as not answered and stay out of the score.'
    );
    expect(sentences[2]).toContain('1 requirement only a person can settle will');
    expect(sentences[3]).toBe('Nothing in this run needs a person.');
    expect(sentences[4]).toBe('Not yet recorded · 18 evaluated · 9 need a person');
    expect(sentences[5]).toBe('Recorded · 18 evaluated · 1 needs a person');
    for (const sentence of sentences) expect(sentence.toLowerCase()).not.toContain('skip');
  });
});
