---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, the framework's `SlaInfo` and `SlaInfoCreate` listed SLA types in `slaTypeCode`, from whichever domain's SLA types the build read last, so another domain using them refused its own codes. Now `slaTypeCode` is an open string, and a domain that uses them lists its own SLA types where it does: `items: { allOf: [{ $ref: …/sla.yaml#/SlaInfo }, { properties: { slaTypeCode: { x-enum-source: slaTypes[].id } } }] }`. (#565)
