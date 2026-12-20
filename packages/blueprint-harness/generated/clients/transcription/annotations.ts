export const Annotations = {
  "schema": {
    "transcriptEntry.speaker": {
      "labels": {
        "staff": "Staff",
        "client": "Person",
        "unknown": "Unknown"
      }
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
  "events": {},
  "facts": {}
} as const;
