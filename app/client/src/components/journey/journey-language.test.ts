// The journeys' words, held to the rules that make them honest.
//
// The chooser is the first place a reader tests the app's claims, so the rules here are the content
// rules the rest of the product is held to, applied to two cards: no number the payload does not
// carry, no time estimate (nothing the app holds says how long either journey takes), and one name per
// journey wherever it appears. The wording is checked where wording carries a rule, and left alone
// where it does not.

import { describe, expect, it } from 'vitest';
import {
  CHOOSER,
  JOURNEY_COPY,
  JOURNEY_ORDER,
  SUGGESTED_JOURNEY,
  comparisonRows,
  describeDate,
  describeFailure,
  describePermission,
  describePhase,
  describeStanding,
  existingAction,
  guidedQuestionsLine,
  journeyGets,
  newScopeLine,
  nextStep,
  offersRunAgain,
} from './journey-language';

/** Every sentence this module can put on a screen, for the rules that apply to all of them. */
function everything(): readonly string[] {
  const cards = JOURNEY_ORDER.flatMap((journey) => {
    const copy = JOURNEY_COPY[journey];
    return [copy.name, copy.tagline, ...copy.gets, copy.needs, copy.bestFor, copy.start, copy.consequence];
  });
  const rows = comparisonRows(99).flatMap((row) => [row.aspect, row.automated, row.guided]);
  const failures = [
    describeFailure({ kind: 'not-allowed', group: 'admins', detail: 'x' }),
    describeFailure({ kind: 'not-allowed', detail: 'x' }),
    describeFailure({ kind: 'busy' }),
    describeFailure({ kind: 'refused', detail: 'x', definitionId: 'd1' }),
    describeFailure({ kind: 'unlisted', definitionId: 'd1' }),
    describeFailure({ kind: 'failed', detail: 'x' }),
  ].flatMap((one) => [one.title, ...(one.detail != null ? [one.detail] : [])]);
  return [...cards, ...Object.values(CHOOSER), ...rows, ...failures, describePermission('admins')];
}

describe('the two journeys', () => {
  it('offers guided first, as the suggested one, and automated second', () => {
    expect(JOURNEY_ORDER).toEqual(['guided', 'automated']);
    expect(SUGGESTED_JOURNEY).toBe('guided');
  });

  it('gives each the same structure: a name, a tagline, three things you get, what it needs, who it suits', () => {
    for (const journey of JOURNEY_ORDER) {
      const copy = JOURNEY_COPY[journey];
      expect(copy.gets).toHaveLength(3);
      expect(copy.needs.length).toBeGreaterThan(0);
      expect(copy.bestFor.length).toBeGreaterThan(0);
    }
  });

  it('uses the customer names and the product’s own taglines', () => {
    expect(JOURNEY_COPY.automated.name).toBe('Automated');
    expect(JOURNEY_COPY.guided.name).toBe('Guided');
    expect(JOURNEY_COPY.automated.tagline).toBe('Evidence only. No questions.');
    expect(JOURNEY_COPY.guided.tagline).toBe('Evidence plus your answers.');
  });

  it('names the action on each button, so it reads alone in a list of buttons', () => {
    expect(JOURNEY_COPY.automated.start).toBe('Start automated assessment');
    expect(JOURNEY_COPY.guided.start).toBe('Start guided assessment');
  });

  /*
   * What the automated journey leaves out has to be said where it is chosen: practices only a person
   * can confirm stay out of the score, and the report says so. A card that left that to the report
   * would be a consent with the terms underneath it.
   */
  it('says what the automated journey leaves out of the score, on the card and in the setup', () => {
    expect(JOURNEY_COPY.automated.gets.join(' ')).toMatch(/out of the score, and the report says so/);
    expect(JOURNEY_COPY.automated.consequence).toMatch(/out of the score, and the report says so/);
  });

  it('says answers are stated rather than read, wherever guided is described', () => {
    expect(JOURNEY_COPY.guided.gets.join(' ')).toContain('stated, not read');
    expect(JOURNEY_COPY.guided.consequence).toContain('stated, not read');
  });
});

describe('what the copy may not claim', () => {
  // No duration is in any payload, so none may be on a card. A time estimate was the obvious thing to
  // put here and the one thing the app has no field for.
  it('says nothing about how long either journey takes', () => {
    for (const line of everything()) {
      expect(line).not.toMatch(
        /\b(minute|minutes|hour|hours|seconds?|quick|quickly|fast|instant|instantly|immediately)\b|straight away|right away/i
      );
    }
  });

  it('carries no number of its own: the only counts are the ones passed in', () => {
    for (const line of everything()) {
      // 99 is the count `comparisonRows(99)` was handed above.
      expect(line.replace(/\b99\b/g, '')).not.toMatch(/\d/);
    }
  });

  it('keeps to the product’s tone: no exclamation, no em dash, no hype', () => {
    for (const line of everything()) {
      expect(line).not.toContain('!');
      expect(line).not.toContain('—');
      expect(line).not.toMatch(/\b(seamless|elevate|unleash|delve|effortless|powerful|supercharge)\b/i);
    }
  });

  it('does not promise that answers make a result more accurate, or more defensible', () => {
    for (const line of everything()) expect(line).not.toMatch(/more accurate|better result|higher score|defend/i);
  });

  // Starting either journey needs the assessor group, so neither card may say all it needs is access.
  it('does not say that read access is all a journey needs', () => {
    for (const journey of JOURNEY_ORDER) expect(JOURNEY_COPY[journey].needs).not.toMatch(/^only/i);
  });
});

describe('the live question count', () => {
  /*
   * The practice questions are the questionnaire's core set, the ones it asks first; the rest follow
   * only if the reader keeps going. The line counts the first pass and says when more follow.
   */
  it('is the number of practice questions it was given, across the pillars it was given', () => {
    expect(guidedQuestionsLine(46, 7, 53)).toBe('46 practice questions across 7 pillars, then more if you keep going');
    expect(guidedQuestionsLine(1, 1)).toBe('1 practice question across 1 pillar');
    expect(guidedQuestionsLine(12, undefined)).toBe('12 practice questions');
  });

  it('says no pillars are chosen rather than counting nothing across nothing', () => {
    expect(guidedQuestionsLine(0, 0)).toBe('No pillars chosen yet, so no questions');
  });

  // Not yet known is not zero. A zero would read as "no questions", which is the opposite of the truth.
  it('says what the questions are about, with no number, while the count is not known', () => {
    expect(guidedQuestionsLine(undefined, 7)).not.toMatch(/\d/);
    expect(guidedQuestionsLine(undefined, 7)).toContain('practices the app cannot read');
  });

  it('puts the count in guided’s second line and leaves automated’s alone', () => {
    expect(journeyGets('guided', 20, 2)[1]).toContain('20 practice questions');
    expect(journeyGets('automated', 20, 2)).toEqual(JOURNEY_COPY.automated.gets);
  });

  it('puts the count in the comparison too, or the subject without a number', () => {
    const questions = (count?: number) => comparisonRows(count).find((row) => row.aspect === 'Questions');
    expect(questions(42)?.guided).toBe('42 practice questions');
    expect(comparisonRows(42, 53).find((row) => row.aspect === 'Questions')?.guided).toBe(
      '42 practice questions first, then 53 more about settings the app cannot settle'
    );
    expect(questions(undefined)?.guided).not.toMatch(/\d/);
    expect(questions(42)?.automated).toBe('None');
  });
});

describe('the comparison', () => {
  it('compares the five things the journeys differ on, and not time', () => {
    expect(comparisonRows(1).map((row) => row.aspect)).toEqual([
      'Automated evidence',
      'Questions',
      'What the score covers',
      'Confidence',
      'Publishing',
    ]);
  });
});

describe('the scope line', () => {
  it('says every pillar until somebody narrows it, and how many of how many after', () => {
    expect(newScopeLine(undefined, 7, 30)).toBe('Every workspace you can see, every pillar, the last 30 days.');
    expect(newScopeLine(7, 7, 30)).toContain('every pillar');
    expect(newScopeLine(3, 7, 1)).toBe('Every workspace you can see, 3 pillars of 7, the last 1 day.');
  });
});

describe('standing and the next step', () => {
  const unpublished = { kind: 'unpublished', lastRunAt: '2026-12-01T10:00:00Z', runId: 'r1' } as const;
  const published = { kind: 'published', lastRunAt: '2026-12-01T10:00:00Z', runId: 'r1', resultId: 'x' } as const;

  it('describes the three standings a run history can show', () => {
    expect(describeStanding({ kind: 'not-run' })).toBe('Not run yet.');
    const day = describeDate('2026-12-01T10:00:00Z');
    expect(describeStanding(unpublished)).toBe(`Last run ${day}. Not published yet.`);
    expect(describeStanding(published)).toBe(`Last run ${day}. Published.`);
  });

  /*
   * An unpublished run is finished differently by each journey: an automated one is published from the
   * Dashboard, a guided one needs its answers. Never run means run it; anything unknown is the
   * Dashboard, which is always a safe place to land.
   */
  it('offers the one next thing each journey needs', () => {
    expect(nextStep('guided', { kind: 'not-run' })).toEqual({ kind: 'run', label: 'Run it now' });
    expect(nextStep('automated', { kind: 'not-run' }).kind).toBe('run');
    expect(nextStep('guided', unpublished)).toEqual({ kind: 'questions', label: 'Open questions' });
    expect(nextStep('automated', unpublished)).toEqual({ kind: 'dashboard', label: 'Open Dashboard' });
    expect(nextStep('guided', published).kind).toBe('dashboard');
    expect(nextStep('guided', undefined).kind).toBe('dashboard');
  });

  it('offers a second run only once there is a published result to compare it to', () => {
    expect(offersRunAgain(published)).toBe(true);
    expect(offersRunAgain(unpublished)).toBe(false);
    expect(offersRunAgain({ kind: 'not-run' })).toBe(false);
    expect(offersRunAgain(undefined)).toBe(false);
  });

  it('runs an existing one again, runs one never run, and continues a guided one waiting on answers', () => {
    expect(existingAction('automated', 'Platform review', published)).toEqual({
      kind: 'run',
      label: 'Run Platform review again',
    });
    expect(existingAction('automated', 'Platform review', undefined).label).toBe('Run Platform review again');
    expect(existingAction('guided', 'Platform review', { kind: 'not-run' }).label).toBe('Run Platform review');
    expect(existingAction('guided', 'Platform review', unpublished)).toEqual({
      kind: 'questions',
      label: 'Continue Platform review',
    });
    expect(existingAction('automated', 'Platform review', unpublished).kind).toBe('run');
  });
});

describe('waiting and failing', () => {
  it('names the work in every wait', () => {
    for (const phase of ['checking', 'creating', 'opening', 'starting'] as const) {
      expect(describePhase(phase)).toMatch(/…$/);
    }
    expect(describePhase('creating')).toBe('Creating the assessment…');
  });

  it('names the assessor group when it is known, and says it plainly when it is not', () => {
    expect(describeFailure({ kind: 'not-allowed', group: 'waf-assessors', detail: 'x' }).title).toContain(
      'members of the waf-assessors group'
    );
    expect(describeFailure({ kind: 'not-allowed', detail: 'x' }).title).toContain('assessor group');
    expect(describePermission('admins')).toContain('You can still read everything here.');
  });

  it('says a run in progress stopped this one, and gives the server’s reason for a refused run', () => {
    expect(describeFailure({ kind: 'busy' }).title).toContain('Only one runs at a time');
    const refused = describeFailure({ kind: 'refused', detail: 'No SQL warehouse is bound.', definitionId: 'd1' });
    expect(refused.title).toContain('saved');
    expect(refused.detail).toBe('No SQL warehouse is bound.');
  });

  it('says nothing was started when something else went wrong, with the server’s words', () => {
    expect(describeFailure({ kind: 'failed', detail: 'No store.' })).toEqual({
      title: 'Nothing was started.',
      detail: 'No store.',
    });
  });

  it('formats a day in the reader’s locale, and passes through what is not a date', () => {
    expect(describeDate('2026-12-03T12:00:00Z')).toBe(
      new Date('2026-12-03T12:00:00Z').toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    );
    expect(describeDate('2026-12-03T12:00:00Z')).toContain('2026');
    expect(describeDate('not a date')).toBe('not a date');
  });
});
