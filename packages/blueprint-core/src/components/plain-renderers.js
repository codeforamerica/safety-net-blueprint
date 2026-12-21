/**
 * The plain renderer set: each building block (BUILDING_BLOCKS) as plain HTML
 * elements with no classes, for the page's own CSS to style. Components use
 * it for any block the page's renderer set doesn't supply.
 */

import { html, nothing } from 'lit';

export const plainRenderers = Object.freeze({
  button: ({ label, disabled = false, onPress }) =>
    html`<button type="button" ?disabled=${disabled} @click=${() => onPress?.()}>${label}</button>`,

  combobox: ({ label, options = [], value, onChange }) =>
    html`<select aria-label=${label ?? nothing} @change=${(event) => onChange?.(event.target.value)}>
      ${options.map((option) => html`<option value=${option.value} ?selected=${option.value === value}>${option.label ?? option.value}</option>`)}
    </select>`,

  textbox: ({ label, placeholder, value = '', onInput, onSubmit }) =>
    html`<input type="text" aria-label=${label ?? nothing} placeholder=${placeholder ?? nothing} .value=${value}
      @input=${(event) => onInput?.(event.target.value)}
      @keydown=${(event) => { if (event.key === 'Enter') onSubmit?.(event.target.value); }}>`,

  list: ({ label, items = [] }) =>
    html`<ul aria-label=${label ?? nothing}>${items.map((item) => html`<li>${item}</li>`)}</ul>`,

  status: ({ label, description }) =>
    html`<p role="status"><strong>${label}</strong>${description ? html` ${description}` : nothing}</p>`,

  note: ({ heading, body }) =>
    html`<section role="note"><h3>${heading}</h3>${body}</section>`,

  group: ({ label, control, hint }) =>
    html`<label>${label} ${control}${hint ? html` ${hint}` : nothing}</label>`,
});
