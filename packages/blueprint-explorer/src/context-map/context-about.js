/**
 * What a context's overview says about it: its APIs' descriptions, the
 * scenarios and playground that show it working, and the files it's made
 * from. A context is a domain, the `x-domain` its documents declare.
 */

import { COLORS } from '../lib/theme.js';
import { esc } from '../lib/html.js';
import { renderMarkdown } from '../lib/markdown.js';
import { specSourcePairs } from '../lib/paths.js';
import { POINTER } from '../lib/hidden-sections.js';
import { NEEDS_ENVIRONMENTS } from '../lib/environment-script.js';
import { toursIn } from '../try-it/build.js';
import { conversationCapability } from '../playground/build.js';

/** A path or URL's file name. */
const fileOf = (path) => String(path ?? '').split(/[?#]/)[0].split('/').pop();

/**
 * @param {object} opts
 * @param {import('@codeforamerica/blueprint-core').Doc[]} opts.docs - The build
 * @param {object} opts.config - The site's settings
 * @param {string} opts.domain - As the documents name it, such as `decision-support`
 * @returns {{ about: string, sources: string }} HTML for the overview's two sections; empty when it has none
 */
export function contextAbout({ docs, config, domain }) {
  const apis = docs.filter((doc) => doc.type === 'openapi' && (doc.content?.info?.['x-domain'] ?? doc.domain) === domain);
  const files = new Set(apis.map((doc) => fileOf(doc.relativePath)));

  // Each API's description, under its title when the context has several.
  const described = apis.filter((doc) => doc.content?.info?.description);
  const descriptions = described.map((doc) => {
    const { title, description } = doc.content.info;
    return apis.length === 1
      ? `<div style="max-width:720px;">${renderMarkdown(description)}</div>`
      : `<div style="max-width:720px;margin-bottom:1rem;"><h3 style="font-size:0.875rem;font-weight:800;color:${COLORS.darkBlue};margin-bottom:0.25rem;">${esc(title ?? fileOf(doc.relativePath))}</h3>${renderMarkdown(description)}</div>`;
  }).join('');

  // The scenarios that call its APIs: each lists them in sourceDescriptions,
  // but for one it marks x-internal, which it only uses along the way.
  const scenarios = toursIn(docs).filter((tour) => docs.find((d) => d.relativePath === tour.path)?.content?.sourceDescriptions
    ?.some((source) => source.type === 'openapi' && source['x-internal'] !== true && files.has(fileOf(source.url))));
  // And the playground's conversation, for the APIs of the capability it's
  // part of (playground/build.js), to try it live.
  const capability = config.playground?.moments?.conversation ? conversationCapability(docs) : null;
  const tryLive = capability && apis.some((doc) => doc.capability === capability && !doc.adapter)
    ? ` <a ${POINTER} ${NEEDS_ENVIRONMENTS} href="../playground/conversation.html">Try it live in the playground</a>`
    : '';
  const seeIt = scenarios.length || tryLive
    ? `<p style="margin:.5rem 0 0;font-size:14px;">${scenarios.length ? `<span ${POINTER} ${NEEDS_ENVIRONMENTS}>See it work: ${scenarios.map(({ path, title }) => `<a href="../scenarios/index.html#tour=${encodeURIComponent(path)}">${esc(title)}</a>`).join(', ')}.</span>` : ''}${tryLive}</p>`
    : '';

  const sources = specSourcePairs(domain, docs, {}, config.repo ?? null).map(([label, file, href]) =>
    `<li>${esc(label)}: ${href ? `<a href="${esc(href)}"><code>${esc(file)}</code></a>` : `<code>${esc(file)}</code>`}</li>`).join('');

  return {
    about: descriptions || seeIt ? `${descriptions}${seeIt}` : '',
    sources: sources ? `<ul style="list-style:none;padding:0;margin:0;font-size:13px;line-height:1.9;">${sources}</ul>` : '',
  };
}
