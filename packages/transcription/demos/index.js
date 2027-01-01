/**
 * Transcription's demos: apps that show what its contracts do as they're
 * used, for a host page, such as the Blueprint explorer's playground, to put
 * on a page. Each takes what any app takes from where it's deployed, a fetch,
 * where each context's API is, the set's contracts and its settings for this
 * package, and knows nothing of what hosts it.
 *
 * Each demo has an id, a title, a sentence on what it is, and mount(element,
 * given), which draws it and returns how to take it down.
 */

import { mountConversation } from './conversation.js';

export const demos = [
  {
    id: 'conversation',
    title: 'A conversation',
    description: 'Two people talk or type, and the conversation is kept as a transcript.',
    mount: mountConversation,
  },
];
