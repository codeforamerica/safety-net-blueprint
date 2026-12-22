/**
 * Running a story's play (https://storybook.js.org/docs/writing-stories/play-function)
 * beside its workflow: the play uses the component as a person would, and
 * each of its steps, named for a step of the workflow the component makes,
 * runs when the run reaches that step and is waiting for the component's
 * call. The play gets what Storybook gives one: the story's element
 * (`canvasElement`), queries within it (`canvas`, Testing Library's), a
 * user (`userEvent`, Testing Library's) and `step`.
 */

import { within } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';

/**
 * Where a run is, for a play to wait on: each step of the workflow the
 * component makes, once the run is waiting for it, and each that has run.
 *
 * @returns {{ reached: (stepId: string) => void, finished: (stepId: string) => void, at: (stepId: string) => Promise<boolean> }}
 *   at: once the run is waiting at a step, whether the play is to do it:
 *   not when it has already run, as when a person did it
 */
export function stepsReached() {
  const reached = new Set();
  const finished = new Set();
  const waiting = new Map();
  return {
    reached: (stepId) => {
      reached.add(stepId);
      waiting.get(stepId)?.(true);
      waiting.delete(stepId);
    },
    finished: (stepId) => finished.add(stepId),
    at: (stepId) => {
      if (finished.has(stepId)) return Promise.resolve(false);
      if (reached.has(stepId)) return Promise.resolve(true);
      return new Promise((go) => waiting.set(stepId, go));
    },
  };
}

/**
 * Run a story's play, each of its steps once the run reaches the step of the
 * same name.
 *
 * @param {object} story - From storiesIn (lib/csf.js)
 * @param {HTMLElement} canvasElement - The story's element
 * @param {object} args - Its values as they are
 * @param {{ at: (stepId: string) => Promise<boolean> }} steps - From stepsReached
 * @param {(action: string) => void} [onAction] - Told what the play does, as it does it, in words
 */
export async function runPlay(story, canvasElement, args, steps, onAction) {
  const user = userEvent.setup();
  // What a control is called, as a person would say it.
  const named = (element) => (element?.labels?.[0]?.textContent ?? element?.getAttribute?.('aria-label') ?? element?.textContent ?? '').trim();
  const said = {
    click: (element) => (element?.type === 'checkbox' ? `ticked "${named(element)}"` : `pressed ${named(element)}`),
    type: (element, text) => `typed "${text}" in "${named(element)}"`,
    selectOptions: (element, value) => `chose ${JSON.stringify(value)} in "${named(element)}"`,
  };
  // Each thing it does told as it does it.
  const watched = new Proxy(user, {
    get: (target, name) => (typeof target[name] === 'function' && said[name]
      ? (...given) => { onAction?.(said[name](...given)); return target[name](...given); }
      : target[name]),
  });
  await story.play?.({
    canvasElement,
    canvas: within(canvasElement),
    userEvent: watched,
    args,
    step: async (name, play) => {
      if (await steps.at(name)) await play();
    },
  });
}
