# @codeforamerica/contracts-transcription

> Transcripts of conversations, and the sessions that transcribe them as they happen — a context for Blueprint contract sets

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

## What it is

The `transcription` context: a transcript is the record of a conversation, such as an interview, kept line by line as it happens, and a session transcribes one, from speech through a transcription service or from typed messages. It comes with a catalog of transcription services and the profiles that choose one for each kind of conversation, which a set changes with overlays.

## Using it

Depend on it, and the build includes it:

```bash
npm install @codeforamerica/contracts-transcription
```

## What you provide

**Settings:** optional, for its conversation demo, under `packages` in the set's `blueprint.yaml` ([`schemas/transcription-settings.yaml`](contracts/schemas/transcription-settings.yaml)):

```yaml
packages:
  '@codeforamerica/contracts-transcription':
    playground:
      spoken: 7a1e0c2d-0000-4000-8000-0000000000b1   # the profile a spoken conversation runs under; the first with a service by default
      typed: 7a1e0c2d-0000-4000-8000-0000000000b3    # the profile a typed one runs under; the first with none by default
      sample: samples/conversation.m4a               # optional audio, relative to blueprint.yaml
```

**Lists to fill:** a registry this package ships empty.

| Registry | Lists | |
|---|---|---|
| `transcript-subjects` | What a transcript can record | Optional |

- **To add entries:** write a registry file of the same type, with `domain: transcription`. Files of one type combine, from any package.
- **Optional:** the build warns, and a transcript names nothing it records.
- **Entries:** follow core's [`record-kinds-schema.yaml`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/base-contracts/schemas/record-kinds-schema.yaml). Each entry id is a value, in snake_case, naming a resource or `external: true`.
- **Example:** the harness's [`transcription-registry-transcript-subjects.yaml`](../blueprint-harness/contracts/domains/transcription/transcription-registry-transcript-subjects.yaml).

```yaml
$schema: https://contracts.codeforamerica.org/core/schemas/record-kinds-schema.yaml
domain: transcription
type: transcript-subjects
entries:
  interview:
    description: An intake interview, recorded while it happens.
    resource: Interview
    domain: intake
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
| `contracts/transcription-registry-transcript-subjects.yaml` | The list you fill, with no entries |
| `contracts/schemas/transcription-settings.yaml` | The settings a set can give it |
| `demos/` | Its demos, under the `./demos` export: apps a host page, such as the explorer's playground, puts on a page |

**The conversation demo** (`demos/conversation.js`): two people talk or type, and the conversation is kept as a transcript. Spoken, it creates a session and the environment's adapter transcribes what's said, from a sample, the microphone or a call, with the line still being heard in grey. Typed, there's a box for each speaker. Pause and Resume take it off the record and back on, and the profile's quiet-time limit can be changed before starting. It's given a `fetch`, where each context's API is, the set's contracts and its settings, and reads where each operation is, what each state means and what things are called from the contracts, so a set's own overlays and annotations show.

The design is in [docs/transcription.md](docs/transcription.md).
