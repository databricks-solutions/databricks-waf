import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { StartView, type StartViewProps } from './StartPage';
const props: StartViewProps = {
  assessments: [],
  standings: new Map(),
  pillars: [],
  running: false,
  starter: { start: vi.fn(), run: vi.fn(), working: false, dismiss: vi.fn() },

  onExit: vi.fn(),
};
function html(over: Partial<StartViewProps> = {}) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <StartView {...props} {...over} />
    </MemoryRouter>
  );
}
describe('the concise visual Start page', () => {
  it('keeps the first decision short and the reference available on request', () => {
    const visible = html()
      .replace(/<details\b[\s\S]*?<\/details>/g, '')
      .replace(/<svg\b[\s\S]*?<\/svg>/g, '')
      .replace(/<[^>]*>/g, ' ');
    expect(visible.trim().split(/\s+/).length).toBeLessThan(190);
    expect((html().match(/<h1[ >]/g) ?? []).length).toBe(1);
    expect(html()).toContain('Start guided assessment');
    expect(html()).toContain('Start automated assessment');
    expect(html()).not.toContain('What you get');
  });
  it('explains the workflow without fabricating a score', () => {
    const markup = html();
    expect(markup).toContain('aria-label="Assessment workflow"');
    expect(markup).toContain('Collect evidence');
    expect(markup).toContain('Assess 7 pillars');
    expect(markup).toContain('Plan improvements');
    expect(markup).not.toMatch(/\d+%/);
    expect(markup).toContain('stay unmeasured');
  });
  it('disables both starts and explains a known permission refusal', () => {
    const markup = html({ blocked: 'Contact the assessment owner for access.' });
    expect(markup).toContain('Contact the assessment owner for access.');
    expect((markup.match(/aria-disabled="true"/g) ?? []).length).toBe(2);
  });
  it('offers existing guided work without starting its collection again', () => {
    const markup = html({
      assessments: [
        {
          id: 'saved-guided',
          name: 'Platform review',
          journey: 'guided',
          scope: 'All visible',
          definedAt: '2026-12-01T00:00:00Z',
        },
      ],
      standings: new Map([
        ['saved-guided', { kind: 'unpublished', runId: 'run-saved', lastRunAt: '2026-12-01T00:00:00Z' }],
      ]),
    });
    expect(markup).toContain('Platform review');
    expect(markup).toContain('/answers/walk?definitionId=saved-guided');
    expect(markup).toContain('Open questions');
  });
});
