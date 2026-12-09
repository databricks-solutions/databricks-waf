# Light and Dark Liquid Glass

The approved 4 December 2026 redesign gives platform owners one persistent workspace for assessment,
evidence, improvement work and reports. The [customer design system](customer-design-system.md)
remains the product and visual authority.

## Research applied

| Source                                                                                                                                                                                                                                                         | Application                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Apple: Meet Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/) and [Materials](https://developer.apple.com/design/human-interface-guidelines/materials)                                                                                     | Float translucent navigation above the canvas; keep evidence and reading surfaces opaque. Provide opaque and reduced-transparency fallbacks.                            |
| [Linear: Redesigning the UI](https://linear.app/now/how-we-redesigned-the-linear-ui)                                                                                                                                                                           | Keep a stable shell, consistent alignment and contextual secondary destinations.                                                                                        |
| [Stripe: Accessible color systems](https://stripe.com/blog/accessible-color-systems)                                                                                                                                                                           | Share semantic tokens across both themes and evaluate foregrounds against their actual surfaces.                                                                        |
| [Nielsen Norman Group: Progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/)                                                                                                                                                       | Lead with the finding and next action; organize evidence, guidance and work history into labelled tabs.                                                                 |
| WCAG 2.2: [contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [focus](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html), [targets](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) | Preserve labelled controls, visible keyboard focus, readable semantic colors and usable compact actions. These checks do not constitute a complete accessibility audit. |

## Implementation

- The floating sidebar preserves every existing destination. The toolbar combines a read-only
  assessment selector, search and Light/Dark/System controls. Theme preference applies before first
  paint and persists across reloads; arrow keys, Home and End operate the theme group.
- Warm off-white and charcoal-blue canvases use local DM Sans fonts, the official Databricks mark
  and a restrained Lava accent. Shared `--wa-*` tokens bridge existing components and AppKit.
- Blue actions and measured evidence, teal human answers, and violet imports give both themes distinct
  colour cues. Stronger neutral borders separate surfaces; thicker chart marks, distinct score-band
  fills, numbered workflow colours and labelled board-stage accents improve scanning. Unknowns retain
  their neutral hatch, and the print palette explicitly resets all evidence colours.
- Contrast tests require at least 4.5:1 for evidence labels on their tinted surfaces and information
  badges, and 3:1 for chart marks against their tracks. Score-band colours use unrounded values.
- Overview puts measured posture, assessed coverage and confidence together, followed by priority
  work, evidence composition, seven pillars, next actions and measurement gaps. Evidence composition
  counts distinct scored requirements; unanswered catalogue entries retain their separate denominator.
- Findings preserve the requirement identity, exact affected resources and primary action above
  Evidence, Guidance and History & work tabs. Inactive panels retain local drafts. The report renders
  all sections directly and uses the separate print palette.
- Improvement work supports Board/List and action/owner/requirement filtering. Draft and Blocked
  retain their explicit states; cancelled work remains accessible. Completion claims wait for a later
  assessment or advisory, and contradicted evidence remains visible even on historically verified
  actions. Due dates preserve the calendar day chosen in the action form across time zones.

- Start leads with a conceptual evidence → seven pillars → improvement plan diagram. Compact Guided
  and Automated cards keep the first decision short, while the comparison and reference material use
  expandable disclosures with stable help anchors. The shell hides result-only controls on Start.
- Guided/Automated compatibility preserves stored journey choices, default Guided behavior for legacy
  definitions, and the journey of frozen reports. Automated assessments reject human answers;
  switching to Automated refuses when current answers still count or the answer store cannot be read.

The redesign changes presentation and navigation. It preserves scoring, methodology, authorization,
evidence-sharing, lifecycle mutations and published-result immutability. It introduces no dependency,
resource, OAuth-scope or database migration changes.

## Review and verification

The development-only `/preview/acceptance?run=all` page exercises 34 customer states at 1512×845,
1280×800, 860×900 and 375×812, in both Light and Dark: 272 renders. It checks overflow, clipped
headings/actions, header overlap, task selection, preview isolation, empty-state continuation,
theme application and compact search naming. Tablet and phone are additional layout checks;
desktop and laptop remain the supported product scope.

Interaction review covers theme switching and keyboard selection, persistence after navigation and
reload, search-to-page navigation, assessment-menu access, finding tabs, and improvement Board/List
and filters. Unit tests cover print completeness and tab associations, contradicted verification and
empty board stages. Repository verification covers catalogue, scoring, read-only collection,
authorization/audit guards, types, lint, tests and generated-bundle freshness.

The screenshots below show synthetic development fixtures, never customer results. Fixture guidance
stays separate from live catalogue reads.

| Screen       | Light                                         | Dark                                         |
| ------------ | --------------------------------------------- | -------------------------------------------- |
| Start        | [Screenshot](liquid-glass/start-light.png)    | [Screenshot](liquid-glass/start-dark.png)    |
| Overview     | [Screenshot](liquid-glass/overview-light.png) | [Screenshot](liquid-glass/overview-dark.png) |
| Findings     | [Screenshot](liquid-glass/findings-light.png) | [Screenshot](liquid-glass/findings-dark.png) |
| Improvements | [Screenshot](liquid-glass/improve-light.png)  | [Screenshot](liquid-glass/improve-dark.png)  |
