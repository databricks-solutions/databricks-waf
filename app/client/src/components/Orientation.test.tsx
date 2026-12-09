import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { Orientation } from './Orientation';
import { CHAPTERS, LIMITS, WORDS } from './orientation-language';
function html(at = '/start') {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[at]}>
      <Orientation />
    </MemoryRouter>
  );
}
describe('Start reference disclosure', () => {
  it('keeps the reference closed until requested', () => {
    expect(html()).not.toMatch(/<details[^>]*open/);
    expect((html().match(/<summary>/g) ?? []).length).toBe(3);
  });
  it('preserves every limitation, step and glossary definition', () => {
    for (const limit of LIMITS.points) expect(html()).toContain(limit.claim);
    for (const chapter of CHAPTERS) expect(html()).toContain(chapter.title);
    expect((html().match(/<dt>/g) ?? []).length).toBe(WORDS.length);
    expect((html().match(/<dd>/g) ?? []).length).toBe(WORDS.length);
  });
  it('opens the glossary and explanation directly from shared links', () => {
    expect(html('/start#glossary')).toContain('<details id="glossary" open="">');
    expect(html('/start#how-it-works')).toContain('<details id="how-it-works" open="">');
  });
});
