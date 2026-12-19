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

**Settings:** none.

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

The design is in [docs/transcription.md](docs/transcription.md).
