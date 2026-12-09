import { Link, useLocation } from 'react-router';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@databricks/appkit-ui/react';
import { ChevronDown, FileText, HelpCircle, LayoutDashboard, Settings2 } from 'lucide-react';
import { useAssessment } from '../../api/assessment-context';
import { canonicalCustomerPath, PRIMARY_TASKS, UTILITIES, taskFor } from './nav';

/** Persistent orientation; contextual views keep the complete existing route directory reachable. */
export function Chrome() {
  const { pathname } = useLocation();
  const path = canonicalCustomerPath(pathname);
  const current = taskFor(pathname);
  const { selected } = useAssessment();
  const onReport = path === '/report' || path.startsWith('/report/');

  return (
    <aside className="wa-chrome" aria-label="Workspace sidebar">
      <Link to="/overview" className="wa-chrome-brand" aria-label="Well-Architected — Overview">
        <img src="/brand/databricks-mark.svg" alt="" width="28" height="32" />
        <span>
          <strong>Well-Architected</strong>
          <small>Databricks</small>
        </span>
      </Link>
      <Link to="/definitions" className="wa-sidebar-assessment">
        <span className="wa-sidebar-avatar" aria-hidden>
          {selected?.name.slice(0, 1).toUpperCase() ?? 'W'}
        </span>
        <span>
          <strong>{selected?.name ?? 'Your workspace'}</strong>
          <small>{selected == null ? 'Choose an assessment' : 'Saved assessment'}</small>
        </span>
        <ChevronDown aria-hidden className="h-3.5 w-3.5" />
      </Link>
      <p className="wa-sidebar-label">Workspace</p>
      <nav id="navigation" tabIndex={-1} className="wa-chrome-scroll" aria-label="Customer tasks">
        <Link to="/overview" className="wa-task-link" aria-current={path === '/overview' ? 'page' : undefined}>
          <LayoutDashboard aria-hidden className="h-4 w-4" />
          Overview
        </Link>
        {PRIMARY_TASKS.map((task) => (
          <div key={task.label}>
            <Link
              to={task.to}
              className="wa-task-link"
              aria-current={
                !onReport && current?.label === task.label ? (path === task.to ? 'page' : 'location') : undefined
              }
            >
              <task.icon aria-hidden className="h-4 w-4" />
              {task.label === 'Investigate' ? 'Findings' : task.label}
            </Link>
            {!onReport && current?.label === task.label && task.items.length > 1 && (
              <div className="wa-sidebar-views" aria-label={`${task.label} views`}>
                {task.items
                  .filter((item) => item.to !== task.to)
                  .map((item) => (
                    <Link key={item.to} to={item.to} aria-current={ownedBy(item.to, path) ? 'page' : undefined}>
                      {item.label}
                    </Link>
                  ))}
              </div>
            )}
          </div>
        ))}
        <Link to="/report" className="wa-task-link" aria-current={onReport ? 'page' : undefined}>
          <FileText aria-hidden className="h-4 w-4" />
          Report
        </Link>
      </nav>
      <div className="wa-chrome-foot">
        <Link to="/methodology" className="wa-task-link" aria-current={path === '/methodology' ? 'page' : undefined}>
          <FileText aria-hidden className="h-4 w-4" />
          Methodology
        </Link>
        <Link to="/start" className="wa-task-link">
          <HelpCircle aria-hidden className="h-4 w-4" />
          Help & documentation
        </Link>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="wa-task-link" aria-label="Open utilities">
              <Settings2 aria-hidden className="h-4 w-4" />
              Settings & tools
              <ChevronDown aria-hidden className="ml-auto h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="right" className="w-80">
            <DropdownMenuLabel>Methodology, configuration and operational records</DropdownMenuLabel>
            {UTILITIES.map((item) => (
              <DropdownMenuItem key={item.to} asChild>
                <Link to={item.to} aria-current={ownedBy(item.to, path) ? 'page' : undefined}>
                  <item.icon aria-hidden />
                  <span>
                    <span className="block font-medium">{item.label}</span>
                    <span className="wa-caption">{item.hint}</span>
                  </span>
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <p className="wa-sidebar-signature">
          Well-Architected Framework<span>Seven pillars. One clear direction.</span>
        </p>
      </div>
    </aside>
  );
}

function ownedBy(to: string, pathname: string): boolean {
  return to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
}
