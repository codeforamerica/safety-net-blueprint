---
"@codeforamerica/blueprint-explorer": minor
---

**Breaking:** Before, the Explorer linked each contract file to GitHub from its `repo` setting, under one folder for every file. Now each file links to where it is in its own package's repository, from that package's `package.json` `repository`, on the default branch, and the `repo` setting is removed. (#471)
