---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** a `Doc` is plain data, with no methods: read `doc.model` and `doc.refs` (now a list, each entry with its `ref`) where you called `doc.model()` and `doc.refs()`, and `extract(docs, 'references')` in place of `doc.resolveRef` and `doc.externalRefs`. A model resource's `path('item')` is `paths.item`, its `parent` and `children` are collection paths, and `extract(docs, 'operations')` has `byId` in place of `find`. (#581)
