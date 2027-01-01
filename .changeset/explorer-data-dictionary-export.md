---
"@codeforamerica/blueprint-explorer": minor
---

**Breaking:** The data dictionary's CSV export no longer has a `programs` column, and has a `description` column. Before, it left `policies` and `dataClassification` empty and exported every field; now it fills them, for the fields the search shows, and the field inventory takes any data classification the set declares. Each field's card shows its description.
