---
"@codeforamerica/blueprint-core": minor
---

Before, a ruleset was found by its name across the set, so with two domains' rulesets of one name, an annotation's `facts:` key could be checked against the other domain's, and an `evaluate:` step naming no ruleset passed validation. Now both read the document's own domain's rulesets: validation reports an `evaluate:` step naming no ruleset of its machine's domain (`unknown-ruleset`), and names the domain that has one. (#565)
