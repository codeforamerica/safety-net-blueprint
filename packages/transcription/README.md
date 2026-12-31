# @codeforamerica/contracts-transcription

> Transcripts of conversations, and the sessions that transcribe them as they happen: contracts to build a transcription service from

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

## What it is

The `transcription` [domain](../blueprint-core/docs/concepts/domains.md). A transcript is the written record of a conversation, such as an interview, saved line by line as it happens. A session transcribes one, from speech through a transcription service, or the app adds typed messages itself. It comes with a list of transcription services, and profiles that pick one for each kind of conversation, which you can change with [overlays](../blueprint-core/docs/guides/overlay-guide.md).

## Using it

Depend on it, and the build includes it:

```bash
npm install @codeforamerica/contracts-transcription
```

## What you provide

**Settings:** optional, for its conversation demo, which the Explorer's
[playground](../blueprint-explorer/docs/guides/explorer-portal.md#playground)
runs. Put them under `packages` in the set's `blueprint.yaml`; validation
checks them against the `settingsSchema` in this package's
[`blueprint.yaml`](blueprint.yaml):

```yaml
packages:
  '@codeforamerica/contracts-transcription':
    playground:
      spoken: 7a1e0c2d-0000-4000-8000-0000000000b1   # the profile a spoken conversation runs under; the first with a service by default
      typed: 7a1e0c2d-0000-4000-8000-0000000000b3    # the profile a typed one runs under; the first with none by default
      sample: samples/conversation.m4a               # optional audio, relative to blueprint.yaml
```

- **`playground.spoken`** is the id of the profile a spoken conversation runs
  under. Without it, it's the first profile with a transcription service.
- **`playground.typed`** is the id of the profile a typed conversation runs
  under. Without it, it's the first profile with no service.
- **`playground.sample`** is an audio file of a conversation, relative to the
  set's `blueprint.yaml`, shown as a choice next to the microphone for a spoken
  conversation, and selected by default. The playground gives it to the demo
  as a `data:` URL.

**Lists to fill:** a registry this package ships empty.

| Registry | Lists | |
|---|---|---|
| `transcript-subjects` | The kinds of record a transcript can belong to, such as an interview | Optional |

- **To add entries:** write a registry file of the same type, with `domain: transcription`. Files of one type combine, from any package.
- **Optional:** without entries, the build warns, and no transcript can say what it belongs to.
- **Entries:** follow core's [`record-kinds-schema.yaml`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/base-contracts/schemas/record-kinds-schema.yaml). Each entry id is a value, in snake_case, naming a resource or `external: true`.
- **Example:** the blueprint's example contract set has one, [`transcription-registry-transcript-subjects.yaml`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-harness/contracts/domains/transcription/transcription-registry-transcript-subjects.yaml).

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

## What you can change

See [Configure transcription](docs/administer/configuring.md): speaker
roles, transcription services, profiles, and what not to change.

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
| `contracts/scenarios/` | Its guides: a spoken conversation and a chat, step by step, which run against the mock |
| `demos/` | Its demos, under the `./demos` export: apps a host page, such as the Explorer's playground, puts on a page |

**The conversation demo** (`demos/conversation.js`): two people talk or type, and the conversation is saved as a transcript. Spoken, it starts a session, and the environment's adapter transcribes the audio from a sample recording, the microphone or a call, showing each line while it's still being transcribed. Typed, there's a box for each speaker. Pause and Resume take the conversation off the record and back on, and the profile's idle timeout (`idleTimeout`) can be changed before starting. The page gives it a `fetch`, the address of each domain's API, the contracts and its settings. It reads operation addresses, state descriptions and labels from the contracts, so your own overlays and annotations show in it.

The docs are in [docs/](docs/transcription.md): what it is, its parts and where they run, configuring it, and connecting another speech service.
