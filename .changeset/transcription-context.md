---
"@codeforamerica/contracts-transcription": minor
---

**Breaking:** Where your set listed the `transcripts` capability, depend on this package. Transcription is its own context: paths are `/transcription/transcripts`, `/transcription/sessions` and `/transcription/profiles`, events are `transcription.transcript.*`, `transcription.transcript_entry.*` and `transcription.session.*`, a transcription session is a `Session` (`createSession`, `sessionId`, `x-api: sessions`), and its addresses are `TRANSCRIPTION_URL` and `TRANSCRIPTION_SESSIONS_ADAPTER_URL`. What a transcript records is the `transcript-subjects` registry, in place of an overlay on `subjectType`, and the package seeds no sample transcripts. (#566)
