---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, `generate(docs, 'postman')` put a folder per resource at the top of the collection, so two APIs with an `applications` resource made two "Applications" folders, and their variables collided: `{{applicationId}}`, with `{{callerId}}` declared once per API. Some URLs also named variables the collection never declared, such as `{{section}}`. Now the collection has a folder per context holding its resource folders (`intake / Applications`), and declares once each variable a request uses, named with its context: where a request used `{{applicationId}}`, it uses `{{intake.applicationId}}`, valued from a seeded record when there is one, and `{{callerId}}` is `{{intake.callerId}}`. A transition request is walked with its own context's state machine. (#565)
