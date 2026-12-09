// The top of the Dashboard: one statement about the estate, the facts that qualify it, and the one
// next action. The design brief's pattern 5d.
//
// The statement follows the evidence boundary: whatever limits trust in the posture is said first,
// in primary ink, and the other fact second. Coverage, posture and confidence are separate signals,
// so a directional score never reads as settled, and a score too thin to read is not printed. The
// composition bar says what the applicable requirements rest on, in words as well as in widths.
//
// The same hero serves the indicative run and the published report. The context line is what tells
// them apart, which is why it is never optional when there is a score.
//
// Markup is deliberately plain and semantic while the new design system is built; the composition
// is the contract, the styling is not.

import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { estateCoverage } from './coverage';
import { ScoreDisclaimerMark } from './ui/ScoreDisclaimer';
import {
  compositionParts,
  confidenceSignal,
  coverageSignal,
  estatePosture,
  postureSignal,
  type PostureStatement,
} from '../pages/dashboard-language';
import type { Score } from '../api/types';

export interface DashboardHeroProps {
  /** Assessment, when it was measured, and whether this is the published report. */
  readonly context: readonly string[];
  readonly statement: PostureStatement;
  /** Absent before anything has been measured: there is then no posture, coverage or confidence. */
  readonly score?: Score;
  /** A page-scope action beside the context, such as opening the report. */
  readonly action?: ReactNode;
  /** The one next action. Carries the tour anchor for it. */
  readonly nextAction?: ReactNode;
  /** Where the work that settles a directional posture is, for the posture signal's link. */
  readonly settle?: { readonly to: string; readonly label: string };
  /** Anything the state needs under the statement, such as a run's facts while it collects. */
  readonly children?: ReactNode;
}

export function DashboardHero({ context, statement, score, action, nextAction, settle, children }: DashboardHeroProps) {
  const id = useId();
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-6"
      {...(score != null ? { 'data-tour': 'dashboard-posture' } : {})}
    >
      <h2 id={`${id}-title`} className="sr-only">
        Estate posture
      </h2>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <ul className="flex flex-wrap gap-x-2 text-wa-text-secondary" aria-label="About this reading">
          {context.map((part, index) => (
            <li key={part}>
              {index > 0 && <span aria-hidden>· </span>}
              {part}
            </li>
          ))}
        </ul>
        {action}
      </header>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <p className="wa-type-display max-w-[22ch] text-balance">
            <span>{statement.lead}</span> <span className="text-wa-text-secondary">{statement.support}</span>
          </p>
          {children}
          {score != null && <HeroSignals score={score} settle={settle} />}
          {score != null && <CompositionBar score={score} />}
        </div>
        {nextAction != null && (
          <div className="min-w-0" data-tour="dashboard-next-action">
            {nextAction}
          </div>
        )}
      </div>
    </section>
  );
}

function HeroSignals({ score, settle }: { readonly score: Score; readonly settle?: DashboardHeroProps['settle'] }) {
  const coverage = estateCoverage(score);
  const posture = estatePosture(score);
  const covered = coverageSignal(coverage);
  const scored = postureSignal(posture);
  const trusted = confidenceSignal(coverage);
  return (
    <dl className="grid gap-4 sm:grid-cols-3">
      <HeroSignal label={covered.label} value={covered.value} detail={covered.detail} />
      <HeroSignal
        label={scored.label}
        value={scored.value}
        detail={
          <>
            {scored.detail} · <ScoreDisclaimerMark />
          </>
        }
        {...(posture.kind === 'directional' && settle != null
          ? {
              link: (
                <Link className="text-wa-action hover:underline" to={settle.to}>
                  {settle.label}
                </Link>
              ),
            }
          : {})}
      />
      <HeroSignal label={trusted.label} value={trusted.value} detail={trusted.detail} />
    </dl>
  );
}

function HeroSignal({
  label,
  value,
  detail,
  link,
}: {
  readonly label: string;
  readonly value: string;
  readonly detail: ReactNode;
  readonly link?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 border-t border-wa-border pt-3">
      <dt className="text-wa-text-secondary">{label}</dt>
      <dd className="wa-type-page tabular-nums">{value}</dd>
      <dd className="text-wa-text-secondary">{detail}</dd>
      {link != null && <dd>{link}</dd>}
    </div>
  );
}

/**
 * What the applicable requirements rest on. Each part is named with its count, so the widths are
 * never the only carrier, and the bar as a whole has the same sentence as its accessible name.
 */
export function CompositionBar({ score }: { readonly score: Score }) {
  const coverage = estateCoverage(score);
  const parts = compositionParts(coverage);
  const summary = `${parts.map((part) => `${part.label} ${part.count.toLocaleString()}`).join(', ')} of ${coverage.applicable.toLocaleString()} applicable requirements`;
  const tone: Record<(typeof parts)[number]['key'], string> = {
    measured: 'bg-wa-evidence-observed',
    answered: 'bg-wa-evidence-attested',
    unmeasured: 'bg-wa-unmeasured-track',
  };
  return (
    <figure className="flex flex-col gap-2">
      <div role="img" aria-label={summary} className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full">
        {parts
          .filter((part) => part.count > 0)
          .map((part) => (
            <span key={part.key} className={tone[part.key]} style={{ width: `${String(part.percent)}%` }} />
          ))}
      </div>
      <figcaption>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-wa-text-secondary tabular-nums">
          {parts.map((part) => (
            <li key={part.key}>
              {part.label} {part.count.toLocaleString()} ({String(Math.round(part.percent))}%)
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
