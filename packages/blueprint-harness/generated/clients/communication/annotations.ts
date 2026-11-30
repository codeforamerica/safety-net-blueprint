export const Annotations = {
  "schema": {
    "transcriptEntry.speaker": {
      "labels": {
        "staff": "Staff",
        "client": "Person",
        "unknown": "Someone"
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
