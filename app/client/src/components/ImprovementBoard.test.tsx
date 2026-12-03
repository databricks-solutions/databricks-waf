import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { improvementPreviewAction } from '../system/customer-preview-fixtures';
import { ImprovementBoard } from './ImprovementBoard';

it('keeps a historically verified action visibly contradicted by later evidence', () => {
  const fixture = improvementPreviewAction('complete');
  if (fixture == null) throw new Error('Expected a preview action');
  const router = createMemoryRouter([
    {
      path: '*',
      element: <ImprovementBoard actions={[{ ...fixture, state: 'verified', agreement: 'contradicted' }]} />,
    },
  ]);
  const html = renderToStaticMarkup(<RouterProvider router={router} />);
  expect(html).toContain('Latest evidence still fails');
  expect(html).toContain('latest evidence still contradicts 1 action');
  expect(html).toContain('Verified');
  expect(html).toContain(`?action=${fixture.id}`);
  expect(html).toContain('Later evidence verifies the result');
});

it('keeps the calendar due date a person chose east of UTC', () => {
  vi.stubEnv('TZ', 'Australia/Brisbane');
  try {
    const fixture = improvementPreviewAction('complete');
    if (fixture == null) throw new Error('Expected a preview action');
    const router = createMemoryRouter([
      { path: '*', element: <ImprovementBoard actions={[{ ...fixture, due: '2026-09-15T23:59:59.999Z' }]} /> },
    ]);
    const html = renderToStaticMarkup(<RouterProvider router={router} />);
    const chosenDay = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
      new Date('2026-09-15T00:00:00.000Z')
    );
    expect(html).toContain(chosenDay);
  } finally {
    vi.unstubAllEnvs();
  }
});

it('waits for an advisory when specialist work names no assessment requirement', () => {
  const fixture = improvementPreviewAction('complete');
  if (fixture == null) throw new Error('Expected a preview action');
  const router = createMemoryRouter([
    {
      path: '*',
      element: <ImprovementBoard actions={[{ ...fixture, state: 'ready-for-validation', controlIds: [] }]} />,
    },
  ]);
  const html = renderToStaticMarkup(<RouterProvider router={router} />);
  expect(html).toContain('Waiting on evidence');
  expect(html).toContain('Waiting on an advisory');
  expect(html).not.toContain('Waiting on a run');
});

describe('the improvement board with no records', () => {
  it('shows the four lifecycle stages without inventing commitments', () => {
    const router = createMemoryRouter([{ path: '*', element: <ImprovementBoard actions={[]} /> }]);
    const html = renderToStaticMarkup(<RouterProvider router={router} />);
    expect(html.match(/No actions in this stage/g)).toHaveLength(4);
    expect(html).not.toContain('class="wa-action-card"');
  });
});
