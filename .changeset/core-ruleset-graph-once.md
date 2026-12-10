---
"@codeforamerica/blueprint-core": patch
---

Before, a build with two rules files of one domain defining a ruleset of one name wrote its compiled graph twice, the second over the first, with no error unless the set was validated. Now the build stops, naming the ruleset and its graph. (#565)
