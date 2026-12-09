import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight, CalendarDays, Columns3, List, Search, UserRound } from 'lucide-react';
import type { ActionState, ImprovementAction } from '../api/types';
import { PRIORITY_LABEL, STATE_ICON, STATE_LABEL, STATE_TONE } from '../pages/improve-language';
import { Surface } from './system/Surface';
import { Badge } from './ui/StatusBadge';

const LANES: readonly { label: string; hint: string; states: readonly ActionState[] }[] = [
  { label: 'Planned', hint: 'Agreed work and drafts', states: ['draft', 'planned'] },
  { label: 'In progress', hint: 'Active work and blockers', states: ['in-progress', 'blocked'] },
  {
    label: 'Waiting on evidence',
    hint: 'A later assessment or advisory verifies the claim',
    states: ['ready-for-validation'],
  },
  { label: 'Verified', hint: 'Later evidence verified the claim', states: ['verified'] },
];

/** A read-only projection of the existing action lifecycle. State changes stay in the action record. */
export function ImprovementBoard({ actions }: { readonly actions: readonly ImprovementAction[] }) {
  const [view, setView] = useState<'board' | 'list'>('board');
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const words = query.trim().toLowerCase();
    return actions.filter((action) =>
      `${action.outcome} ${action.owner} ${action.controlIds.join(' ')}`.toLowerCase().includes(words)
    );
  }, [actions, query]);
  const cancelled = filtered.filter((action) => action.state === 'cancelled');
  const contradicted = actions.filter((action) => action.agreement === 'contradicted');
  return (
    <Surface
      tone="plain"
      title="From finding to verified change"
      description="Owners complete the work. Later evidence verifies the result. Planning never changes the score."
      action={
        <div className="wa-view-switch" role="group" aria-label="Action view">
          <button type="button" aria-pressed={view === 'board'} onClick={() => setView('board')}>
            <Columns3 aria-hidden className="h-4 w-4" />
            Board
          </button>
          <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>
            <List aria-hidden className="h-4 w-4" />
            List
          </button>
        </div>
      }
    >
      {contradicted.length > 0 && (
        <p role="status" className="wa-board-warning">
          The latest evidence still contradicts {contradicted.length} {contradicted.length === 1 ? 'action' : 'actions'}
          . Open the flagged records to review the reading.
        </p>
      )}
      <label className="wa-board-search">
        <Search aria-hidden className="h-4 w-4" />
        <span className="sr-only">Filter actions by outcome, owner or requirement</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter by action, owner or requirement…"
        />
      </label>
      <div className="wa-improvement-board" data-view={view}>
        {LANES.map((lane) => {
          const cards = filtered.filter((action) => lane.states.includes(action.state));
          return (
            <section
              className="wa-board-lane"
              data-stage={lane.states[0]}
              key={lane.label}
              aria-label={`${lane.label} actions`}
            >
              <header>
                <h3>
                  {lane.label}
                  <span>{cards.length}</span>
                </h3>
                <p>{lane.hint}</p>
              </header>
              <div className="wa-board-cards">
                {cards.length === 0 ? (
                  <p className="wa-board-empty">{query ? 'No matching actions' : 'No actions in this stage'}</p>
                ) : (
                  cards.map((action) => <ActionCard key={action.id} action={action} />)
                )}
              </div>
            </section>
          );
        })}
      </div>
      {cancelled.length > 0 && (
        <details className="wa-board-cancelled">
          <summary>
            {cancelled.length} cancelled {cancelled.length === 1 ? 'action' : 'actions'}
          </summary>
          <div className="wa-board-cards">
            {cancelled.map((action) => (
              <ActionCard key={action.id} action={action} />
            ))}
          </div>
        </details>
      )}
    </Surface>
  );
}

function ActionCard({ action }: { readonly action: ImprovementAction }) {
  return (
    <Link
      className="wa-action-card"
      to={`/improvements/${encodeURIComponent(action.planId)}?action=${encodeURIComponent(action.id)}`}
    >
      <div className="wa-action-card-top">
        <span>{PRIORITY_LABEL[action.priority]}</span>
        <ArrowUpRight aria-hidden className="h-4 w-4" />
      </div>
      <h4>{action.outcome}</h4>
      <p className="wa-action-card-requirements">
        {action.controlIds.length === 0 ? 'Specialist opportunity' : action.controlIds.join(' · ')}
      </p>
      <Badge tone={STATE_TONE[action.state]} Icon={STATE_ICON[action.state]}>
        {action.state === 'ready-for-validation' && action.controlIds.length === 0
          ? 'Waiting on an advisory'
          : STATE_LABEL[action.state]}
      </Badge>
      {action.agreement === 'contradicted' && (
        <p className="wa-action-card-contradicted">Latest evidence still fails</p>
      )}
      <div className="wa-action-card-foot">
        <span>
          <UserRound aria-hidden className="h-3.5 w-3.5" />
          {action.owner || 'Owner not assigned'}
        </span>
        <span>
          <CalendarDays aria-hidden className="h-3.5 w-3.5" />
          {action.due == null
            ? 'No due date'
            : new Date(action.due).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })}
          {action.lateness === 'overdue' ? ' · Overdue' : ''}
        </span>
      </div>
    </Link>
  );
}
