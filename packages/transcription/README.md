# @codeforamerica/contracts-transcription

> Transcripts of conversations, and the sessions that transcribe them as they happen — a domain for Blueprint contract sets

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

## What it is

The `transcription` [domain](../blueprint-core/docs/concepts/domains.md): a transcript is the record of a conversation, such as an interview, kept line by line as it happens, and a session transcribes one, from speech through a transcription service or from typed messages. It comes with a catalog of transcription services and the profiles that choose one for each kind of conversation, which a set changes with overlays.

## Using it

Depend on it, and the build includes it:

```bash
npm install @codeforamerica/contracts-transcription
```

## What you provide

**Settings:** optional, for its conversation demo, under `packages` in the set's `blueprint.yaml`: see [Playground settings](docs/transcription.md#playground-settings).

**Lists to fill:** a registry this package ships empty.

| Registry | Lists | |
|---|---|---|
| `transcript-subjects` | What a transcript can record | Optional |

- **To add entries:** write a registry file of the same type, with `domain: transcription`. Files of one type combine, from any package.
- **Optional:** the build warns, and a transcript names nothing it records.
- **Entries:** follow core's [`record-kinds-schema.yaml`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/base-contracts/schemas/record-kinds-schema.yaml). Each entry id is a value, in snake_case, naming a resource or `external: true`.
- **Example:** the harness's [`transcription-registry-transcript-subjects.yaml`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-harness/contracts/domains/transcription/transcription-registry-transcript-subjects.yaml).

```yaml
$schema: https://contracts.codeforamerica.org/core/schemas/record-kinds-schema.yaml
domain: transcription
type: transcript-subjects
entries:
  ticket:
    description: A support ticket, whose calls are recorded while they happen.
    resource: Ticket
    domain: tickets
```

## What's included

| File | What it is |
|---|---|
| `contracts/transcription-transcripts-openapi.yaml` | Transcripts, their entries, and the profiles |
| `contracts/transcription-transcripts-state-machine.yaml` | A transcript's lifecycle |
| `contracts/transcription-sessions-openapi.yaml` | Sessions, which transcribe a conversation as it happens |
| `contracts/transcription-sessions-state-machine.yaml` | A session's lifecycle |
| `contracts/transcription-sessions-adapter-*.yaml` | The adapter a session calls a transcription service through |
| `contracts/transcription-transcripts-registry-transcription-services.yaml` | The transcription services |
| `contracts/transcription-transcripts-config.yaml` | The profiles a deploy starts with |
| `contracts/transcription-transcripts-config-schema.yaml` | The schema the profiles file is checked against |
| `contracts/transcription-annotations.yaml` | What people call things, where the contracts' ids aren't words: labels for actions, fields, states and services, which an app shows |
| `contracts/transcription-registry-transcript-subjects.yaml` | The list you fill, with no entries |
| `demos/` | Its demos, under the `./demos` export: apps a host page, such as the Explorer's playground, puts on a page |

**The conversation demo** (`demos/conversation.js`): two people talk or type, and the conversation is kept as a transcript. Spoken, it creates a session and the environment's adapter transcribes what's said, from a sample, the microphone or a call, with the line in progress shown until it's finished. Typed, there's a box for each speaker. Pause and Resume take it off the record and back on, and the profile's idle timeout (`idleTimeout`) can be changed before starting. It's given a `fetch`, where each domain's API is, the set's contracts and its settings, and reads where each operation is, what each state means and what things are called from the contracts, so a set's own overlays and annotations show.

The design is in [docs/transcription.md](docs/transcription.md).
