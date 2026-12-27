/**
 * A box to write JSON in, starting from an example, with a picker for the
 * contract's examples when it has more than one: a request's body in Try it
 * (try-it/send-panel.js) and a ruleset's inputs (rules-docs/generate-html.js).
 * Picking an example, from the list or with ‹ and › to step through them,
 * puts it in the box and sends an `example` event after the input event, so
 * a page can tell a picked example from typing; the box is marked while
 * what's in it isn't JSON.
 *
 * exampleBox runs in the page. It uses nothing outside itself, so a page
 * without the explorer's bundle has it as its source (exampleBox.toString()).
 */

/**
 * @param {object} options
 * @param {string} [options.label] - Its heading, such as Body; none where a heading above names it
 * @param {string} options.hint - A line under it, such as where it starts from
 * @param {Array<{ name: string, value: unknown }>} options.examples - In the order they're offered
 * @returns {{ box: HTMLElement, textarea: HTMLTextAreaElement }} The box, and where its text is.
 *   Every change to the text, typed or picked, is an input event on the textarea;
 *   a picked example is an `example` event too.
 */
export function exampleBox({ label, hint, examples }) {
  const make = (tag, text, className) => Object.assign(document.createElement(tag), text ? { textContent: text } : {}, className ? { className } : {});
  const box = make('div', '', 'try-body');
  const textarea = make('textarea');
  textarea.spellcheck = false;
  if (label) textarea.setAttribute('aria-label', label);
  const changed = () => {
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.dispatchEvent(new Event('example', { bubbles: true }));
  };
  const show = (i) => { textarea.value = JSON.stringify(examples[i]?.value ?? {}, null, 2); };
  if (label) box.append(make('h4', label, 'op-h'));
  box.append(make('p', hint, 'try-hint'));
  if (examples.length > 1) {
    const row = make('div', '', 'pick');
    const pick = make('select');
    pick.setAttribute('aria-label', 'Example');
    pick.append(...examples.map((example, i) => Object.assign(make('option', example.name), { value: String(i) })));
    const step = (by) => {
      pick.value = String((Number(pick.value) + by + examples.length) % examples.length);
      show(Number(pick.value));
      changed();
    };
    const previous = Object.assign(make('button', '‹', 'step'), { type: 'button', title: 'Previous example' });
    const next = Object.assign(make('button', '›', 'step'), { type: 'button', title: 'Next example' });
    previous.onclick = () => step(-1);
    next.onclick = () => step(1);
    pick.onchange = () => { show(Number(pick.value)); changed(); };
    row.append(make('span', 'Example'), previous, pick, next);
    box.append(row);
  }
  show(0);
  box.append(textarea);
  textarea.addEventListener('input', () => {
    try { JSON.parse(textarea.value); textarea.classList.remove('invalid'); } catch { textarea.classList.add('invalid'); }
  });
  return { box, textarea };
}

/** How the box looks. */
export const EXAMPLE_BOX_STYLE = `
  .try-body { margin-top: 10px; }
  .try-body .try-hint { margin: 0 0 6px; font-size: var(--text-xs); color: #555; }
  .try-body textarea, .try-body select { font: var(--code-sm) var(--font-mono); padding: 4px 6px; border: 1px solid #c7c4ea; border-radius: 4px; width: 100%; box-sizing: border-box; background: #fff; }
  /* As tall as what's in it, within limits. */
  .try-body textarea { field-sizing: content; min-height: 4rem; max-height: 22rem; resize: vertical; }
  .try-body textarea.invalid { border-color: #b42318; }
  .try-body .pick { display: flex; gap: 6px; align-items: center; margin-bottom: 6px; font-size: var(--text-xs); color: #555; }
  /* The list takes what room there is, so ‹ and › stay beside it. */
  .try-body .pick select { width: auto; min-width: 0; flex: 1 1 0; }
  .try-body .pick .step { flex: none; font: inherit; padding: 2px 8px; border: 1px solid #c7c4ea; border-radius: 4px; background: #fff; cursor: pointer; line-height: 1.2; }`;
