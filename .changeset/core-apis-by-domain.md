---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, an API was named by its OpenAPI file's name without `-openapi.yaml`, so `intake-openapi.yaml` and `intake-rules-openapi.yaml` were two APIs, and two domains' files of one name were one. Now a domain's documents are its own API, named by the domain, whatever their files are named, and a part of a domain deployed apart from the rest can declare another API within it with `info.x-api` (communication's transcription sessions declare `transcription-sessions`; `invalid-api-name` refuses a name that isn't lower case with dashes). What follows from that:

- Routing names a domain, an API declared within one beside its domain (`domain: communication`, `api: transcription-sessions`), or operations, one id or a list (`operation: [startStream, stopStream]`). Where you wrote `api: communication-transcription-sessions-adapter`, name the adapter's operations; where you wrote `api: intake-rules`, name the domain or its operations. `except` takes `{ domain }` on `*`, `{ domain, api }`, or `{ operation }`.
- `build` no longer takes `apis`: choose with `domains` or `capabilities`.
- `doc.api` is the API a document declares within its domain, or null for the domain's own, and `extract(docs, 'operations')` gives each operation its `domain` and that `api`.
- The build generates one events AsyncAPI per API, `communication-events-asyncapi.yaml` for communication's own and `communication-transcription-sessions-events-asyncapi.yaml` for the sessions, and a receive operation is named for its API: `communicationTranscriptsReceives…` is `communicationReceives…`, `decisionSupportSuggestionsReceives…` is `decisionSupportReceives…`.
- An adapter is at its API's adapter address: the domain's, `${ELIGIBILITY_ADAPTER_URL}`, or the domain's and the API's, `${COMMUNICATION_TRANSCRIPTION_SESSIONS_ADAPTER_URL}`, which is unchanged. (#565)
