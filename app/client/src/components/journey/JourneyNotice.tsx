// Why a start did not happen, and the one thing to do about it.
//
// An alert rather than a dialog, placed where the button was pressed, and it does not take focus: the
// person is still where they were, and the alert role announces it without moving them. Each failure
// offers the action that resolves it and no other — following the run that is already going, trying
// the run again for an assessment that was saved, or opening the list where a saved one can be run —
// because a notice with four buttons is a notice nobody reads.

import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router';
import type { JourneyAttempt } from '../../api/journey';
import { describeFailure, type JourneyFailure } from './journey-language';

export interface JourneyNoticeProps {
  readonly failure: JourneyFailure;
  readonly attempt?: JourneyAttempt;
  readonly onDismiss: () => void;
  /** Runs the assessment the failed start saved, for a run that was refused after the create. */
  readonly onRetry?: (attempt: JourneyAttempt & { readonly definitionId: string }) => void;
  /** Where to follow a run that was already in progress. */
  readonly followTo?: string;
}

export function JourneyNotice({ failure, attempt, onDismiss, onRetry, followTo = '/overview' }: JourneyNoticeProps) {
  const copy = describeFailure(failure);
  const saved =
    failure.kind === 'refused' || failure.kind === 'unlisted' ? failure.definitionId : attempt?.definitionId;

  return (
    <div className="wa-notice-warning flex items-start gap-3" role="alert" data-failure={failure.kind}>
      <AlertTriangle aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-wa-warning" />
      <div className="flex min-w-0 flex-col gap-2">
        <p className="font-semibold text-wa-text">{copy.title}</p>
        {copy.detail != null && <p className="text-wa-text-secondary">{copy.detail}</p>}
        <div className="flex flex-wrap items-center gap-3">
          {failure.kind === 'busy' && (
            <Link className="wa-customer-secondary-action" to={followTo}>
              Follow the run
            </Link>
          )}
          {failure.kind === 'refused' && onRetry != null && attempt != null && saved != null && (
            <button
              type="button"
              className="wa-customer-secondary-action"
              onClick={() => onRetry({ ...attempt, definitionId: saved })}
            >
              Try the run again
            </button>
          )}
          {(failure.kind === 'refused' || failure.kind === 'unlisted') && (
            <Link className="wa-customer-tertiary-action" to="/definitions">
              Open Assessments
            </Link>
          )}
          <button type="button" className="wa-customer-tertiary-action" onClick={onDismiss}>
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
