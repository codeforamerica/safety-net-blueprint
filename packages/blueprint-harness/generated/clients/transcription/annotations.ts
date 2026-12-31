export const Annotations = {
  "schema": {
    "transcriptEntry.speaker": {
      "label": "Speaker"
    },
    "transcriptEntry.speaker.staff": {
      "label": "Staff"
    },
    "transcriptEntry.speaker.client": {
      "label": "Person"
    },
    "transcriptEntry.speaker.unknown": {
      "label": "Unknown"
    },
    "transcriptEntry.kind.gap": {
      "label": "Not captured",
      "description": "Nothing was captured, because the connection wasn't open."
    },
    "transcriptEntry.kind.pause": {
      "label": "Off the record",
      "description": "The conversation was off the record, so nothing was captured."
    },
    "transcriptionProfile.provider": {
      "label": "Transcription service"
    },
    "transcriptionProfile.languages": {
      "label": "Language"
    },
    "transcriptionProfile.idleTimeout": {
      "label": "Closes after"
    }
  },
  "operations": {
    "session.start": {
      "label": "Start"
    },
    "session.pause": {
      "label": "Pause"
    },
    "session.resume": {
      "label": "Resume"
    },
    "session.stop": {
      "label": "Stop"
    },
    "transcript.pause": {
      "label": "Pause"
    },
    "transcript.resume": {
      "label": "Resume"
    },
    "transcript.close": {
      "label": "Stop"
    }
  },
  "state-machine": {
    "transcript.recording": {
      "label": "Recording"
    },
    "transcript.paused": {
      "label": "Paused"
    },
    "transcript.closed": {
      "label": "Ended"
    },
    "session.created": {
      "label": "Not started"
    },
    "session.connecting": {
      "label": "Connecting"
    },
    "session.connected": {
      "label": "Connected"
    },
    "session.disconnected": {
      "label": "Reconnecting"
    },
    "session.paused": {
      "label": "Paused"
    },
    "session.stopping": {
      "label": "Stopping"
    },
    "session.closed": {
      "label": "Ended"
    },
    "session.failed": {
      "label": "Failed"
    }
  },
  "registry": {
    "transcription-services.fake-secured": {
      "label": "Fake service with sign-in"
    },
    "transcription-services.aws-transcribe": {
      "label": "Amazon Transcribe"
    },
    "transcription-services.assemblyai": {
      "label": "AssemblyAI"
    },
    "transcription-services.azure-speech": {
      "label": "Azure AI Speech"
    },
    "transcription-services.deepgram": {
      "label": "Deepgram"
    },
    "transcription-services.elevenlabs-scribe": {
      "label": "ElevenLabs Scribe"
    },
    "transcription-services.gladia": {
      "label": "Gladia"
    },
    "transcription-services.google-cloud-speech": {
      "label": "Google Cloud Speech-to-Text"
    },
    "transcription-services.google-gemini-live": {
      "label": "Gemini Live"
    },
    "transcription-services.openai-realtime": {
      "label": "OpenAI Realtime"
    },
    "transcription-services.soniox": {
      "label": "Soniox"
    },
    "transcription-services.speechmatics": {
      "label": "Speechmatics"
    },
    "transcription-services.whisper": {
      "label": "Whisper"
    },
    "transcription-services.none": {
      "label": "None"
    }
  },
  "events": {},
  "facts": {}
} as const;
