// Customer PDF from the same projected, immutable result as the data exports.
// Native PDF layout avoids shipping a browser or calling an external rendering service.
import PDFDocument from 'pdfkit';
import { join } from 'node:path';
import { shippedConfigDirectory } from '../shipped-config.js';
import { fromBytes } from '../records/digest.js';
import { SEVERITY_WEIGHT } from '../score/score.js';
import { classOf } from '../resolve/evidence-class.js';
import type { Outcome } from '../resolve/finding.js';
import { coverageCell, type ExportOptions } from './document.js';

const INK = '#102535';
const MUTED = '#536474';
const LINE = '#DCE3E8';
const PAPER = '#F3F6F8';
const ACCENT = '#D64028';
const LABEL: Readonly<Record<Outcome, string>> = {
  pass: 'Met',
  partial: 'Partly met',
  fail: 'Unmet',
  unmeasurable: 'Unanswered',
  'not-applicable': 'Not applicable',
  'satisfied-by-architecture': 'Met by architecture',
};

/** Keep printable text literal; PDFKit encodes text rather than interpreting markup. */
function text(value: string): string {
  return Array.from(value)
    .filter((char) => char === '\n' || char === '\r' || char === '\t' || (char.codePointAt(0) ?? 0) >= 32)
    .join('');
}

export interface PdfOptions extends ExportOptions {
  readonly resultId: string;
}

export async function sealPdf({ scan, catalogue, finalisation, resultId, decisions }: PdfOptions) {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 80, right: 46, bottom: 62, left: 46 },
    bufferPages: true,
    info: {
      Title: text(`Well-Architected Assessment - ${scan.stamp.definition?.name ?? resultId}`),
      Author: 'Databricks Well-Architected Assessment',
      Subject: text(scan.stamp.scope.description),
      CreationDate: scan.finishedAt,
      ModDate: scan.finishedAt,
    },
  });
  const fonts = join(shippedConfigDirectory('pdf', import.meta.url), 'fonts');
  doc.registerFont('Report', join(fonts, 'NotoSans-Regular.ttf'));
  doc.registerFont('Report-Bold', join(fonts, 'NotoSans-Bold.ttf'));
  const buffers: Buffer[] = [];
  const complete = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);
  });
  const width = doc.page.width - 92;
  const bottom = () => doc.page.height - 62;
  const number = (value: number | undefined) => (value == null ? 'Not scored' : `${value.toFixed(1)} / 100`);
  const write = (value: string, size = 10, color = INK) => {
    doc
      .font('Report')
      .fontSize(size)
      .fillColor(color)
      .text(text(value), 46, doc.y, { width, lineGap: 3, paragraphGap: 7 });
  };
  const header = () => {
    doc.save();
    doc.rect(0, 0, doc.page.width, 6).fill(ACCENT);
    doc
      .font('Report-Bold')
      .fontSize(9)
      .fillColor(INK)
      .text('WELL-ARCHITECTED ASSESSMENT', 46, 29, { lineBreak: false });
    doc
      .font('Report')
      .fontSize(8)
      .fillColor(MUTED)
      .text('Customer report', 393, 29, { width: 156, align: 'right', lineBreak: false });
    doc
      .moveTo(46, 53)
      .lineTo(doc.page.width - 46, 53)
      .strokeColor(LINE)
      .lineWidth(0.5)
      .stroke();
    doc.restore();
    doc.y = 80;
  };
  doc.on('pageAdded', header);
  header();
  const ensure = (height: number) => {
    if (doc.y + height > bottom()) doc.addPage();
  };
  const heading = (title: string, subtitle?: string, fresh = false) => {
    if (fresh) doc.addPage();
    else ensure(90);
    doc.font('Report-Bold').fontSize(22).fillColor(INK).text(text(title), 46, doc.y, { width, paragraphGap: 8 });
    if (subtitle != null) write(subtitle, 10, MUTED);
    doc.y += 12;
  };
  const field = (label: string, value: string) => {
    ensure(46);
    doc.font('Report-Bold').fontSize(8).fillColor(MUTED).text(text(label.toUpperCase()), 46, doc.y, { width });
    doc.y += 4;
    write(value);
  };
  let tableHead: readonly string[] | undefined;
  const row = (cells: readonly string[], widths: readonly number[], shaded = false, bold = false) => {
    doc.font(bold ? 'Report-Bold' : 'Report').fontSize(8.5);
    const heights = cells.map((cell, i) => doc.heightOfString(text(cell), { width: widths[i] - 16, lineGap: 2 }));
    const height = Math.max(...heights) + 18;
    // An unusually long title must flow over pages rather than disappear below a table cell.
    if (height > bottom() - 80) {
      for (const cell of cells) write(cell);
      return;
    }
    if (doc.y + height > bottom()) {
      doc.addPage();
      if (tableHead != null && !bold) row(tableHead, widths, true, true);
    }
    const top = doc.y;
    let left = 46;
    if (shaded) doc.rect(left, top, width, height).fill(PAPER);
    for (const [i, cell] of cells.entries()) {
      doc
        .font(bold ? 'Report-Bold' : 'Report')
        .fontSize(8.5)
        .fillColor(INK)
        .text(text(cell), left + 8, top + 8, { width: widths[i] - 16, lineGap: 2 });
      left += widths[i];
    }
    doc
      .moveTo(46, top + height)
      .lineTo(46 + width, top + height)
      .strokeColor(LINE)
      .lineWidth(0.4)
      .stroke();
    doc.y = top + height;
  };
  const methodology = scan.stamp.publicMethodology;
  const method =
    methodology == null
      ? 'Pre-release methodology - release identity not recorded'
      : `Methodology Version ${methodology.publicVersion} - ${methodology.state.toUpperCase()}`;
  const coverage = scan.score.counts;
  const answered = coverage.pass + coverage.partial + coverage.fail + coverage['satisfied-by-architecture'];
  const applicable = scan.findings.length - coverage['not-applicable'];
  const share = applicable === 0 ? 'Not applicable' : `${Math.round((100 * answered) / applicable)}%`;
  const title = scan.stamp.definition?.name ?? 'Databricks estate';
  const heroTop = doc.y;
  // Names have no historical length bound. Keep the cover bounded and retain the full name in Scope.
  const oneLineTitle = text(title).replace(/\s+/gu, ' ').trim() || 'Databricks estate';
  let titlePrefix = oneLineTitle.slice(0, 140);
  const coverTitle = () => titlePrefix + (titlePrefix.length < oneLineTitle.length ? '…' : '');
  doc.font('Report-Bold').fontSize(30);
  while (doc.heightOfString(coverTitle(), { width: width - 40 }) > 112 && titlePrefix.length > 1)
    titlePrefix = titlePrefix.slice(0, -1);
  const lastSpace = titlePrefix.lastIndexOf(' ');
  if (titlePrefix.length < oneLineTitle.length && lastSpace > titlePrefix.length / 2)
    titlePrefix = titlePrefix.slice(0, lastSpace);
  const titleHeight = doc.heightOfString(coverTitle(), { width: width - 40 });
  const heroHeight = Math.max(166, titleHeight + 104);
  doc.rect(46, heroTop, width, heroHeight).fill(INK);
  doc
    .font('Report')
    .fontSize(9)
    .fillColor('#CBD7E1')
    .text('ASSESSMENT REPORT', 66, heroTop + 23, { width: width - 40 });
  doc
    .font('Report-Bold')
    .fontSize(30)
    .fillColor('#FFFFFF')
    .text(coverTitle(), 66, heroTop + 48, { width: width - 40 });
  doc
    .font('Report')
    .fontSize(10)
    .fillColor('#CBD7E1')
    .text(
      `Assessed ${scan.finishedAt.toISOString().slice(0, 10)}  |  ${scan.stamp.lookbackDays}-day requested window`,
      66,
      heroTop + heroHeight - 35,
      { width: width - 40 }
    );
  doc.y = heroTop + heroHeight + 20;
  const cardTop = doc.y;
  const cardWidth = (width - 20) / 3;
  for (const [i, [label, value]] of [
    ['MEASURED POSTURE', number(scan.score.overall)],
    ['EVIDENCE COVERAGE', share],
    ['UNMET ENTRIES', String(coverage.fail)],
  ].entries()) {
    const left = 46 + i * (cardWidth + 10);
    doc.rect(left, cardTop, cardWidth, 76).fill(PAPER);
    doc
      .font('Report')
      .fontSize(7.5)
      .fillColor(MUTED)
      .text(label, left + 12, cardTop + 14, { width: cardWidth - 24 });
    doc
      .font('Report-Bold')
      .fontSize(20)
      .fillColor(INK)
      .text(value, left + 12, cardTop + 34, { width: cardWidth - 24 });
  }
  doc.y = cardTop + 96;
  write(
    `${answered} of ${applicable} applicable catalogue entries have an outcome supported by evidence or an answer. ${coverage.unmeasurable} remain unanswered; ${coverage['not-applicable']} do not apply. Aliases can appear in more than one pillar and count once in the distinct total.`,
    10,
    MUTED
  );
  if (scan.score.range != null)
    write(
      `Possible score range: ${scan.score.range.low.toFixed(1)} to ${scan.score.range.high.toFixed(1)} / 100 within scored pillars.`,
      11
    );
  write(
    'The measured posture reflects answered requirements only. Pillars without scored evidence do not enter the overall score or its range. Read coverage and unscored pillars before drawing an estate-wide conclusion.',
    9,
    MUTED
  );
  write(method, 10, ACCENT);
  if (methodology?.state !== 'released')
    write(
      'Candidate or pre-release results do not represent an approved released standard. Compare runs only within a compatible methodology and assessment scope.',
      9,
      MUTED
    );
  write(
    'Posture is calculated by this application from published Databricks guidance. It is not an official Databricks score or certification.',
    9,
    MUTED
  );

  heading('Scope and assurance', 'Read the score alongside the scope, coverage and review status.', true);
  field('Assessment scope', scan.stamp.scope.description);
  field('Assessment identity', `${title}\nReport: ${resultId}\nSource run: ${scan.id}`);
  field(
    'Observation',
    `${scan.finishedAt.toISOString()}\nRead as ${scan.stamp.actorName ?? scan.stamp.actor} (${scan.stamp.executionMode}). Requested lookback: ${scan.stamp.lookbackDays} days; individual evidence may cover a different window.`
  );
  field(
    'Methodology',
    `${method}\nCatalogue revision ${scan.stamp.catalogueVersion}\n${methodology?.manifestDigest ?? 'Public methodology digest not recorded.'}`
  );
  field(
    'Evidence composition',
    `${scan.score.scoredControls} distinct requirements contribute to the score: ${scan.score.composition.observed} observed, ${scan.score.composition['admin-collected']} administrator-collected, ${scan.score.composition.attested} attested.`
  );
  field(
    'Review',
    finalisation == null
      ? 'Review status not recorded.'
      : `${finalisation.finalised ? 'Finalised' : 'Unfinished'}; ${finalisation.confirmed} of ${finalisation.expected} pillars confirmed; ${finalisation.skipped.length} skipped. Skipped pillars retain their evidence without human confirmation.`
  );
  if (scan.incompleteReason != null) field('Collection limitation', scan.incompleteReason);
  if (scan.findings.some((f) => f.coverage.mode === 'sampled'))
    field(
      'Sampled evidence',
      'Some findings cover a sample or a limited window. Consult the evidence attached to each requirement before treating it as estate-wide.'
    );
  if (scan.score.exposure != null) {
    field(
      'Applicability decisions',
      `${scan.score.exposure.excluded.length} exclusions; ${scan.score.exposure.lapsed.length} decisions did not apply to this reading. The JSON export carries their full reasons and ownership.`
    );
  }

  heading(
    'Posture by pillar',
    'Pillar scores use severity weights. The overall score is the mean of pillars with scored outcomes.',
    true
  );
  const pillarWidths = [width - 199, 82, 65, 52];
  tableHead = ['Pillar', 'Posture', 'Answered', 'Total'];
  row(tableHead, pillarWidths, true, true);
  for (const [i, pillar] of scan.score.pillars.entries()) {
    const counts = pillar.counts;
    row(
      [
        catalogue.pillars.find((p) => p.id === pillar.pillarId)?.title ?? pillar.pillarId,
        number(pillar.score),
        String(counts.pass + counts.partial + counts.fail + counts['satisfied-by-architecture']),
        String(Object.values(counts).reduce((sum, value) => sum + value, 0)),
      ],
      pillarWidths,
      i % 2 === 1
    );
    if (pillar.range != null) {
      doc.y += 5;
      write(`Possible range: ${pillar.range.low.toFixed(1)}-${pillar.range.high.toFixed(1)} / 100`, 8, MUTED);
    }
  }
  tableHead = undefined;
  doc.y += 20;
  write(
    'Unanswered requirements count as gaps in knowledge, rather than failures or passes. Not-applicable requirements leave the scoring denominator. A platform retirement earns no pass credit.',
    9,
    MUTED
  );

  const controls = new Map(catalogue.controls.map((c) => [c.id, c]));
  const groups = new Set<string>();
  const priorities = [...scan.findings]
    .filter((f) => f.outcome === 'fail' || f.outcome === 'partial')
    .sort(
      (a, b) =>
        SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity] ||
        Number(a.outcome !== 'fail') - Number(b.outcome !== 'fail') ||
        a.controlId.localeCompare(b.controlId)
    )
    .filter((f) => {
      const key = controls.get(f.controlId)?.aliasGroup ?? f.controlId;
      if (groups.has(key)) return false;
      groups.add(key);
      return true;
    });
  heading(
    'Priority findings',
    `${priorities.length} distinct unmet or partly met requirements, ordered by severity. The register retains every catalogue entry.`,
    true
  );
  if (priorities.length === 0)
    write(
      'No unmet or partly met requirements appear in the recorded evidence. Review unanswered requirements before drawing a broader conclusion.'
    );
  for (const [i, finding] of priorities.entries()) {
    ensure(135);
    doc
      .font('Report-Bold')
      .fontSize(13)
      .fillColor(INK)
      .text(text(`${i + 1}. ${finding.title}`), 46, doc.y, { width, paragraphGap: 5 });
    write(
      `${finding.controlId}  |  ${finding.severity.toUpperCase()}  |  ${LABEL[finding.outcome]}  |  ${classOf(finding) ?? 'Evidence class not recorded'}`,
      8,
      ACCENT
    );
    if (finding.outcomeReason != null) write(finding.outcomeReason);
    const control = controls.get(finding.controlId);
    if (control?.remediation?.summary != null) field('Recommended action', control.remediation.summary);
    if (control?.criteria != null) field('Closure criteria', control.criteria);
    write(`Coverage: ${coverageCell(finding.coverage)}`, 8, MUTED);
    for (const evidence of finding.evidence) {
      write(`Observed: ${evidence.observed}`, 9);
      if (evidence.expected != null) write(`Expected: ${evidence.expected}`, 9, MUTED);
    }
    if (control?.remediation?.docUrl != null) write(control.remediation.docUrl, 8, MUTED);
    doc.y += 14;
  }

  if (decisions != null && decisions.length > 0) {
    heading(
      'Governance decisions',
      'Recorded decisions judged against this run. Acceptance or deferral does not change the measured finding.',
      true
    );
    for (const standing of decisions) {
      const decision = standing.decision;
      field(
        `${decision.controlId} - ${decision.disposition}`,
        `${decision.reason}\nOwner: ${decision.owner ?? 'Not recorded'}. Standing: ${standing.standing}.\nRecorded by ${decision.decidedBy} on ${decision.decidedAt.toISOString()}.${decision.until == null ? '' : ` Review or due date: ${decision.until.toISOString()}.`}`
      );
    }
  }

  heading(
    'Requirement register',
    `${scan.findings.length} catalogue entries, including unmet, unanswered and not-applicable results. Full structured evidence accompanies the CSV and JSON exports.`,
    true
  );
  const registerWidths = [72, width - 233, 96, 65];
  tableHead = ['ID', 'Requirement', 'Outcome', 'Severity'];
  row(tableHead, registerWidths, true, true);
  for (const [i, finding] of [...scan.findings].sort((a, b) => a.controlId.localeCompare(b.controlId)).entries()) {
    const severity =
      finding.severity === 'informational' ? 'Info' : finding.severity[0].toUpperCase() + finding.severity.slice(1);
    row([finding.controlId, finding.title, LABEL[finding.outcome], severity], registerWidths, i % 2 === 1);
    if (finding.retirement != null) {
      doc.y += 6;
      write(finding.retirement.reason, 8, MUTED);
    }
  }
  doc.y += 20;
  write(
    `Report ${resultId}\nSource run ${scan.id}\nThe report preserves this result's score and findings. It does not substitute a newer scan.`,
    8,
    MUTED
  );
  const pages = doc.bufferedPageRange();
  for (let page = pages.start; page < pages.start + pages.count; page++) {
    doc.switchToPage(page);
    const contentBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .moveTo(46, doc.page.height - 48)
      .lineTo(doc.page.width - 46, doc.page.height - 48)
      .strokeColor(LINE)
      .lineWidth(0.5)
      .stroke();
    doc
      .font('Report')
      .fontSize(7)
      .fillColor(MUTED)
      .text(`CUSTOMER REPORT  |  ${scan.finishedAt.toISOString().slice(0, 10)}`, 46, doc.page.height - 35, {
        lineBreak: false,
      });
    doc.text(`${page + 1} / ${pages.count}`, 480, doc.page.height - 35, {
      width: 69,
      align: 'right',
      lineBreak: false,
    });
    doc.page.margins.bottom = contentBottom;
  }
  doc.end();
  const bytes = await complete;
  return {
    name: `waf-report-${scan.finishedAt.toISOString().slice(0, 10)}-${resultId.replace(/[^a-zA-Z0-9-]/gu, '_')}.pdf`,
    format: 'pdf' as const,
    variant: 'technical' as const,
    contentType: 'application/pdf',
    bytes,
    digest: fromBytes(bytes),
  };
}
