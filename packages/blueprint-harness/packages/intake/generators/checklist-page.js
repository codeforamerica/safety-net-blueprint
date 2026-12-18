#!/usr/bin/env node
/**
 * A printable page for each of the set's intake checklists, listing its items
 * for someone to tick off. The build runs this in its build:validate phase
 * (blueprint.yaml, generators), once the set passes validation, and writes
 * each page as checklists/SLUG.html; a page isn't a contract, so it doesn't
 * join the set.
 *
 * A set that wants its own page replaces this generator with one of its own:
 * see the harness's contracts/overlays/checklist-page.yaml.
 */

const CHECKLIST = 'https://blueprint.codeforamerica.org/harness/intake/schemas/checklist-schema.yaml';

let text = '';
for await (const chunk of process.stdin) text += chunk;
const { docs } = JSON.parse(text);

const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const files = docs
  .filter((doc) => doc.content?.$schema === CHECKLIST && doc.content.domain === 'intake')
  .map(({ content: { name, items } }) => ({
    path: `checklists/${slug(name)}.html`,
    content: `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${escape(name)}</title></head>
<body>
<h1>${escape(name)}</h1>
<ul>
${items.map((item) => `<li>&#9744; ${escape(item.label)}${item.required ? ' (required)' : ''}</li>`).join('\n')}
</ul>
</body>
</html>
`,
  }));

process.stdout.write(JSON.stringify(files));
