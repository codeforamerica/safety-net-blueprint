/**
 * For the stories' plays: a control, once a person could use it. A component
 * that has just started may still be loading, with its controls disabled
 * until it's ready, and a click on a disabled control does nothing.
 * Testing Library's waitFor (https://testing-library.com/docs/dom-testing-library/api-async/#waitfor),
 * which Storybook's own play functions use through storybook/test.
 */

import { waitFor } from '@testing-library/dom';

/**
 * @param {Promise<HTMLElement>} found - A query for it, such as `canvas.findByRole('button', { name: 'Start' })`
 * @returns {Promise<HTMLElement>}
 */
export async function enabled(found) {
  const control = await found;
  await waitFor(() => { if (control.disabled) throw new Error(`${control.textContent || control.getAttribute('aria-label')} isn't enabled yet`); });
  return control;
}
