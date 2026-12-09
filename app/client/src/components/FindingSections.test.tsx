import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FindingSections } from './FindingSections';

describe('requirement reading modes', () => {
  const content = {
    evidence: <p>Recorded observation</p>,
    guidance: <p>Implementation criteria</p>,
    history: <p>Attribution and work</p>,
  };
  it('keeps all evidence, guidance and history in a complete printable document', () => {
    const html = renderToStaticMarkup(<FindingSections {...content} printed />);
    expect(html).toContain('Recorded observation');
    expect(html).toContain('Implementation criteria');
    expect(html).toContain('Attribution and work');
    expect(html).not.toContain('role="tab');
  });
  it('opens Evidence and associates every screen panel with a named tab', () => {
    const html = renderToStaticMarkup(<FindingSections {...content} printed={false} />);
    expect(html).toContain('aria-label="Requirement detail"');
    expect(html.match(/role="tabpanel"/g)).toHaveLength(3);
    expect(html).toMatch(/data-state="active"[^>]*value="evidence"|data-state="active"[^>]*id="[^"]*trigger-evidence/);
    expect(html).toContain('Implementation criteria');
  });
});
