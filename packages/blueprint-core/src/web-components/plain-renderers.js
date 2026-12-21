/**
 * The plain renderer set: each building block (BUILDING_BLOCKS) as plain HTML
 * elements with no classes, for the page's own CSS to style; a log's items
 * carry their kind as data-kind. Components use
 * it for any block the page's renderer set doesn't supply.
 */

import { html, nothing } from 'lit';

export const plainRenderers = Object.freeze({
  button: ({ label, disabled = false, onPress }) =>
    html`<button type="button" ?disabled=${disabled} @click=${() => onPress?.()}>${label}</button>`,

  checkbox: ({ label, checked = false, disabled = false, onChange }) =>
    html`<label><input type="checkbox" .checked=${checked} ?disabled=${disabled} @change=${(event) => onChange?.(event.target.checked)}> ${label}</label>`,

  combobox: ({ label, options = [], value, disabled = false, onChange }) =>
    html`<select aria-label=${label ?? nothing} ?disabled=${disabled} @change=${(event) => onChange?.(event.target.value)}>
      ${options.map((option) => html`<option value=${option.value} ?selected=${option.value === value}>${option.label ?? option.value}</option>`)}
    </select>`,

  textbox: ({ label, placeholder, value = '', disabled = false, onInput, onSubmit }) =>
    html`<input type="text" aria-label=${label ?? nothing} placeholder=${placeholder ?? nothing} .value=${value} ?disabled=${disabled}
      @input=${(event) => onInput?.(event.target.value)}
      @keydown=${(event) => { if (event.key === 'Enter') onSubmit?.(event.target.value); }}>`,

  list: ({ label, items = [] }) =>
    html`<ul aria-label=${label ?? nothing}>${items.map((item) => html`<li>${item}</li>`)}</ul>`,

  log: ({ label, items = [] }) =>
    html`<ol role="log" aria-label=${label ?? nothing}>${items.map((item) => html`<li data-kind=${item.kind ?? nothing}>${
      item.time ? html`<time datetime=${item.time}>${new Date(item.time).toLocaleTimeString()}</time> ` : nothing}${
      item.author ? html`<strong>${item.author}</strong> ` : nothing}${item.text ?? ''}${
      item.note ? html` <em>${item.note}</em>` : nothing}</li>`)}</ol>`,

  status: ({ label, description }) =>
    html`<p role="status"><strong>${label}</strong>${description ? html` ${description}` : nothing}</p>`,

  note: ({ heading, body }) =>
    html`<section role="note"><h3>${heading}</h3>${body}</section>`,

  group: ({ label, control, hint }) =>
    html`<label>${label} ${control}${hint ? html` ${hint}` : nothing}</label>`,
});
