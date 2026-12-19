#!/usr/bin/env node
/**
 * The harness's own printable page of each intake checklist, in place of
 * intake's: what's required first, then what helps, with a line to say what
 * the person brought. The harness's blueprint.yaml lists it, to run in the
 * build:validate phase, and contracts/overlays/checklist-page.yaml removes
 * intake's from intake's blueprint.yaml. The build writes each page under
 * the harness's own folder, generated/@codeforamerica/blueprint-harness/.
 */

const CHECKLIST = 'https://contracts.codeforamerica.org/harness/intake/schemas/checklist-schema.yaml';

let text = '';
for await (const chunk of process.stdin) text += chunk;
const { docs } = JSON.parse(text);

const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const list = (items) => `<ul>\n${items.map((item) => `<li>&#9744; ${escape(item.label)}</li>`).join('\n')}\n</ul>`;

const files = docs
  .filter((doc) => doc.content?.$schema === CHECKLIST && doc.content.domain === 'intake')
  .map(({ content: { name, items } }) => ({
    path: `checklists/${slug(name)}.html`,
    content: `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${escape(name)}</title></head>
<body>
<h1>${escape(name)}</h1>
<h2>Bring these</h2>
${list(items.filter((item) => item.required))}
<h2>These help, if you have them</h2>
${list(items.filter((item) => !item.required))}
<p>Received by: ______________________ Date: __________</p>
</body>
</html>
`,
  }));

process.stdout.write(JSON.stringify(files));
