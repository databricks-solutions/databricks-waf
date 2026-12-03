// The journey, chosen inside the setup.
//
// A radio group rather than a toggle or a select, because the two are a choice between named things with
// consequences, and the consequence is the part a reader needs before choosing: each option carries the
// one line saying what picking it changes, wired to the radio as its description so a screen reader
// hears it with the name. Native radios, so arrow keys move between the two the way the ARIA radio
// pattern asks, with nothing to re-implement.

import type { AssessmentJourney } from '../../api/types';
import { JOURNEY_COPY, JOURNEY_ORDER } from './journey-language';

export interface JourneyChoiceProps {
  /** What is chosen. The setup passes guided for a draft that has not chosen, because that is what it becomes. */
  readonly value: AssessmentJourney;
  readonly onChange: (journey: AssessmentJourney) => void;
  /** The radio group's name, unique on the page. */
  readonly name?: string;
}

export const JOURNEY_LEGEND = 'Journey';

export function JourneyChoice({ value, onChange, name = 'journey' }: JourneyChoiceProps) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="wa-label text-wa-text">{JOURNEY_LEGEND}</legend>
      <div className="grid gap-3 md:grid-cols-2">
        {JOURNEY_ORDER.map((journey) => {
          const copy = JOURNEY_COPY[journey];
          const id = `${name}-${journey}`;
          return (
            <label
              key={journey}
              htmlFor={id}
              className="wa-row flex items-start gap-3"
              data-selected={value === journey}
            >
              <input
                id={id}
                type="radio"
                className="mt-1 shrink-0"
                name={name}
                value={journey}
                checked={value === journey}
                aria-labelledby={`${id}-name`}
                aria-describedby={`${id}-consequence`}
                onChange={() => onChange(journey)}
              />
              <span className="flex min-w-0 flex-col gap-1">
                <span id={`${id}-name`} className="text-wa-text">
                  <span className="font-semibold">{copy.name}</span> <span>{copy.tagline}</span>
                </span>
                <span id={`${id}-consequence`} className="text-wa-text-secondary">
                  {copy.consequence}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
