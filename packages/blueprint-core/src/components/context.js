/**
 * What a page provides to the components in it, through the Context Community
 * Protocol: a component asks with a `context-request` event, and the nearest
 * element above it that provides the key answers. The keys are strings, so a
 * page and a component loading different copies of this module still match.
 */

import { createContext } from '@lit/context';

/**
 * The generated API clients, by context name, such as
 * `{ transcription, platform }`: each the set's generated SDK for that
 * context, pointed at a mock or a real server.
 */
export const clientsContext = createContext('blueprint-clients');

/**
 * The renderer set: an object of functions, one per building block
 * (BUILDING_BLOCKS), each returning the page's design system's markup. A
 * block it doesn't supply is drawn with the plain set (plainRenderers).
 */
export const renderersContext = createContext('blueprint-renderers');
