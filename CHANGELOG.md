# Changelog

This project follows [Semantic Versioning](https://semver.org/). The methodology version is tracked
separately because changing assessment logic affects comparability independently of an application release.

## Unreleased

- Add a downloadable customer PDF with an assessment summary, scope and assurance, pillar results,
  priority actions, governance decisions and the complete requirement register. Keep frozen-result
  access controls and downloadable-file checksums, and clarify the adjacent export menu.
- Correct AWS audit-export guidance in SCP-04-02: use the account API or CLI, distinguish an enabled
  S3 export configuration from delivery health and `system.access.audit`, and retain existing verdicts.
- Retire SCP-04-21 for new assessments after the platform removed the legacy-workspace toggle. Exclude
  it from scoring and new answers, retain a dated explanation, and preserve historical findings.
- Introduce Methodology Version 3 as a candidate pending product-owner approval; preserve released
  Version 1 and Version 2 artefacts.

## 0.1.0 — 2026-08-28

- Established the clean distribution baseline for the Databricks Well-Architected Framework assessment.
- Added the supported DAB install, upgrade, recovery, rollback and uninstall lifecycle.
- Added configurable assessment scope, automated indicative scores, guided review, immutable reports,
  improvement management, trends and specialist workload analysis.
