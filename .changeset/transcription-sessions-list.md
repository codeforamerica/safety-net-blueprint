---
"@codeforamerica/contracts-transcription": minor
---

Before, a session could only be read by its id. Now `listSessions` (`GET /sessions`) lists them, newest first, and `q` filters them by `status` or `transcriptId`. (#548)
