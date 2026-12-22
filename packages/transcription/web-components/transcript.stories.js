/**
 * Stories for transcription-transcript, in Component Story Format
 * (https://storybook.js.org/docs/api/csf): each a way it's used, which the
 * explorer shows on the context's Components tab, running on its mock, and
 * Storybook reads as it is. Each names its workflow in the package's
 * transcription-components.arazzo.yaml, run a step at a time beside it, and
 * its play does the component's part of it, in a step named for each of its
 * steps, as Storybook's play functions group what they do.
 */

export default { title: 'Transcription/Transcript', component: 'transcription-transcript' };

export const Watching = {
  name: 'Watching a transcript',
  args: { transcriptId: '$steps.start.outputs.id' },
  parameters: {
    arazzo: { workflowId: 'watchingATranscript', actor: 'app' },
    docs: {
      description: {
        story: 'Another app starts a transcript and adds to it. The transcript shows each line as it\'s added, and the pause. It\'s given the id of the transcript the first step starts.',
      },
    },
  },
  // Nothing to do: every step is another app's.
  play: async () => {},
};
