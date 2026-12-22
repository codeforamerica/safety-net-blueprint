/**
 * Stories for transcription-messages, in Component Story Format
 * (https://storybook.js.org/docs/api/csf): each a way it's used, which the
 * explorer shows on the context's Components tab, running on its mock, and
 * Storybook reads as it is. Each names its workflow in the package's
 * transcription-components.arazzo.yaml, run a step at a time beside it, and
 * its play does the component's part of it, in a step named for each of its
 * steps, as Storybook's play functions group what they do.
 */

import { html } from 'lit';
import { enabled } from './stories/enabled.js';

export default { title: 'Transcription/Messages', component: 'transcription-messages' };

export const Typing = {
  name: 'Typing a message',
  args: { transcriptId: '$steps.start.outputs.id', speakers: ['staff', 'client'] },
  parameters: {
    arazzo: { workflowId: 'typingAMessage', actor: 'app' },
    docs: {
      description: {
        story: 'Another app starts a transcript, and a person types a message into it. A box for each of two speakers; the message is added as that speaker\'s line, and shows in the transcript below. It\'s given the id of the transcript the first step starts, and the speakers who type.',
      },
    },
  },
  render: ({ transcriptId, speakers }) => html`
    <transcription-messages transcript-id=${transcriptId} speakers=${speakers.join(' ')}></transcription-messages>
    <transcription-transcript transcript-id=${transcriptId}></transcription-transcript>`,
  play: async ({ canvas, userEvent, step }) => {
    await step('send', async () => {
      await userEvent.type(await enabled(canvas.findByRole('textbox', { name: 'Staff\'s message' })), 'Is the meeting still on for Thursday?');
      await userEvent.click(await enabled(canvas.findAllByRole('button', { name: 'Send' }).then((all) => all[0])));
    });
  },
};
