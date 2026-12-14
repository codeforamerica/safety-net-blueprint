---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** a `Doc` is plain data, with no methods: read `doc.model` and `doc.refs` (now a list, each entry with its `ref`) where you called `doc.model()` and `doc.refs()`, and `extract(docs, 'references')` in place of `doc.resolveRef` and `doc.externalRefs`. A model resource's `path('item')` is `paths.item`, its `parent` and `children` are collection paths, `extract(docs, 'operations')` has `byId` in place of `find`, and `extract`'s state machine, compositions, config and rules entries name documents by `path` instead of carrying them: `api` is `apiPath`, and the `doc` of a compositions or rules entry is gone, since its `filePath` names it. A `Doc` is frozen: to change its content, make it again with `load({ ...doc, content })`, which now takes content as well as a path. (#581)
