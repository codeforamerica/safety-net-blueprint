/**
 * `transcription-conversation`: an area of the screen that holds one
 * conversation. It draws nothing. The components placed inside it share the
 * conversation: the controls start it, and the transcript and the message
 * boxes show and add to it, with nothing connecting them but being inside it.
 * Two on a screen are two conversations.
 */

import { ContextProvider, createContext } from '@lit/context';

/**
 * The conversation an area holds: `{ transcriptId, sessionId, running }`,
 * empty until one starts. A string key, so copies of this module match.
 */
export const conversationContext = createContext('transcription-conversation');

/**
 * An area holding one conversation, for the components placed inside it.
 * It takes the conversation from the controls' events.
 */
export class TranscriptionConversation extends HTMLElement {
  #current = new ContextProvider(this, { context: conversationContext, initialValue: {} });

  constructor() {
    super();
    this.addEventListener('transcription-started', ({ detail }) => this.#current.setValue({ ...detail, running: true }));
    this.addEventListener('transcription-ended', ({ detail }) => this.#current.setValue({ ...detail, running: false }));
  }
}

customElements.define('transcription-conversation', TranscriptionConversation);
