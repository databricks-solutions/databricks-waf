import { describe, expect, it } from 'vitest';
import { loadCatalogue } from '../../catalogue/catalogue.js';
import { observed, type SignalId, type SignalResult } from '../../collect/signal.js';
import { BLOCKED_QUESTIONS } from '../../attest/blocked-questions.js';
import { classOf, composition } from '../evidence-class.js';
import { confidenceOf } from '../confidence.js';
import { resolveControl } from '../resolver.js';
import { scoreFindings } from '../../score/score.js';
import { buildRegistry } from './index.js';
import { buildPlan } from '../../plan/plan.js';

const catalogue = loadCatalogue();
const registry = buildRegistry();
const audit = catalogue.controls.find((one) => one.id === 'SCP-04-02')!;
const legacy = catalogue.controls.find((one) => one.id === 'SCP-04-21')!;
const AUDIT: SignalId = 'rest:account:accounts.log-delivery';
const LEGACY: SignalId = 'rest:account:accounts.settings.types.disable_legacy_features.names.default';

function resolve(id: 'audit' | 'legacy', signals = new Map<SignalId, SignalResult>()) {
  const spec = id === 'audit' ? audit : legacy;
  return resolveControl(spec, signals, registry.get(spec.id));
}

describe('AWS external audit-delivery configuration', () => {
  it('keeps missing and denied account evidence unmeasured', () => {
    expect(resolve('audit').outcome).toBe('unmeasurable');
    const blocked: SignalResult = {
      id: AUDIT,
      status: 'unmeasurable',
      collectedAt: new Date(),
      durationMs: 0,
      coverage: { mode: 'complete' },
      unmeasurableReason: 'Account evidence is unavailable',
    };
    expect(resolve('audit', new Map([[AUDIT, blocked]])).outcome).toBe('unmeasurable');
  });

  it.each([
    [[], 'fail'],
    [[{ logType: 'BILLABLE_USAGE', status: 'ENABLED' }], 'fail'],
    [[{ logType: 'AUDIT_LOGS', status: 'DISABLED' }], 'partial'],
    [[{ logType: 'AUDIT_LOGS', status: 'ENABLED' }], 'pass'],
    [[{ logType: 'AUDIT_LOGS', status: 'UNKNOWN' }], 'partial'],
    [
      [
        { logType: 'AUDIT_LOGS', status: 'DISABLED' },
        { logType: 'AUDIT_LOGS', status: 'ENABLED' },
      ],
      'pass',
    ],
  ] as const)('resolves configurations %j as %s', (configs, expected) => {
    const signals = new Map([[AUDIT, observed(AUDIT, { configs }, 0, { mode: 'complete' })]]);
    expect(resolve('audit', signals).outcome).toBe(expected);
  });

  it('does not infer system-table availability from an empty export inventory', () => {
    const result = resolve('audit', new Map([[AUDIT, observed(AUDIT, { configs: [] }, 0, { mode: 'complete' })]]));
    expect(result.outcomeReason).toContain('does not establish');
    expect(result.outcomeReason).toContain('system.access.audit');
    expect(result.outcomeReason).not.toContain('only visible in the workspace UI');
  });

  it('names AWS account authentication and limits the claim to configuration', () => {
    expect(audit.clouds).toEqual(['aws']);
    expect(BLOCKED_QUESTIONS[audit.id]?.evidence).toContain('databricks account log-delivery list --profile');
    expect(BLOCKED_QUESTIONS[audit.id]?.evidence).toContain('does not prove delivery health');
    expect(BLOCKED_QUESTIONS[audit.id]?.evidence).not.toContain('Account console');
  });
});

describe('retired account legacy toggle', () => {
  it.each([undefined, true, false, 'false', null])('ignores historical setting value %j', (value) => {
    const signals =
      value === undefined
        ? undefined
        : new Map([
            [LEGACY, observed(LEGACY, { data: { disable_legacy_features: { value } } }, 0, { mode: 'complete' })],
          ]);
    const result = resolve('legacy', signals);
    expect(result.outcome).toBe('not-applicable');
    expect(result.retirement?.effectiveDate).toBe('2026-10-08');
    expect(result.evidence).toEqual([]);
    expect(result.outcomeReason).toContain('Existing workspaces are unchanged');
    expect(result.outcomeReason).toContain('https://docs.databricks.com/');
    expect(classOf(result)).toBeUndefined();
    expect(confidenceOf(result).standing).toBe('none');
    expect(confidenceOf(result).because).toContain('no tenant setting was measured');
    expect(composition([result])).toEqual({ observed: 0, 'admin-collected': 0, attested: 0 });
    expect(scoreFindings([result]).scoredControls).toBe(0);
  });

  it('does not collect the retired endpoint or offer a question', () => {
    expect(legacy.measurability).toBe('derived');
    expect(legacy.collector).toBeUndefined();
    expect(registry.get(legacy.id)?.requires).toEqual([]);
    expect(BLOCKED_QUESTIONS[legacy.id]).toBeUndefined();
    const plan = buildPlan({ catalogue, registry });
    const security = plan.pillars.find((one) => one.pillarId === legacy.pillarId)!;
    expect(security.retiredControls).toBe(1);
    expect(security.signals.map((one) => one.id)).not.toContain(LEGACY);
    const { attestation, unreachable, planned, unimplemented } = security.unanswered;
    const unanswered = attestation + unreachable + planned + unimplemented;
    expect(security.answeredControls + unanswered + security.retiredControls!).toBe(security.totalControls);
  });

  it('keeps the evidence interpretation of a historical measured finding', () => {
    const old = {
      ...resolve('legacy'),
      retirement: undefined,
      outcome: 'fail' as const,
      evidence: [
        {
          signal: LEGACY,
          observed: 'value false',
          collectedAt: new Date('2026-09-01'),
          coverage: { mode: 'complete' as const },
          evidenceClass: 'admin-collected' as const,
        },
      ],
    };
    expect(classOf(old)).toBe('admin-collected');
    expect(confidenceOf(old).because).not.toContain('retirement');
    expect(old.outcome).toBe('fail');
  });
});
