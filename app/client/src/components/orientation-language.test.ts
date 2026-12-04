// The welcome's claims, held against the things that make them true.
//
// A test that only asserted these sentences exist would be a test that the file was not deleted.
// What is worth checking is the pairing: each claim about the app's boundary is checked here against
// the mechanism that enforces it, so a change to the mechanism fails on the sentence too.
//
// The read-only claim is the one this exists for. "It changes nothing in your Databricks environment"
// is the sentence an operator reads before pointing this at production, and it is true because
// `check-read-only.mjs` refuses a collector that writes. If that check is ever removed or renamed, the
// promise stops being checked by anything — and the reader has no way to know, because the sentence
// still reads the same.
//
// The vocabulary is checked for order and reachability rather than for wording. A glossary term linking
// to a page that does not exist replaces the whole app with React Router's 404 boundary (see
// scripts/check-routes.mjs), and a term defined after the words that lean on it is a glossary that has
// to be read twice.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CHAPTERS, FRAMEWORK_URL, HERO, LIMITS, STANDING, WORDS } from './orientation-language';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..', '..', '..');
const ROUTER = join(HERE, '..', 'App.tsx');

describe('the hero', () => {
  it('says what is read, as whom, what comes out, and that nothing changes', () => {
    const said = `${HERO.headline} ${HERO.lead}`;

    expect(said).toContain('system tables');
    expect(said).toContain('workspace APIs');
    expect(said).toContain('signed-in user');
    expect(said).toContain('seven pillars');
    expect(said).toContain('changes nothing');
  });

  it('keeps the headline to ten words or fewer, under the framework’s name', () => {
    expect(HERO.headline.split(/\s+/).length).toBeLessThanOrEqual(10);
    expect(HERO.eyebrow).toBe('Databricks Well-Architected Framework');
  });

  it('keeps the bypass worded as what it does', () => {
    expect(HERO.skip).toBe('Skip this, I know the product');
  });

  it('does not promise a remediation the app has no way to perform', () => {
    const said = [HERO.headline, HERO.lead, ...CHAPTERS.map((chapter) => chapter.detail)].join(' ').toLowerCase();

    expect(said).not.toContain('fix your');
    expect(said).not.toContain('remediate');
    expect(said).not.toContain('automatically resolve');
  });
});

describe('how it works', () => {
  it('has the five chapters, in the order an assessment goes through them', () => {
    expect(CHAPTERS.map((chapter) => chapter.id)).toEqual(['collect', 'ask', 'score', 'publish', 'improve']);
  });

  it('keeps each chapter to one or two sentences', () => {
    for (const chapter of CHAPTERS) {
      const sentences = chapter.detail.split(/(?<=\.)\s+/).filter((one) => one !== '');
      expect(sentences.length, chapter.id).toBeLessThanOrEqual(2);
    }
  });

  /*
   * Restated from the user guide, not invented for the welcome: the guide's own phrases, which are the
   * claims the rest of the product is held to.
   */
  it('restates the user guide’s claims rather than making new ones', () => {
    const guide = readFileSync(join(APP, '..', 'docs', 'user-guide.md'), 'utf8');
    const chapter = (id: string): string => CHAPTERS.find((one) => one.id === id)?.detail ?? '';

    expect(guide).toContain('measurement gap');
    expect(chapter('collect')).toContain('measurement gap');
    expect(chapter('collect')).toMatch(/never a pass/);
    expect(guide).toContain('labelled as stated, not read');
    expect(chapter('ask')).toContain('labelled as stated, not read');
    expect(guide).toContain('Posture is calculated only from evaluated');
    expect(chapter('score')).toContain('Posture is calculated only from the requirements that were evaluated');
    expect(guide).toContain('indicative result');
    expect(chapter('publish')).toContain('indicative result');
    expect(guide).toContain('A later assessment verifies it');
    expect(chapter('improve')).toContain('a later run checks whether it changed');
  });

  it('says asking belongs to the guided journey, since the automated one asks nothing', () => {
    expect(CHAPTERS.find((one) => one.id === 'ask')?.detail).toMatch(/^In a guided assessment/);
  });
});

describe('the limits', () => {
  it('leads with the one an operator decides on', () => {
    expect(LIMITS.points[0]?.claim).toContain('does not change');
  });

  it('is a claim the build enforces, not a paragraph', () => {
    // The check that makes the first claim true. Named here so removing it fails a test that reads
    // like a promise to the customer rather than only a script somebody has to notice is missing.
    const guard = join(APP, 'scripts', 'check-read-only.mjs');
    expect(existsSync(guard)).toBe(true);

    // And it has to be one of the checks CI actually runs. A guard that exists and is never invoked
    // enforces nothing, which is the shape this would fail as.
    const verify = readFileSync(join(APP, 'scripts', 'verify.mjs'), 'utf8');
    expect(verify).toContain('check:read-only');
  });

  it('says an unreadable requirement is not measured rather than met', () => {
    const unseen = LIMITS.points.find((limit) => limit.claim.includes('does not see'));

    expect(unseen?.detail).toContain('not measured');
    expect(unseen?.detail).toMatch(/never comes back as a pass/i);
  });

  it('refuses the word certification about its own results', () => {
    const certify = LIMITS.points.find((limit) => limit.claim.includes('certify'));

    expect(certify?.detail).toContain('not an audit opinion');
    expect(certify?.detail).toContain('certification');
  });

  it('keeps all five, each with the reason it holds', () => {
    expect(LIMITS.points).toHaveLength(5);
    for (const limit of LIMITS.points) expect(limit.detail.length).toBeGreaterThan(20);
  });
});

describe('how to read a score', () => {
  it('names the three things that make two runs incomparable', () => {
    const said = STANDING.points.join(' ');

    expect(said).toContain('exact manifest');
    expect(said).toContain('Coverage');
    expect(said).toContain('public methodology');
    expect(said).toContain('scoring basis');
  });
});

describe('the vocabulary', () => {
  /*
   * Pinned, deliberately. The order is an argument about which words lean on which, so a reordering
   * should be a decision somebody makes in this file, not a side effect of adding a word.
   */
  it('lists the terms in the order they depend on each other', () => {
    expect(WORDS.map((word) => word.term)).toEqual([
      'Pillar',
      'Requirement',
      'Check',
      'Finding',
      'Answer',
      'Definition',
      'Automated',
      'Guided',
      'Run',
      'Coverage',
      'Posture',
      'Confidence',
      'Indicative result',
      'Review',
      'Published report',
      'Fingerprint',
      'Decision',
    ]);
  });

  it('defines every noun the app titles a page with, and the words the journeys are named by', () => {
    const terms = WORDS.map((word) => word.term);

    for (const noun of ['Pillar', 'Requirement', 'Finding', 'Answer', 'Definition', 'Run', 'Decision']) {
      expect(terms).toContain(noun);
    }
    for (const word of [
      'Posture',
      'Coverage',
      'Confidence',
      'Indicative result',
      'Review',
      'Published report',
      'Automated',
      'Guided',
    ]) {
      expect(terms).toContain(word);
    }
  });

  it('introduces a word before the words that depend on it', () => {
    const at = (term: string): number => WORDS.findIndex((word) => word.term === term);

    expect(at('Requirement')).toBeLessThan(at('Finding'));
    expect(at('Definition')).toBeLessThan(at('Run'));
    expect(at('Answer')).toBeLessThan(at('Guided'));
    expect(at('Coverage')).toBeLessThan(at('Confidence'));
    expect(at('Posture')).toBeLessThan(at('Indicative result'));
    expect(at('Indicative result')).toBeLessThan(at('Review'));
    expect(at('Review')).toBeLessThan(at('Published report'));
    expect(at('Finding')).toBeLessThan(at('Decision'));
  });

  /*
   * Pinned too, for the reason the route checker exists: a term linking to a page the router does not
   * serve replaces the whole app with a 404 boundary.
   */
  it('links exactly these terms, each to the page it is met on', () => {
    expect(Object.fromEntries(WORDS.filter((word) => word.at != null).map((word) => [word.term, word.at]))).toEqual({
      Pillar: '/investigate',
      Requirement: '/checks',
      Check: '/checks',
      Finding: '/investigate',
      Answer: '/answers',
      Definition: '/definitions',
      Run: '/history',
      Posture: '/overview',
      'Indicative result': '/overview',
      Review: '/review',
      'Published report': '/report',
      Decision: '/decisions',
    });
  });

  it('sends every linked term to a route the router serves', () => {
    const router = readFileSync(ROUTER, 'utf8');

    for (const word of WORDS) {
      if (word.at == null) continue;
      expect(router, `${word.term} links to ${word.at}`).toContain(`path: '${word.at}'`);
    }
  });

  it('names no term twice', () => {
    expect(new Set(WORDS.map((word) => word.term)).size).toBe(WORDS.length);
  });

  it('says the automated journey leaves out what only a person can confirm, and the guided one labels answers', () => {
    const meaning = (term: string): string => WORDS.find((word) => word.term === term)?.meaning ?? '';
    expect(meaning('Automated')).toContain('out of the score');
    expect(meaning('Guided')).toContain('stated, not read');
  });
});

describe('the framework link', () => {
  it('points at the pages the catalogue was harvested from', () => {
    const harvest = readFileSync(join(APP, 'scripts', 'harvest-waf-docs.mjs'), 'utf8');

    // The same base URL, so the welcome cannot send a reader to a different edition of the framework
    // than the one this build scores against.
    expect(harvest).toContain(FRAMEWORK_URL);
  });
});
