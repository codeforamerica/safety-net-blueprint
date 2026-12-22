---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Transcription and Suggestions are no longer in core, and capabilities are gone: where your `blueprint.yaml` listed `transcripts` or `suggestions` in `capabilities`, remove `capabilities` and depend on `@codeforamerica/contracts-transcription` or `@codeforamerica/contracts-decision-support`. A document no longer has `capability`, `info.x-capability` is no longer read, and `build` no longer takes `capabilities`. (#566)
