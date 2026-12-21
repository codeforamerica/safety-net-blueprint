/**
 * The base for a contract package's components. It renders into the page,
 * not a shadow root, so the page's CSS styles it, and it gets the API clients
 * and the renderer set from whichever element above it provides them.
 */

import { LitElement } from 'lit';
import { ContextConsumer } from '@lit/context';
import { clientsContext, renderersContext } from './context.js';
import { plainRenderers } from './plain-renderers.js';

/**
 * The event a component fires when one of its calls fails. It bubbles up
 * through the page, so the page hears every component's with one listener.
 * Its detail is an Error: its message what the component tells the person
 * using it, its cause what went wrong, for whoever's looking into it.
 */
export const errorEvent = 'blueprint-error';

export class BlueprintElement extends LitElement {
  #clients = new ContextConsumer(this, { context: clientsContext, subscribe: true });
  #renderers = new ContextConsumer(this, { context: renderersContext, subscribe: true });

  createRenderRoot() {
    return this;
  }

  /** The API clients the page provides, by context name; empty until it does. */
  get clients() {
    return this.#clients.value ?? {};
  }

  /** The building blocks to draw with: the page's renderer set, over the plain one. */
  get blocks() {
    return { ...plainRenderers, ...(this.#renderers.value ?? {}) };
  }

  /**
   * Say a call failed: fires `blueprint-error` (errorEvent) with an Error of
   * this message, caused by what went wrong.
   *
   * @param {string} message - What the component tells the person using it
   * @param {unknown} cause - What went wrong: an error thrown, or the API's refusal
   * @returns {string} The message, for the component to show
   */
  failed(message, cause) {
    this.dispatchEvent(new CustomEvent(errorEvent, { bubbles: true, composed: true, detail: new Error(message, { cause }) }));
    return message;
  }
}
