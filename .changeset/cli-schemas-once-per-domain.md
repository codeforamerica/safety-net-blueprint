---
"@codeforamerica/blueprint-cli": patch
---

Before, `blueprint-export-schemas` wrote each OpenAPI file's schemas to its domain's folder in turn, so a schema of one name in two of a domain's files was written twice, the second over the first, whatever it said; and a file with no `info.x-domain` went to a folder named for the file. Now a schema two files declare alike is written once, one they declare differently stops the export naming both files, and a file with no domain stops it too. (#565)
