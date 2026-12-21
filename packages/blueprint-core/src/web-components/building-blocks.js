/**
 * The building blocks a renderer set supplies, each with what it's given. A
 * component draws only with these, so a design system draws every package's
 * components by supplying them. Each is named for the WAI-ARIA role of what it
 * draws (https://www.w3.org/TR/wai-aria-1.2/#role_definitions), the one
 * standard vocabulary for what a piece of UI is, apart from any design system.
 * What each is given is ours. More are added as a component needs them.
 *
 * Each block is a function of one object, with these properties, returning a
 * Lit template:
 *
 *   button    label, disabled, onPress()
 *   checkbox  label, checked, disabled, onChange(checked)
 *   combobox  label, options: { value, label }[], value, disabled, onChange(value)
 *   textbox   label, placeholder, value, disabled, onInput(text), onSubmit(text), on Enter
 *   list      label, items: templates
 *   log       label, items: { kind, time, author, text, note }[], in order, such as
 *             a transcript's lines; time is ISO 8601
 *   status    label, description
 *   note      heading, body: a template
 *   group     label, control: a template, hint
 */
export const BUILDING_BLOCKS = Object.freeze({
  button: ['label', 'disabled', 'onPress'],
  checkbox: ['label', 'checked', 'disabled', 'onChange'],
  combobox: ['label', 'options', 'value', 'disabled', 'onChange'],
  textbox: ['label', 'placeholder', 'value', 'disabled', 'onInput', 'onSubmit'],
  list: ['label', 'items'],
  log: ['label', 'items'],
  status: ['label', 'description'],
  note: ['heading', 'body'],
  group: ['label', 'control', 'hint'],
});
