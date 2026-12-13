---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Where you call `createTranscript` or a transcript's `resume`, send `consentGiven: true`, stating that everyone your state requires has consented to recording; without it the request is refused with `422`. A transcription session takes it too, when it starts a new transcript (refused with `409` without it) and on `resume`. (#583)
