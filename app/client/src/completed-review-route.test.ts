import { describe, expect, it } from 'vitest';
import { completedRunDestination } from './completed-review-route';

const SAVED = { runId: 'run-1', reviewId: 'review-1', definitionId: 'assessment-a' } as const;
const CUSTOM = { runId: 'run-custom', reviewId: 'review-custom', definitionId: null } as const;

describe('where a finished interactive run lands', () => {
  it('takes an automated assessment to its Dashboard, wherever the person is', () => {
    expect(completedRunDestination(SAVED, 'automated', '/review')).toBe('/overview?definitionId=assessment-a');
    expect(completedRunDestination(SAVED, 'automated', '/answers/walk')).toBe('/overview?definitionId=assessment-a');
    expect(completedRunDestination(SAVED, 'automated', '/overview')).toBe('/overview?definitionId=assessment-a');
  });

  it('leaves a guided person on the questionnaire rather than pulling them into review', () => {
    expect(completedRunDestination(SAVED, 'guided', '/answers/walk')).toBeUndefined();
    expect(completedRunDestination(SAVED, 'guided', '/answers')).toBeUndefined();
  });

  it('opens the exact server-created review for a guided assessment anywhere else', () => {
    expect(completedRunDestination(SAVED, 'guided', '/overview')).toBe('/review/review-1?definitionId=assessment-a');
    expect(completedRunDestination(SAVED, 'guided', '/answers/walkthrough')).toBe(
      '/review/review-1?definitionId=assessment-a'
    );
  });

  it('keeps opening the questions of a custom run, which has no review to decide', () => {
    expect(completedRunDestination(CUSTOM, 'guided', '/overview')).toBe('/answers/walk?runId=run-custom&definitionId=');
    expect(completedRunDestination(CUSTOM, 'automated', '/overview')).toBe(
      '/answers/walk?runId=run-custom&definitionId='
    );
  });

  it('goes nowhere for a completion this browser did not start', () => {
    expect(completedRunDestination(undefined, 'automated', '/overview')).toBeUndefined();
  });
});
