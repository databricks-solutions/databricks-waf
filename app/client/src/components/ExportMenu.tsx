// Downloads always name the immutable result in view and retain its assessment scope.
import { Braces, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { Link } from 'react-router';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@databricks/appkit-ui/react';
import { useAssessmentId, withAssessment } from '../api/assessment-id';

export interface ExportMenuProps {
  readonly resultId?: string;
  readonly runId?: string;
  readonly reportTo?: string;
}

export function ExportMenu({ resultId, runId, reportTo = '/report' }: ExportMenuProps) {
  const definitionId = useAssessmentId();
  const href = (path: string): string => withAssessment(path, definitionId ?? null) ?? path;
  if (resultId == null) return null;
  const result = `/api/results/${encodeURIComponent(resultId)}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="wa-button-secondary">
          <Download aria-hidden className="h-3.5 w-3.5" />
          Export
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-2rem)]">
        <DropdownMenuLabel>Customer report</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <a href={href(`${result}/export.pdf`)} download>
            <FileText aria-hidden className="h-4 w-4 shrink-0" />
            <span>
              <span className="block">Download PDF</span>
              <span className="wa-caption text-wa-text-secondary">Summary, findings and full register</span>
            </span>
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to={reportTo}>Open printable report</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Complete data</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <a href={href(`${result}/export.csv`)} download>
            <FileSpreadsheet aria-hidden className="h-4 w-4 shrink-0" />
            Spreadsheet (CSV)
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={href(`${result}/export.json`)} download>
            <Braces aria-hidden className="h-4 w-4 shrink-0" />
            Structured data (JSON)
          </a>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>For a recipient</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <a href={href(`${result}/export.csv?variant=executive`)} download>
            For leadership (CSV)
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={href(`${result}/export.csv?variant=improvement`)} download>
            Improvement worklist (CSV)
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={href(`${result}/export.json?variant=audit`)} download>
            Audit evidence (JSON)
          </a>
        </DropdownMenuItem>
        {runId != null && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to={href(`/history/${encodeURIComponent(runId)}?view=cost`)}>All data files and checksums</Link>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
