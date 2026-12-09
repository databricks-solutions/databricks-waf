// What this app is, in the words a reader meets it with.
//
// Content as data, for two reasons that are both about it staying true.
//
// A promise and a boundary are claims, and a claim in JSX is a claim nothing can check. Here the
// same words are reachable from a test, so "it changes nothing" is asserted against the invariant
// the collector is actually held to (`scripts/check-read-only.mjs`) rather than against a paragraph
// somebody wrote once. If the collector ever gains a write, a test fails on the sentence as well.
//
// And the vocabulary is the app's own. Every one of these words is a page, a column heading or a
// verdict elsewhere in the product, so the definition has to be the one the product means — a
// glossary written beside the welcome and never read again drifts from the thing it defines, and a
// wrong glossary is worse than no glossary because it is believed.
//
// Every sentence on the welcome restates something the user guide or the design contract already
// says. None of it is new: the welcome is where those claims are met first, not where they are made.

/** The framework this app scores against, at the published pages the catalogue was harvested from. */
export const FRAMEWORK_URL = 'https://docs.databricks.com/aws/en/lakehouse-architecture';

/**
 * The first thing on the page.
 *
 * A headline short enough to read in one glance, then the three facts that distinguish this from a
 * questionnaire: what it reads, as whom, and that it changes nothing. "Assess your Databricks estate"
 * says nothing — every tool in this category says it.
 */
export const HERO = {
  eyebrow: 'Databricks Well-Architected Framework',
  headline: 'See where your Databricks platform stands.',
  lead:
    'The app reads system tables and workspace APIs as the signed-in user and scores the seven pillars of ' +
    'the framework. It changes nothing in your Databricks environment.',
  howItWorks: 'How it works',
  skip: 'Skip this, I know the product',
} as const;

/** One chapter of how an assessment goes, from collection to improvement. */
export interface Chapter {
  readonly id: 'collect' | 'ask' | 'score' | 'publish' | 'improve';
  readonly title: string;
  readonly detail: string;
}

/**
 * How it works, in the order it happens.
 *
 * Five chapters because the user guide has five stages a reader needs to know about before they start,
 * and no more: collecting, the questions a person answers, what the score means, what publishing does,
 * and what comes after. Each is one or two sentences from the guide, shortened rather than reworded.
 */
export const CHAPTERS: readonly Chapter[] = [
  {
    id: 'collect',
    title: 'Collect',
    detail:
      'A run reads system tables and workspace APIs as the signed-in user. Anything it cannot read becomes a ' +
      'visible measurement gap, never a pass.',
  },
  {
    id: 'ask',
    title: 'Ask',
    detail:
      'In a guided assessment, practices no query can read are put to a person. Each answer keeps who gave it ' +
      'and when, and is labelled as stated, not read.',
  },
  {
    id: 'score',
    title: 'Score',
    detail:
      'Posture is calculated only from the requirements that were evaluated. Coverage says how much of the ' +
      'framework that is, and confidence follows from coverage and the quality of the evidence.',
  },
  {
    id: 'publish',
    title: 'Publish',
    detail:
      'A finished run gives an indicative result. Publish after pillar review in Guided, or directly from ' +
      'automated evidence in Automated.',
  },
  {
    id: 'improve',
    title: 'Improve',
    detail:
      'Each unmet requirement says what to do, why and where. Plan the work with an owner and a due date, and ' +
      'a later run checks whether it changed.',
  },
];

export const HOW_IT_WORKS = {
  heading: 'How it works',
  lead: 'From the first run to a published report, in five steps.',
} as const;

/**
 * What it does not do.
 *
 * Every line here is a limit somebody has mistaken for a capability, and the first is the one that
 * decides whether they let it near production at all. Shortened from the version that opened the old
 * welcome, but each keeps the reason it holds: a limit with its reason removed reads as modesty.
 */
export const LIMITS = {
  heading: 'What it does not do',
  points: [
    {
      claim: 'It does not change your Databricks environment.',
      detail:
        'Collectors are read-only. Answers, decisions, exceptions and plans are kept in the app’s own ' +
        'database, not applied to Databricks resources.',
    },
    {
      claim: 'It does not see what you cannot see.',
      detail:
        'A run reads as the signed-in user, so a requirement you are not granted the data for comes back as not ' +
        'measured. It never comes back as a pass.',
    },
    {
      claim: 'It does not certify anything.',
      detail:
        'A score is this app’s reading of published guidance. It is not an audit opinion or a Databricks ' +
        'certification.',
    },
    {
      claim: 'It does not apply fixes for you.',
      detail: 'You plan and record the work. A later assessment checks the environment again.',
    },
    {
      claim: 'It is not a substitute for a security review.',
      detail:
        'The security pillar is one seventh of a design framework. It does not look at your data, your ' +
        'users’ behaviour, or anything outside Databricks.',
    },
  ],
} as const;

/**
 * What a number here is, and what makes two of them comparable.
 *
 * Kept beside the chapters rather than folded into one of them, because it is not a step: it is how to
 * read the only thing most people will take away. A reader who thinks the score is a rating will compare
 * last month's to this month's across a changed scope and a changed catalogue, and conclude something
 * false about their estate from two numbers that were never answers to the same question.
 */
export const STANDING = {
  heading: 'How to read a score',
  points: [
    'It is out of 100, weighted by the methodology recorded on that run. Public releases carry their ' +
      'version and exact manifest; older development records stay visibly pre-release.',
    'Only what was evaluated counts. Coverage is reported beside every score, and a score over thin ' +
      'coverage is a statement about a small part of the estate.',
    'Two runs are comparable only when their public methodology and measurement basis agree. Change the ' +
      'identity, scope, lookback, pillars, or scoring basis and they answer different questions.',
  ],
} as const;

/** One term and what this app means by it. Every term is somewhere else in the product. */
export interface Word {
  readonly term: string;
  readonly meaning: string;
  /** Where the reader meets it, when the app has a page for it. */
  readonly at?: string;
}

/** The glossary's heading. */
export const GLOSSARY = {
  heading: 'The words this app uses',
  framework: 'The framework',
} as const;

/**
 * The vocabulary, in the order the words depend on each other.
 *
 * Not alphabetical. A reader meeting all of these at once needs "requirement" before "finding",
 * "definition" before "run" and "coverage" before "confidence", and an alphabetical list puts answer,
 * confidence and coverage in front of the nouns the rest of it is built from. The two journeys come
 * straight after the definition they are a property of, and the two results come after the measures
 * they are made of, with the review that turns one into the other between them.
 */
export const WORDS: readonly Word[] = [
  {
    term: 'Pillar',
    meaning:
      'One of the seven parts of the framework: governance, interoperability, operational excellence, ' +
      'security, reliability, performance, cost. Each is scored separately.',
    at: '/investigate',
  },
  {
    term: 'Requirement',
    meaning:
      'One thing the framework asks for, written so that it can be decided either by a query or by a ' +
      'person. The catalogue holds them all; a run decides the ones it can reach.',
    at: '/checks',
  },
  {
    term: 'Check',
    meaning: 'The query a run executes to decide a requirement, and the permission that query needs.',
    at: '/checks',
  },
  {
    term: 'Finding',
    meaning:
      'What a requirement came out as on a particular run (met, not met, or not measured) with the ' +
      'evidence it was decided from.',
    at: '/investigate',
  },
  {
    term: 'Answer',
    meaning:
      'A requirement no query can reach, decided by a person. Kept with who said it, when, and when it ' +
      'is due to be looked at again.',
    at: '/answers',
  },
  {
    term: 'Definition',
    meaning:
      'What an assessment covers and who owns it: purpose, owners, which workspaces, how far back, which ' +
      'pillars and which journey. Versioned, so a change to any of it is a new version rather than an edit.',
    at: '/definitions',
  },
  {
    term: 'Automated',
    meaning:
      'The journey that uses evidence only. Practices only a person can confirm stay unanswered and out of ' +
      'the score, and the report says so.',
  },
  {
    term: 'Guided',
    meaning:
      'The journey that adds your answers to the same evidence, for the practices the app cannot read. ' +
      'Answers are labelled as stated, not read.',
  },
  {
    term: 'Run',
    meaning:
      'One execution of a definition, recorded with the identity it ran as, what it managed to read, and ' +
      'what it could not.',
    at: '/history',
  },
  {
    term: 'Coverage',
    meaning:
      'How much of the applicable framework a score was evaluated on. Reported beside every score, because ' +
      'the two together are the result and the number alone is not.',
  },
  {
    term: 'Posture',
    meaning:
      'Where the estate stands, as a score out of 100 calculated only from the requirements that were ' +
      'evaluated. An unmeasured requirement is left out, never counted as a pass.',
    at: '/overview',
  },
  {
    term: 'Confidence',
    meaning: 'How far a score can be relied on. It follows from coverage and the quality of the evidence behind it.',
  },
  {
    term: 'Indicative result',
    meaning:
      'The per-pillar scores and coverage a finished run produces. Useful to read; publishing is still ' +
      'needed before the app reports it as the assessment’s result.',
    at: '/overview',
  },
  {
    term: 'Review',
    meaning:
      'The step after a run where each pillar is confirmed or skipped. When every pillar has a decision, the ' +
      'review is published as the report.',
    at: '/review',
  },
  {
    term: 'Published report',
    meaning:
      'The result frozen at publication against its run, scope, methodology, evidence and decisions. The ' +
      'Dashboard, the printed report and later comparisons read it.',
    at: '/report',
  },
  {
    term: 'Fingerprint',
    meaning:
      'A hash of what a definition measures. Equal fingerprints mean two runs asked the same question of ' +
      'the same estate, which is the only case where comparing their scores means anything.',
  },
  {
    term: 'Decision',
    meaning:
      'What somebody undertook to do about a finding: accepted, planned, or claimed fixed. It does not ' +
      'change the score, and the next run says whether the estate agrees.',
    at: '/decisions',
  },
];

/** Where the Continue section sends a reader who wants every assessment, not the recent few. */
export const CONTINUE = {
  heading: 'Continue',
  all: 'See all assessments',
  unfinished: 'Unfinished setup',
  unnamed: 'An assessment with no name yet',
  pickUp: 'Pick it up',
  runAgain: 'Run again',
} as const;
