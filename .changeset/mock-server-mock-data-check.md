---
"@codeforamerica/blueprint-mock-server": patch
---

Before, the mock refused to start on mock data with a `$now` token in a date-time field, or without the `createdAt` and `updatedAt` it sets itself, and a key used in two of a domain's mock-data files kept one record without a word. Now tokens are checked as resolved, those two fields may be left out, and a key repeated across a domain's files is an error naming the other file.
