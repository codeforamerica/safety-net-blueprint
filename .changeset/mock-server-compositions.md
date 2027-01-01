---
"@codeforamerica/blueprint-mock-server": patch
---

Before, several things the compositions schema allows did not work in the mock, such as `fields: ['*']`, singleton and nested includes, and `flatten`. Now they do, and a JSON Patch to a path that names nothing gets 422, where it got 409.
