---
"@codeforamerica/blueprint-cli": minor
---

**Breaking:** Before, `blueprint-generate-postman-collection` put a folder per resource at the top of the collection, two APIs with one resource name made two folders of that name sharing one variable, and some URLs named variables the collection never declared. Now it writes a folder per context holding its resource folders (`intake / Applications`), and declares each variable a request uses, named with its context: where you set `applicationId` or `callerId`, set `intake.applicationId` or `intake.callerId`. (#565)
