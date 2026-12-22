/**
 * Stories for transcription-profile, in Component Story Format
 * (https://storybook.js.org/docs/api/csf): each a way it's used, which the
 * explorer shows on the context's Components tab, running on its mock, and
 * Storybook reads as it is. Each names its workflow in the package's
 * transcription-components.arazzo.yaml, run a step at a time beside it, and
 * its play does the component's part of it, in a step named for each of its
 * steps, as Storybook's play functions group what they do.
 */

import { enabled } from './stories/enabled.js';

export default { title: 'Transcription/Profile', component: 'transcription-profile' };

export const ChangingIt = {
  name: 'Changing a profile',
  args: { profileId: '7a1e0c2d-0000-4000-8000-0000000000b1' },
  parameters: {
    arazzo: { workflowId: 'changingAProfile', actor: 'app' },
    docs: {
      description: {
        story: 'The settings of the package\'s profile for speech, which Whisper transcribes. A person changes how long it waits in silence before a transcript closes. It\'s given the id of the profile to show.',
      },
    },
  },
  play: async ({ canvas, userEvent, step }) => {
    await step('change', async () => {
      await userEvent.selectOptions(await enabled(canvas.findByRole('combobox', { name: 'Closes after' })), 'PT5M');
    });
  },
};
