---
description: "Add profiles and speech services, and change the speaker labels."
---

# Configure transcription

You configure transcription with files in your project, so your changes
survive package updates. Some are
[overlays](../../../blueprint-core/docs/guides/overlay-guide.md), which change
the package's files when you build.

## Add a profile

A profile is a kind of conversation's settings. The package has `spoken`
(English, Whisper) and `typed` (a chat). Add one for conversations that need
other settings, such as interviews in Spanish.

1. In your project's `overlays` folder, create a file:

   ```yaml
   # transcription-profiles.yaml
   overlay: 1.0.0
   info:
     title: Our transcription profiles
     version: 1.0.0
   x-domain: transcription
   actions:
     - target: $.profiles.entries
       update:
         - id: 3f6c1a9e-0000-4000-8000-000000000001   # a UUID you choose
           name: interview-es
           description: An interview in Spanish, transcribed by our own service.
           provider: our-service   # the speech service, or none for a chat
           languages: [es-US]
           idleTimeout: PT30M      # closes after 30 idle minutes; leave out to keep it open
   ```

1. Build your project:

   ```bash
   npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build
   ```

You can also add and change profiles with the API. Deploying adds only new
profiles, so API changes stay.

## Add a speech service

Add one the package doesn't list, such as a service your organization already
has a contract with, or one that keeps recordings on your own servers.

1. In your project's contracts folder, create a file:

   ```yaml
   # transcription-services.yaml
   $schema: https://contracts.codeforamerica.org/core/schemas/registry-schema.yaml
   domain: transcription
   type: transcription-services
   entries:
     our-service:   # the name a profile's provider uses
       description: Our own speech service, on our servers.
   ```

1. [Write an adapter](../extend/adapter.md) for it.
1. Build your project:

   ```bash
   npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build
   ```

## Change the speaker labels

Each line says who spoke: `staff`, `client` or `unknown`. Change them when
your conversations have other roles, such as an agent and a customer.

1. In your project's `overlays` folder, create a file:

   ```yaml
   # speaker-labels.yaml
   overlay: 1.0.0
   info:
     title: Our speaker labels
     version: 1.0.0
   x-domain: transcription
   actions:
     - target: $.components.schemas.Speaker.oneOf   # the labels
       replace:
         - const: agent
           description: The support agent.
         - const: customer
           description: The customer.
         - const: unknown   # keep it, for when the service can't tell
           description: The service couldn't tell who spoke.
     - target: $.schema['transcriptEntry.speaker.staff']   # the names apps show
       remove: true
     - target: $.schema['transcriptEntry.speaker.client']
       remove: true
     - target: $.schema
       update:
         transcriptEntry.speaker.agent: { label: Agent }
         transcriptEntry.speaker.customer: { label: Customer }
   ```

1. Build your project:

   ```bash
   npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build
   ```

## Rules you can't change

These rules keep each transcript an accurate record. Don't change them.

| Rule | Why |
|---|---|
| A line is saved or rejected by when it started, not when it arrived. | Otherwise a line said just before a pause, but sent after it, would be lost. |
| Every time on a transcript comes from the app's clock. | Two clocks can differ by a few seconds, enough to save or drop the wrong lines. |
| A saved entry never changes, except that the server fills in when a pause ended. | Otherwise what was said could be changed later. |
| A transcript keeps the profile and speech service that produced it. | Otherwise you can't check later how accurate it is. |

The settings for the playground's demo, and the kinds of record a transcript
can belong to, are in the package's [README](../../README.md).
