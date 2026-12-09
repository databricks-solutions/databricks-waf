import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { loadCatalogue } from '../catalogue/catalogue.js';
import { resolveControl } from '../resolve/resolver.js';
import { buildRegistry } from '../resolve/resolvers/index.js';
import { scoreFindings } from '../score/score.js';
import { CollectionScheduler } from '../scan/scheduler.js';
import { PUBLIC_METHODOLOGY } from '../methodology/identity.js';
import type { Scan } from '../scan/scan.js';
import { sealPdf } from './pdf.js';

const catalogue = loadCatalogue();
const registry = buildRegistry();
function scan(): Scan {
  const findings = catalogue.controls.map((c) => resolveControl(c, new Map(), registry.get(c.id)));
  return {
    id: 'synthetic-run',
    state: 'complete',
    startedAt: new Date('2026-12-08T01:00:00Z'),
    finishedAt: new Date('2026-12-08T01:01:00Z'),
    stamp: {
      catalogueVersion: catalogue.version.version,
      catalogueFingerprint: catalogue.version.fingerprint,
      publicMethodology: PUBLIC_METHODOLOGY,
      actor: 'synthetic@example.test',
      executionMode: 'on-behalf-of-user',
      scope: { description: 'Synthetic test estate' },
      lookbackDays: 30,
    },
    findings,
    score: scoreFindings(findings),
    signals: [],
    measurement: [],
    spend: [],
    estate: { assessed: [], excluded: [] },
    footprint: new CollectionScheduler().footprint(),
  };
}
function expectBodyOnEveryPage(bytes: Buffer) {
  // A footer below the page margin once created extra pages holding only page numbers.
  // Inspect each decoded content stream: every page needs body text beyond header and footer.
  const contents = [...bytes.toString('latin1').matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/gu)]
    .map((match) => {
      try {
        return inflateSync(Buffer.from(match[1], 'latin1')).toString('latin1');
      } catch {
        return '';
      }
    })
    .filter((stream) => stream.includes('BT'));
  expect(contents.length).toBeGreaterThan(3);
  expect(contents.every((stream) => (stream.match(/\bBT\b/gu) ?? []).length > 4)).toBe(true);
}

describe('customer PDF artefact', () => {
  it('creates deterministic, self-contained PDF bytes and a digest over the exact file', async () => {
    const subject = scan();
    const first = await sealPdf({ scan: subject, catalogue, resultId: 'result-1' });
    const repeated = await sealPdf({ scan: subject, catalogue, resultId: 'result-1' });
    expect(first.bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(first.contentType).toBe('application/pdf');
    expect(first.name).toBe('waf-report-2026-12-08-result-1.pdf');
    expect(first.digest).toBe(`sha256:${createHash('sha256').update(first.bytes).digest('hex')}`);
    expect(first.bytes).toEqual(repeated.bytes);
    expect(first.bytes.length).toBeGreaterThan(20_000);
    expect(first.bytes.toString('latin1')).toContain('/FontFile2');
    expect(first.bytes.toString('latin1')).not.toContain('/JavaScript');
    expectBodyOnEveryPage(first.bytes);
  });
  it('changes the file when the result identity or recorded score changes', async () => {
    const subject = scan();
    const first = await sealPdf({ scan: subject, catalogue, resultId: 'result-1' });
    const other = await sealPdf({
      scan: { ...subject, score: { ...subject.score, overall: 88.8 } },
      catalogue,
      resultId: 'result-2',
    });
    expect(other.digest).not.toBe(first.digest);
  });
  it('renders a sparse result with long Unicode fields and recorded governance decisions', async () => {
    const subject = scan();
    const sparse = {
      ...subject,
      findings: [],
      score: scoreFindings([]),
      stamp: {
        ...subject.stamp,
        definition: {
          id: 'definition',
          version: 1,
          fingerprint: 'synthetic',
          name: 'Équipe – customer assessment '.repeat(30),
        },
      },
    };
    const first = await sealPdf({ scan: sparse, catalogue, resultId: 'result/sparse' });
    const governed = await sealPdf({
      scan: sparse,
      catalogue,
      resultId: 'result/sparse',
      decisions: [
        {
          decision: {
            id: 'decision',
            controlId: 'SCP-04-02',
            disposition: 'reopened',
            reason: 'A recorded customer decision with café and München in the text.',
            decidedAt: subject.finishedAt,
            decidedBy: 'synthetic@example.test',
          },
          standing: 'withdrawn',
        },
      ],
    });
    expectBodyOnEveryPage(first.bytes);
    expectBodyOnEveryPage(governed.bytes);
    expect(governed.bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(governed.digest).not.toBe(first.digest);
    expect(governed.name).toBe('waf-report-2026-12-08-result_sparse.pdf');
  });
});
