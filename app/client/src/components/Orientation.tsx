// Reference stays available at stable anchors without competing with the start decision.
import { BookOpen, CircleHelp, ShieldCheck } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { CHAPTERS, FRAMEWORK_URL, LIMITS, STANDING, WORDS } from './orientation-language';

export const HOW_IT_WORKS_ID = 'how-it-works';
export const GLOSSARY_ID = 'glossary';
export interface OrientationProps {
  readonly onward?: React.ReactNode;
}

export function Orientation({ onward }: OrientationProps) {
  const { hash } = useLocation();
  return (
    <div className="wa-start-help">
      {onward}
      <details id={HOW_IT_WORKS_ID} open={hash === '#how-it-works' || undefined}>
        <summary>
          <CircleHelp aria-hidden="true" />
          How it works & how to read results
        </summary>
        <div className="wa-start-help-body">
          <ol className="wa-start-chapters">
            {CHAPTERS.map((chapter) => (
              <li key={chapter.id}>
                <strong>{chapter.title}</strong>
                <p>{chapter.detail}</p>
              </li>
            ))}
          </ol>
          <h3>{STANDING.heading}</h3>
          <ul>
            {STANDING.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      </details>
      <details>
        <summary>
          <ShieldCheck aria-hidden="true" />
          What this assessment covers
        </summary>
        <div className="wa-start-help-body">
          <ul>
            {LIMITS.points.map((limit) => (
              <li key={limit.claim}>
                <strong>{limit.claim}</strong>
                <p>{limit.detail}</p>
              </li>
            ))}
          </ul>
        </div>
      </details>
      <details id={GLOSSARY_ID} open={hash === '#glossary' || undefined}>
        <summary>
          <BookOpen aria-hidden="true" />
          Terms & definitions
        </summary>
        <div className="wa-start-help-body">
          <dl>
            {WORDS.map((word) => (
              <div key={word.term}>
                <dt>{word.at != null ? <Link to={word.at}>{word.term}</Link> : word.term}</dt>
                <dd>{word.meaning}</dd>
              </div>
            ))}
          </dl>
          <a href={FRAMEWORK_URL} target="_blank" rel="noreferrer">
            Read the Databricks framework
          </a>
        </div>
      </details>
    </div>
  );
}
