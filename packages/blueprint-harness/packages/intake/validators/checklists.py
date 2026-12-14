#!/usr/bin/env python3
"""What intake's checklist type needs that its schema can't state: each item's
id is unique within its checklist. Validation runs this for every contract set
that has intake installed (blueprint.yaml, validators), and shows its findings
as @codeforamerica/blueprint-harness-intake/duplicate-item-id.

Like any validator, it reads the contract set as JSON on stdin and writes what
it found as JSON on stdout (core's defs/validators.yaml, Input and Output).
"""

import json
import sys

CHECKLIST = "https://blueprint.codeforamerica.org/harness/intake/schemas/checklist-schema.yaml"

docs = json.load(sys.stdin)["docs"]

findings = []
for doc in docs:
    content = doc["content"]
    if not isinstance(content, dict) or content.get("$schema") != CHECKLIST:
        continue
    seen = set()
    for i, item in enumerate(content.get("items") or []):
        if item["id"] in seen:
            findings.append({
                "rule": "duplicate-item-id",
                "message": f"An earlier item's id is {item['id']} too. Give each item an id of its own.",
                "path": f"{doc['path']}#/items/{i}/id",
            })
        seen.add(item["id"])

json.dump(findings, sys.stdout)
