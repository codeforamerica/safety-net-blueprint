/**
 * The stories in a Component Story Format module
 * (https://storybook.js.org/docs/api/csf): its default export says which
 * component they're for, and each named export is a story, its args merged
 * over the file's and its render, if any, the file's when it has none. Read
 * by the build, for each story's code, and by the page, to run it and redo
 * its code when its values change.
 */

import { esc } from './html.js';

/**
 * @param {object} module - A stories file's exports
 * @returns {{ component: string|undefined, stories: Array<{ exportName: string, story: { name?: string, args: object, render?: Function } }> }}
 */
export function storiesIn(module) {
  const meta = module.default ?? {};
  const stories = Object.entries(module)
    .filter(([exportName, story]) => exportName !== 'default' && story && typeof story === 'object')
    .map(([exportName, story]) => ({
      exportName,
      story: {
        ...story,
        args: { ...meta.args, ...story.args },
        render: story.render ?? meta.render,
      },
    }));
  return { component: meta.component, stories };
}

/** A value as an attribute's: true is the attribute alone, false and null leave it out, a list is its items separated by spaces, as `class` is. */
function attribute(name, value) {
  if (value === true) return ` ${name}`;
  if (value === false || value == null || value === '') return '';
  return ` ${name}="${esc(Array.isArray(value) ? value.join(' ') : String(value))}"`;
}

/**
 * A story's markup, as a page would write it. A story with no render is its
 * component's tag with each arg as the attribute the manifest maps it to; one
 * with a render is its template with its values in, as Storybook shows a Lit
 * story's source.
 *
 * @param {object} story - From storiesIn
 * @param {string} tag - The component it's for
 * @param {Array<{ name: string, fieldName?: string }>} attributes - The component's, as its manifest declares them
 */
export function storyCode(story, tag, attributes = []) {
  if (story.render) {
    const { strings, values } = story.render(story.args);
    const text = (value) => esc(Array.isArray(value) ? value.join(' ') : String(value ?? ''));
    // An attribute's value in quotes, as the args' are written.
    const value = (part, i) => (i >= values.length ? '' : part.endsWith('=') ? `"${text(values[i])}"` : text(values[i]));
    const markup = strings.reduce((out, part, i) => out + part + value(part, i), '');
    // Its lines as written, without the template's own indent.
    const lines = markup.replace(/^\n/, '').replace(/\s+$/, '').split('\n');
    const indent = Math.min(...lines.filter((line) => line.trim()).map((line) => line.match(/^ */)[0].length));
    return lines.map((line) => line.slice(indent)).join('\n');
  }
  const named = new Map(attributes.map((a) => [a.fieldName ?? a.name, a.name]));
  return `<${tag}${Object.entries(story.args).map(([key, value]) => attribute(named.get(key) ?? key, value)).join('')}></${tag}>`;
}
