// Where the app opens the first time, and where a person comes back to start again.
//
// A route rather than a modal on the overview, which was the other option and is the one most apps
// pick. Three things decided it.
//
// It can be sent to somebody. "Read this before you quote the score at the steering group" is a link
// here; it is nothing at all if the welcome is a dialog that only appears for a reader who has never
// opened the app.
//
// It can be re-read. The glossary is on it, and a reader who wants to check what this app means by
// coverage is not a first-time reader. A modal shown once and then unreachable would have put the
// definitions somewhere nobody could get back to.
//
// And it is checked. The a11y and viewport sweeps walk routes, so a welcome at a URL is measured for
// contrast, focus order and fit like every other page.
//
// The page is a decision first and reference second: what this is, then — for a returning reader — what
// to continue, then the choice between the two journeys with one action each, and only then how it
// works, what it will not do, and the words it uses. A first-time reader can start an assessment
// without scrolling past a single caveat they did not ask for, and every caveat is still on the page.
//
// The chooser includes a direct Overview action for readers who want to browse before starting.
//
// Split into a container and a view, the way the Dashboard is: the container reads the provider and
// the network, and the view is a function of its props, so its markup — headings, anchors, the chooser's
// states — is tested without a provider or a request.

import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ShieldCheck } from 'lucide-react';
import { AssessmentFlow } from '../components/journey/AssessmentFlow';
import {
  journeyOfDefinition,
  questionCounts,
  questionsPath,
  useJourneyStart,
  useLiveQuestions,
  useStandings,
  useStartReadiness,
  type JourneyStart,
  type QuestionCounts,
} from '../api/journey';
import { useAssessment } from '../api/assessment-context';
import { useDefinitions, useSetupDrafts } from '../api/hooks';
import type { AssessmentDefinition, AssessmentJourney, CatalogueResponse } from '../api/types';
import { ContinueList, CONTINUE_ROWS, type ContinueItem } from '../components/journey/ContinueList';
import {
  JourneyChooser,
  startReason,
  type ExistingAssessment,
  type OfferedPillar,
} from '../components/journey/JourneyChooser';
import { describePermission, type AssessmentStanding } from '../components/journey/journey-language';
import { JourneyNotice } from '../components/journey/JourneyNotice';
import { Orientation } from '../components/Orientation';
import { useOriented } from '../components/shell/oriented';
import { CustomerPage } from '../components/system';
import { describeScope } from './definitions-language';
import { DEFAULT_LOOKBACK_DAYS } from './setup-language';

/** One open assessment, as the Start page shows it. */
export interface StartAssessment {
  readonly id: string;
  readonly name: string;
  readonly journey: AssessmentJourney;
  readonly scope: string;
  /** Absent is every pillar. */
  readonly pillars?: readonly string[];
  readonly definedAt: string;
}

/**
 * The open assessments, most recently defined first.
 *
 * The same order as the run control's list (`choicesFrom`), so "the most recent guided assessment" on
 * this page is the one the header would also put first. Archived ones are left out: they cannot be
 * run or continued, which is all this page offers to do with one.
 */
export function startAssessments(definitions: readonly AssessmentDefinition[]): readonly StartAssessment[] {
  return definitions
    .flatMap((definition): StartAssessment[] => {
      if (definition.archivedAt != null) return [];
      const current = definition.versions.at(-1);
      if (current == null) return [];
      return [
        {
          id: definition.id,
          name: current.attribution.name,
          journey: journeyOfDefinition(definition),
          scope: describeScope(current),
          ...(current.measurement.pillars != null ? { pillars: current.measurement.pillars } : {}),
          definedAt: current.createdAt,
        },
      ];
    })
    .sort((a, b) => b.definedAt.localeCompare(a.definedAt) || a.name.localeCompare(b.name));
}

/** The pillars this build measures, in catalogue order, which is what a new assessment can name. */
export function offeredPillars(catalogue: CatalogueResponse | undefined): readonly OfferedPillar[] {
  if (catalogue == null) return [];
  const measured = catalogue.measuredPillars;
  return catalogue.pillars
    .filter((pillar) => measured == null || measured.includes(pillar.id))
    .map((pillar) => ({ id: pillar.id, title: pillar.title }));
}

/** The assessments whose standing the page needs: the rows it lists and the newest on each journey. */
export function standingIds(assessments: readonly StartAssessment[]): readonly string[] {
  const ids = new Set(assessments.slice(0, CONTINUE_ROWS).map((one) => one.id));
  for (const journey of ['guided', 'automated'] as const) {
    const newest = assessments.find((one) => one.journey === journey);
    if (newest != null) ids.add(newest.id);
  }
  return [...ids];
}

const REASON_ID = 'start-reason';

export interface StartViewProps {
  readonly assessments: readonly StartAssessment[];
  readonly standings: ReadonlyMap<string, AssessmentStanding>;
  /** A new assessment part-written in the setup. */
  readonly unfinished?: { readonly name?: string };
  readonly questions?: QuestionCounts;
  readonly pillars: readonly OfferedPillar[];
  readonly starter: Pick<JourneyStart, 'start' | 'run' | 'working' | 'attempt' | 'phase' | 'failure' | 'dismiss'>;
  /** Why this reader cannot start one, when the server already says so. */
  readonly blocked?: string;
  readonly running: boolean;
  readonly onExit: () => void;
}

export function StartView({
  assessments,
  standings,
  unfinished,
  questions,
  pillars,
  starter,
  blocked,
  running,
  onExit,
}: StartViewProps) {
  // Which section the last start came from, so its failure is shown beside the button that was
  // pressed rather than in a section the reader was not looking at.
  const [origin, setOrigin] = useState<'continue' | 'chooser'>('chooser');
  const reason = startReason(blocked, running, starter.working);

  const rows: readonly ContinueItem[] = assessments.slice(0, CONTINUE_ROWS).map((one) => ({
    id: one.id,
    name: one.name,
    journey: one.journey,
    ...(standings.get(one.id) != null ? { standing: standings.get(one.id) } : {}),
  }));

  const existing: Partial<Record<AssessmentJourney, ExistingAssessment>> = {};
  for (const journey of ['guided', 'automated'] as const) {
    const newest = assessments.find((one) => one.journey === journey);
    if (newest == null) continue;
    const standing = standings.get(newest.id);
    existing[journey] = {
      id: newest.id,
      name: newest.name,
      scope: newest.scope,
      ...(newest.pillars != null ? { pillars: newest.pillars } : {}),
      ...(standing != null ? { standing } : {}),
    };
  }

  const fromContinue: StartViewProps['starter'] = {
    ...starter,
    run: (definitionId, journey) => {
      setOrigin('continue');
      starter.run(definitionId, journey);
    },
  };
  const fromChooser: StartViewProps['starter'] = {
    ...starter,
    start: (journey, options) => {
      setOrigin('chooser');
      starter.start(journey, options);
    },
    run: (definitionId, journey) => {
      setOrigin('chooser');
      starter.run(definitionId, journey);
    },
  };

  return (
    <CustomerPage>
      <div className="wa-start-page">
        <div className="wa-start-intro">
          <div>
            <div className="wa-start-brand">
              <img src="/brand/databricks-mark.svg" alt="" aria-hidden="true" />
              <span>Databricks Well-Architected</span>
            </div>
            <h1>Assess your platform</h1>
            <p>See where you stand across seven pillars, then plan what to improve.</p>
            <span className="wa-start-assurance">
              <ShieldCheck aria-hidden="true" />
              Checks read your environment without changing it.
            </span>
          </div>
          <AssessmentFlow />
        </div>

        {(rows.length > 0 || unfinished != null) && (
          <div className="flex flex-col gap-4">
            <ContinueList
              items={rows}
              {...(unfinished != null ? { unfinished } : {})}
              total={assessments.length}
              starter={fromContinue}
              {...(reason != null ? { blockedBy: REASON_ID } : {})}
            />
            {origin === 'continue' && starter.failure != null && (
              <JourneyNotice
                failure={starter.failure}
                {...(starter.attempt != null ? { attempt: starter.attempt } : {})}
                onDismiss={starter.dismiss}
                onRetry={(attempt) => fromContinue.run(attempt.definitionId, attempt.journey)}
              />
            )}
          </div>
        )}

        <JourneyChooser
          pillars={pillars}
          {...(questions != null ? { questions } : {})}
          existing={existing}
          lookbackDays={DEFAULT_LOOKBACK_DAYS}
          starter={fromChooser}
          {...(blocked != null ? { blocked } : {})}
          running={running}
          questionsTo={questionsPath}
          onExit={onExit}
          showFailure={origin === 'chooser'}
          reasonId={REASON_ID}
        />

        <Orientation />
      </div>
    </CustomerPage>
  );
}

export function StartPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { remember } = useOriented();
  const { catalogue, scanning } = useAssessment();
  const definitions = useDefinitions();
  const drafts = useSetupDrafts();
  const questions = useLiveQuestions();
  const readiness = useStartReadiness();
  const starter = useJourneyStart();

  const assessments = useMemo(() => startAssessments(definitions.data?.definitions ?? []), [definitions.data]);
  const standings = useStandings(standingIds(assessments));
  const counts = useMemo(() => questionCounts(questions.data), [questions.data]);
  const pillars = useMemo(() => offeredPillars(catalogue), [catalogue]);
  const unfinished = drafts.data?.drafts.find((draft) => draft.definitionId == null);

  // Only a definite refusal disables the buttons. "Could not establish membership" is a fault that can
  // clear on the next try, so it is left to the start to report if it is still true when pressed.
  const may = readiness.data?.may;
  const blocked =
    readiness.data?.warehouse === false
      ? 'Bind a SQL warehouse before starting an assessment.'
      : may == null || may.start
        ? undefined
        : may.refusal === 'not-a-member'
          ? describePermission(readiness.data?.group ?? 'assessor')
          : may.refusal === 'identity-mismatch'
            ? may.message
            : undefined;

  const made =
    starter.failure?.kind === 'refused' || starter.failure?.kind === 'unlisted'
      ? starter.failure.definitionId
      : undefined;
  const reloadList = definitions.reload;
  useEffect(() => {
    if (made != null) reloadList();
  }, [made, reloadList]);

  /*
   * A fragment in the address scrolls to its section, on arrival and on every change.
   *
   * The router renders after the browser has already looked for the fragment and found nothing, so
   * `/start#glossary` opened from the Help menu would otherwise land at the top. Run again when the
   * assessment list arrives, because the Continue section it adds above the anchors moves them down.
   * Instant rather than smooth: a jump the reader asked for by name is not an animation.
   */
  useEffect(() => {
    if (location.hash.length < 2) return;
    try {
      document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ block: 'start' });
    } catch {
      /* Ignore a malformed URL fragment. */
    }
  }, [location.hash, definitions.data]);

  // Starting anything counts as having read the welcome: `/` should open on the work from now on.
  const oriented: StartViewProps['starter'] = {
    ...starter,
    start: (journey, options) => {
      remember();
      starter.start(journey, options);
    },
    run: (definitionId, journey) => {
      remember();
      starter.run(definitionId, journey);
    },
  };

  return (
    <StartView
      assessments={assessments}
      standings={standings}
      {...(unfinished != null ? { unfinished: unfinished.name != null ? { name: unfinished.name } : {} } : {})}
      {...(counts != null ? { questions: counts } : {})}
      pillars={pillars}
      starter={oriented}
      {...(blocked != null ? { blocked } : {})}
      running={scanning}
      onExit={() => {
        remember();
        void navigate('/overview');
      }}
    />
  );
}
