/**
 * Transcription's UI components, each a web component working with the
 * transcription API through the client the page provides
 * (@codeforamerica/blueprint-core/web-components), and drawing with the page's
 * renderer set:
 *
 *   transcription-conversation  an area holding one conversation, for the
 *                               components placed inside it
 *   transcription-transcript    what's been said, line by line
 *   transcription-controls      Start, Pause or Resume, and Stop, with the state
 *   transcription-messages      a box to type a message as each speaker
 *   transcription-profile       the settings a conversation runs under
 *
 * They need Lit and @lit/context, optional peer dependencies: install them to
 * use this export.
 */

export { TranscriptionConversation, conversationContext } from './conversation.js';
export { TranscriptionTranscript } from './transcript.js';
export { TranscriptionControls } from './controls.js';
export { TranscriptionMessages } from './messages.js';
export { TranscriptionProfile } from './profile.js';
