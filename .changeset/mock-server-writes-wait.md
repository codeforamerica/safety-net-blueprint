---
"@codeforamerica/blueprint-mock-server": patch
---

Before, a client's write made while a reaction in its domain waited on a call could be undone when that reaction failed, so completing an interview could leave it `in_progress` again. Now a client's create, update, delete or action waits until no action or reaction in its domain is running, and is refused with `503`, changing nothing, if one still is after 30 seconds.
