# Security

## Reporting Vulnerabilities

If you discover a security vulnerability, please report it by emailing [security@codeforamerica.org](mailto:security@codeforamerica.org) rather than opening a public issue.

## Known Vulnerabilities

### Newman (Test Dependency)

**Status:** Accepted risk
**Date:** 2026-12-24, from `npm audit`

The `newman` package (Postman's command-line runner for API tests), a dev dependency of `blueprint-mock-server`, depends on packages with known vulnerabilities. Every version of newman from 3.0.0 on is affected, the latest, 6.2.3, included; `npm audit fix --force` would install newman 4.5.7, an older version with breaking changes.

| Package | Highest severity | Advisories |
|---------|------------------|------------|
| handlebars | critical | 11, such as [GHSA-2w6w-674q-4c4q](https://github.com/advisories/GHSA-2w6w-674q-4c4q) |
| node-forge | high | 29, such as [GHSA-554w-wpv2-vw27](https://github.com/advisories/GHSA-554w-wpv2-vw27) |
| @faker-js/faker | high | [GHSA-qxc2-j82w-r537](https://github.com/advisories/GHSA-qxc2-j82w-r537) |
| flatted | high | 2, such as [GHSA-25h7-pfq9-p65f](https://github.com/advisories/GHSA-25h7-pfq9-p65f) |
| lodash | high | 2, such as [GHSA-r5fr-rjxr-66jc](https://github.com/advisories/GHSA-r5fr-rjxr-66jc) |
| underscore | high | [GHSA-qpx9-hpmf-5gmw](https://github.com/advisories/GHSA-qpx9-hpmf-5gmw) |
| qs | moderate | 5, such as [GHSA-6rw7-vpxm-498p](https://github.com/advisories/GHSA-6rw7-vpxm-498p) |
| csv-parse | moderate | [GHSA-8cw4-87c7-c6xx](https://github.com/advisories/GHSA-8cw4-87c7-c6xx) |
| jose | moderate | [GHSA-hhhv-q57g-882q](https://github.com/advisories/GHSA-hhhv-q57g-882q) |
| semver | moderate | [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6) |
| uuid | moderate | [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq) |

**Why we accept this risk:**

1. These are **dev dependencies only**: they are not included in any published package or runtime code
2. Newman is used solely for integration testing during development
3. The vulnerabilities require specifically crafted malicious input to exploit
4. Postman has not released a version of newman without them
5. Forcing dependency overrides may break newman's functionality

**Mitigation:**

- Newman is not used in production environments
- Test inputs are controlled and not from untrusted sources
- We will update when patches become available upstream

**To check current status:**

```bash
npm audit
```
