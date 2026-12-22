/**
 * Stories for transcription-controls, in Component Story Format
 * (https://storybook.js.org/docs/api/csf): each a way it's used, which the
 * explorer shows on the context's Components tab, running on its mock, and
 * Storybook reads as it is. Each names its workflow in the package's
 * transcription-components.arazzo.yaml, run a step at a time beside it, and
 * its play does the component's part of it, in a step named for each of its
 * steps, as Storybook's play functions group what they do.
 */

import { enabled } from './stories/enabled.js';

export default { title: 'Transcription/Controls', component: 'transcription-controls' };

export const StartingAndStopping = {
  name: 'Starting and stopping',
  args: { profileId: '7a1e0c2d-0000-4000-8000-0000000000b3', client: 'example/1.0.0' },
  parameters: {
    arazzo: { workflowId: 'startingAndStopping', actor: 'app' },
    docs: {
      description: {
        story: 'A person starts a transcript under the package\'s profile for typing, which has no transcription service, and stops it. It\'s given the id of the profile a new transcript runs under, and the app\'s name and version, which the transcript records.',
      },
    },
  },
  play: async ({ canvas, userEvent, step }) => {
    await step('start', async () => {
      await userEvent.click(await enabled(canvas.findByRole('checkbox', { name: 'Everyone has agreed to be recorded' })));
      await userEvent.click(await enabled(canvas.findByRole('button', { name: 'Start' })));
    });
    await step('stop', async () => {
      await userEvent.click(await enabled(canvas.findByRole('button', { name: 'Stop' })));
    });
  },
};
