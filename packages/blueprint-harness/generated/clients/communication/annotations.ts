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
    "transcriptionsession.start": {
      "label": "Start"
    },
    "transcriptionsession.pause": {
      "label": "Pause"
    },
    "transcriptionsession.resume": {
      "label": "Resume"
    },
    "transcriptionsession.stop": {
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
