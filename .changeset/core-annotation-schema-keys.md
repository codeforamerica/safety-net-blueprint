---
"@codeforamerica/blueprint-core": patch
---

Before, a `schema:` annotation key was checked against only the first OpenAPI document of its domain, so a field of the domain's other APIs, such as communication's transcripts beside its transcription sessions, was reported as an unknown schema. Now every API of the domain is searched.
