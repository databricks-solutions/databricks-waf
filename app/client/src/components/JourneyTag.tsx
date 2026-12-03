// The journey an assessment runs, as a quiet tag beside its name.
//
// A category, not a status, so it carries no colour of its own: the outline badge and the word.
// The customer names are the product's: Automated and Guided.

import { JOURNEY_LABEL } from './journey-words';
import type { AssessmentJourney } from '../api/types';

export function JourneyTag({ journey }: { readonly journey: AssessmentJourney }) {
  return (
    <span className="wa-badge">
      <span className="sr-only">Journey: </span>
      {JOURNEY_LABEL[journey]}
    </span>
  );
}
