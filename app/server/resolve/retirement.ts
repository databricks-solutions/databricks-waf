// Methodology retirements, preserved on new findings rather than inferred from a current control ID.
// Historical findings keep the evidence and outcome that their own methodology produced.
export interface Retirement {
  readonly effectiveDate: string;
  readonly source: string;
  readonly reason: string;
}

export const RETIREMENTS: Readonly<Partial<Record<string, Retirement>>> = {
  'SCP-04-21': {
    effectiveDate: '2026-10-08',
    source: 'https://docs.databricks.com/aws/en/admin/account-settings/legacy-features',
    reason:
      'Retired account-setting check: since October 8, 2026, Databricks provisions new workspaces in all ' +
      'accounts without legacy features. The deprecated setting is enabled and locked. This requirement ' +
      'is excluded from scoring, without pass credit or a tenant-setting measurement. Existing workspaces ' +
      'are unchanged; assess their DBFS, Hive metastore, compute access modes and runtime versions separately.',
  },
};
