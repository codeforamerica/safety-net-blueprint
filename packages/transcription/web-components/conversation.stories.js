/**
 * Stories for transcription-conversation, in Component Story Format
 * (https://storybook.js.org/docs/api/csf): each a way it's used, which the
 * explorer shows on the context's Components tab, running on its mock, and
 * Storybook reads as it is. Each names its workflow in the package's
 * transcription-components.arazzo.yaml, run a step at a time beside it, and
 * its play does the component's part of it, in a step named for each of its
 * steps, as Storybook's play functions group what they do.
 */

import { html } from 'lit';
import { enabled } from './stories/enabled.js';

export default { title: 'Transcription/Conversation', component: 'transcription-conversation' };

export const Typed = {
  name: 'A typed conversation',
  args: { profileId: '7a1e0c2d-0000-4000-8000-0000000000b3', client: 'example/1.0.0', speakers: ['staff', 'client'] },
  parameters: {
    arazzo: { workflowId: 'aTypedConversation', actor: 'app' },
    docs: {
      description: {
        story: 'The other components inside one conversation. A person starts a transcript with the controls, types into it, and stops it; the lines show in the transcript. None of them is given a transcript\'s id: they take it from the conversation they\'re in.',
      },
    },
  },
  render: ({ profileId, client, speakers }) => html`
    <transcription-conversation>
      <transcription-profile profile-id=${profileId}></transcription-profile>
      <transcription-controls profile-id=${profileId} client=${client}></transcription-controls>
      <transcription-transcript></transcription-transcript>
      <transcription-messages speakers=${speakers.join(' ')}></transcription-messages>
    </transcription-conversation>`,
  play: async ({ canvas, userEvent, step }) => {
    await step('start', async () => {
      await userEvent.click(await enabled(canvas.findByRole('checkbox', { name: 'Everyone has agreed to be recorded' })));
      await userEvent.click(await enabled(canvas.findByRole('button', { name: 'Start' })));
    });
    await step('send', async () => {
      await userEvent.type(await enabled(canvas.findByRole('textbox', { name: 'Staff\'s message' })), 'Is the meeting still on for Thursday?');
      await userEvent.click(await enabled(canvas.findAllByRole('button', { name: 'Send' }).then((all) => all[0])));
    });
    await step('stop', async () => {
      await userEvent.click(await enabled(canvas.findByRole('button', { name: 'Stop' })));
    });
  },
};
