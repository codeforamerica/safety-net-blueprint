---
"@codeforamerica/blueprint-mock-server": minor
---

**Breaking:** Before, `blueprint-mock --spec` took any folder of contracts and checked its specs itself when it started. Now it takes a release, as `blueprint-release` writes it, and refuses a folder that wasn't built and released, saying so; the contracts are checked when they're built and released, and the mock checks only its seed data. (#565)
