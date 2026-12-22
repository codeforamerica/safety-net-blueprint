# Published Events

Auto-generated from state machine `emit` and subscription declarations.

| Event | Published by | Subscribers |
|---|---|---|
| `decision-support.suggestion.accepted` | [Decision Support/Suggestion](decision-support.md) | *(none)* |
| `decision-support.suggestion.created` | *(unknown)* | [Decision Support/Suggestion](decision-support.md) |
| `decision-support.suggestion.dismissed` | [Decision Support/Suggestion](decision-support.md) | *(none)* |
| `decision-support.suggestion.expired` | [Decision Support/Suggestion](decision-support.md) | *(none)* |
| `decision-support.suggestion.refused` | [Decision Support/Suggestion](decision-support.md) | *(none)* |
| `decision-support.suggestion.suggestion_expiry` | *(unknown)* | [Decision Support/Suggestion](decision-support.md) |
| `eligibility.determination.complete` | [Eligibility/Determination](eligibility.md) | *(none)* |
| `intake.application.closed` | [Intake/Application](intake.md#application) | *(none)* |
| `intake.application.review_reminder` | *(unknown)* | [Intake/Application](intake.md#application) |
| `intake.application.submitted` | [Intake/Application](intake.md#application) | [Eligibility/Determination](eligibility.md) |
| `intake.application.withdrawn` | [Intake/Application](intake.md#application) | *(none)* |
| `intake.application_income.created` | *(unknown)* | [Intake/Interview](intake.md#interview) |
| `intake.application_income.updated` | *(unknown)* | [Intake/Interview](intake.md#interview) |
| `intake.interview.completed` | [Intake/Interview](intake.md#interview) | *(none)* |
| `intake.interview.started` | [Intake/Interview](intake.md#interview) | *(none)* |
| `transcription.session.connected` | *(unknown)* | [Transcription/Session](transcription.md#session), [Transcription/Transcript](transcription.md#transcript) |
| `transcription.session.connecting` | [Transcription/Session](transcription.md#session) | *(none)* |
| `transcription.session.disconnected` | *(unknown)* | [Transcription/Session](transcription.md#session) |
| `transcription.session.ended` | *(unknown)* | [Transcription/Session](transcription.md#session) |
| `transcription.session.failed` | *(unknown)* | [Transcription/Session](transcription.md#session) |
| `transcription.session.line_finished` | *(unknown)* | [Transcription/Transcript](transcription.md#transcript) |
| `transcription.session.paused` | [Transcription/Session](transcription.md#session) | *(none)* |
| `transcription.session.stopping` | [Transcription/Session](transcription.md#session) | *(none)* |
| `transcription.transcript.closed` | [Transcription/Transcript](transcription.md#transcript) | [Transcription/Session](transcription.md#session) |
| `transcription.transcript.created` | *(unknown)* | [Transcription/Transcript](transcription.md#transcript) |
| `transcription.transcript.idle_check` | *(unknown)* | [Transcription/Transcript](transcription.md#transcript) |
| `transcription.transcript.paused` | [Transcription/Transcript](transcription.md#transcript) | [Transcription/Session](transcription.md#session) |
| `transcription.transcript.resumed` | [Transcription/Transcript](transcription.md#transcript) | *(none)* |
| `transcription.transcript_entry.created` | *(unknown)* | [Transcription/Transcript](transcription.md#transcript) |

## Subscribed but not emitted

These events are subscribed to but have no emitter in the current state machines:

- `decision-support.suggestion.created` — subscribed by [Decision Support/Suggestion](decision-support.md)
- `decision-support.suggestion.suggestion_expiry` — subscribed by [Decision Support/Suggestion](decision-support.md)
- `intake.application.review_reminder` — subscribed by [Intake/Application](intake.md#application)
- `intake.application_income.created` — subscribed by [Intake/Interview](intake.md#interview)
- `intake.application_income.updated` — subscribed by [Intake/Interview](intake.md#interview)
- `transcription.session.connected` — subscribed by [Transcription/Session](transcription.md#session), [Transcription/Transcript](transcription.md#transcript)
- `transcription.session.disconnected` — subscribed by [Transcription/Session](transcription.md#session)
- `transcription.session.ended` — subscribed by [Transcription/Session](transcription.md#session)
- `transcription.session.failed` — subscribed by [Transcription/Session](transcription.md#session)
- `transcription.session.line_finished` — subscribed by [Transcription/Transcript](transcription.md#transcript)
- `transcription.transcript.created` — subscribed by [Transcription/Transcript](transcription.md#transcript)
- `transcription.transcript.idle_check` — subscribed by [Transcription/Transcript](transcription.md#transcript)
- `transcription.transcript_entry.created` — subscribed by [Transcription/Transcript](transcription.md#transcript)
