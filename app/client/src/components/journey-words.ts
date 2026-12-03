// The two journeys in the customer's words, for every surface that names one.
//
// Kept apart from JourneyTag so a component file exports only components.

import type { AssessmentJourney } from '../api/types';

export const JOURNEY_LABEL: Readonly<Record<AssessmentJourney, string>> = {
  automated: 'Automated',
  guided: 'Guided',
};
