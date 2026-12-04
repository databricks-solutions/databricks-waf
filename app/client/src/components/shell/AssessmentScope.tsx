import { Link, useNavigate, useSearchParams } from 'react-router';
import { Check, ChevronDown, Layers } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@databricks/appkit-ui/react';
import { useAssessment } from '../../api/assessment-context';
import { assessmentOverviewPath } from '../../assessment-continuation';

/** Selecting a scope reads that assessment; it never starts a collection. */
export function AssessmentScope() {
  const { choices, selected, scanning, setChosen } = useAssessment();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  function choose(id: string | null) {
    setChosen(id == null ? { kind: 'none' } : { kind: 'one', id });
    if (params.has('definitionId')) void navigate(assessmentOverviewPath(id));
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="wa-scope-trigger"
          disabled={scanning}
          aria-label={`Assessment scope: ${selected?.name ?? 'No saved assessment'}`}
        >
          <Layers aria-hidden className="h-4 w-4 shrink-0" />
          <span>{selected?.name ?? 'Choose assessment'}</span>
          <ChevronDown aria-hidden className="h-3.5 w-3.5 shrink-0" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-80">
        <DropdownMenuLabel>Assessment scope</DropdownMenuLabel>
        {choices.map((choice) => (
          <DropdownMenuItem key={choice.id} onSelect={() => choose(choice.id)}>
            <Check aria-hidden className={selected?.id === choice.id ? 'h-4 w-4' : 'invisible h-4 w-4'} />
            <span className="min-w-0">
              <strong className="block truncate">{choice.name}</strong>
              <span className="wa-caption">{choice.scope}</span>
            </span>
          </DropdownMenuItem>
        ))}
        {choices.length > 0 && (
          <DropdownMenuItem onSelect={() => choose(null)}>Without a saved assessment</DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link to="/definitions/setup">Prepare a new assessment</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
