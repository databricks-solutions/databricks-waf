import { ArrowRight, Database, FileCheck2, Layers3, ListChecks, ShieldCheck } from 'lucide-react';

/** A conceptual process diagram. It contains no assessment scores or invented evidence. */
export function AssessmentFlow() {
  return (
    <figure className="wa-start-flow" aria-label="Assessment workflow">
      <div className="wa-start-flow-step">
        <div className="wa-start-flow-art wa-start-sources" aria-hidden="true">
          <span>
            <Database />
          </span>
          <span>
            <Layers3 />
          </span>
        </div>
        <div className="wa-start-flow-label">
          <span>01</span> Collect evidence
        </div>
        <p>System tables & APIs</p>
      </div>
      <ArrowRight className="wa-start-flow-arrow" aria-hidden="true" />
      <div className="wa-start-flow-step">
        <div className="wa-start-flow-art wa-start-pillars" aria-hidden="true">
          <svg viewBox="0 0 112 100" fill="none">
            <path d="M56 12 88 27 96 60 74 86 38 86 16 60 24 27Z" stroke="currentColor" strokeDasharray="3 4" />
            {[
              [56, 12],
              [88, 27],
              [96, 60],
              [74, 86],
              [38, 86],
              [16, 60],
              [24, 27],
            ].map(([cx, cy], index) => (
              <circle
                key={index}
                cx={cx}
                cy={cy}
                r="5"
                fill="var(--wa-surface)"
                stroke="currentColor"
                strokeWidth="2"
              />
            ))}
          </svg>
          <ShieldCheck />
        </div>
        <div className="wa-start-flow-label">
          <span>02</span> Assess 7 pillars
        </div>
        <p>Posture & evidence gaps</p>
      </div>
      <ArrowRight className="wa-start-flow-arrow" aria-hidden="true" />
      <div className="wa-start-flow-step">
        <div className="wa-start-flow-art wa-start-report" aria-hidden="true">
          <div>
            <FileCheck2 />
            <i />
            <i />
            <span>
              <ListChecks />
              <i />
            </span>
          </div>
        </div>
        <div className="wa-start-flow-label">
          <span>03</span> Plan improvements
        </div>
        <p>Actions with owners</p>
      </div>
      <figcaption className="sr-only">
        Collect workspace evidence, assess seven architecture pillars, then plan improvements with owners.
      </figcaption>
    </figure>
  );
}
