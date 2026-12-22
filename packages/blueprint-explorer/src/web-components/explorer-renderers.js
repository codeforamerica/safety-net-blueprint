/**
 * The explorer's renderer set (docs/architecture/package-components.md): each
 * building block (core's BUILDING_BLOCKS) as the explorer draws it, in the
 * site's theme colors (the `colors` setting, lib/site-colors.js), so a
 * package's components look finished and follow a deployment's branding. A
 * state's apps use their own design system's set instead.
 */

import { html, nothing } from 'lit';

/** An id for a control and its label, unique on the page, since components render into it. */
let made = 0;
const idFor = (kind) => `bp-${kind}-${(made += 1)}`;

export const explorerRenderers = Object.freeze({
  button: ({ label, disabled = false, onPress }) =>
    html`<button type="button" class="bp-button" ?disabled=${disabled} @click=${() => onPress?.()}>${label}</button>`,

  checkbox: ({ label, checked = false, disabled = false, onChange }) => {
    const id = idFor('checkbox');
    return html`<div class="bp-checkbox">
      <input class="bp-checkbox-input" id=${id} type="checkbox" .checked=${checked} ?disabled=${disabled}
        @change=${(event) => onChange?.(event.target.checked)}>
      <label class="bp-checkbox-label" for=${id}>${label}</label>
    </div>`;
  },

  combobox: ({ label, options = [], value, disabled = false, onChange }) =>
    html`<select class="bp-select" aria-label=${label ?? nothing} ?disabled=${disabled} @change=${(event) => onChange?.(event.target.value)}>
      ${options.map((option) => html`<option value=${option.value} ?selected=${option.value === value}>${option.label ?? option.value}</option>`)}
    </select>`,

  textbox: ({ label, placeholder, value = '', disabled = false, onInput, onSubmit }) =>
    html`<input class="bp-input" type="text" aria-label=${label ?? nothing} placeholder=${placeholder ?? nothing} .value=${value} ?disabled=${disabled}
      @input=${(event) => onInput?.(event.target.value)}
      @keydown=${(event) => { if (event.key === 'Enter') onSubmit?.(event.target.value); }}>`,

  list: ({ label, items = [] }) =>
    html`<ul class="bp-list" aria-label=${label ?? nothing}>${items.map((item) => html`<li>${item}</li>`)}</ul>`,

  // A list without bullets, each line with its time as a hint.
  log: ({ label, items = [] }) =>
    html`<ol class="bp-list bp-list-plain bp-log" role="log" aria-label=${label ?? nothing}>${items.map((item) => html`<li data-kind=${item.kind ?? nothing}>${
      item.time ? html`<time class="bp-hint-text" datetime=${item.time}>${new Date(item.time).toLocaleTimeString()}</time> ` : nothing}${
      item.author ? html`<strong>${item.author}</strong> ` : nothing}${item.text ?? ''}${
      item.note ? html` <span class="bp-hint-text">${item.note}</span>` : nothing}</li>`)}</ol>`,

  status: ({ label, description }) =>
    html`<div class="bp-status" role="status">
      <div class="bp-status-body"><p class="bp-status-text"><strong>${label}</strong>${description ? html` ${description}` : nothing}</p></div>
    </div>`,

  note: ({ heading, body }) =>
    html`<div class="bp-note" role="note">
      <div class="bp-note-body"><h3 class="bp-note-heading">${heading}</h3><div class="bp-note-text">${body}</div></div>
    </div>`,

  group: ({ label, control, hint }) =>
    html`<div class="bp-group"><span class="bp-label">${label}</span>${hint ? html`<span class="bp-hint">${hint}</span>` : nothing} ${control}</div>`,
});

/** Styles for the classes the set uses, in the site's theme colors (`--color-*`, lib/site-colors.js). */
export const RENDERERS_STYLE = `
  .bp-button { display: inline-block; margin: .25rem .5rem .25rem 0; padding: .6rem 1.1rem; border: 0; border-radius: .25rem;
    background: var(--color-primary); color: #fff; font: inherit; font-weight: 700; line-height: 1; cursor: pointer; }
  .bp-button:hover { background: var(--color-secondary); }
  .bp-button:focus-visible, .bp-input:focus-visible, .bp-select:focus-visible, .bp-checkbox-input:focus-visible {
    outline: .25rem solid var(--color-secondary-light); outline-offset: 0; }
  .bp-button:disabled { background: var(--color-base-lightest); color: var(--color-base-light); cursor: not-allowed; }
  .bp-input, .bp-select { box-sizing: border-box; height: 2.5rem; padding: .5rem; border: 1px solid var(--color-base); border-radius: 0;
    background: #fff; color: var(--color-base); font: inherit; max-width: 30rem; }
  .bp-input:disabled, .bp-select:disabled { background: var(--color-base-lightest); color: var(--color-base-light); }
  .bp-group { margin: .5rem 0; }
  .bp-label { display: block; margin: 0 0 .25rem; font-weight: 600; color: var(--color-base); }
  .bp-hint-text, .bp-hint { color: var(--color-base-light); font-size: .9em; }
  .bp-hint { display: block; margin: 0 0 .25rem; }
  .bp-checkbox { display: flex; align-items: center; gap: .5rem; margin: .5rem 0; }
  .bp-checkbox-input { width: 1.25rem; height: 1.25rem; margin: 0; accent-color: var(--color-primary); }
  .bp-list { margin: .5rem 0; padding-left: 1.5rem; }
  .bp-list-plain { list-style: none; padding-left: 0; }
  .bp-log > li { padding: .35rem 0; border-bottom: 1px solid var(--color-base-lightest); }
  .bp-log > li[data-kind="gap"], .bp-log > li[data-kind="pause"] { color: var(--color-base-light); font-style: italic; }
  .bp-status { margin: .5rem 0; border-left: .5rem solid var(--color-info); background: var(--color-info-lighter); color: var(--color-base); }
  .bp-status-body { padding: .5rem 1rem; }
  .bp-status-text { margin: 0; }
  .bp-note { margin: .5rem 0; padding: 1rem 1.25rem; border: 1px solid var(--color-secondary-light); border-radius: .25rem;
    background: var(--color-secondary-lighter); }
  .bp-note-heading { margin: 0 0 .5rem; font-size: 1.1rem; }
`;
