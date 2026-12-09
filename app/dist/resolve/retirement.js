//#region server/resolve/retirement.ts
const RETIREMENTS = { "SCP-04-21": {
	effectiveDate: "2026-10-08",
	source: "https://docs.databricks.com/aws/en/admin/account-settings/legacy-features",
	reason: "Retired account-setting check: since October 8, 2026, Databricks provisions new workspaces in all accounts without legacy features. The deprecated setting is enabled and locked. This requirement is excluded from scoring, without pass credit or a tenant-setting measurement. Existing workspaces are unchanged; assess their DBFS, Hive metastore, compute access modes and runtime versions separately."
} };
//#endregion
export { RETIREMENTS };
