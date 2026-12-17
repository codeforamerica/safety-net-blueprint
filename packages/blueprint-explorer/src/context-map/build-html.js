#!/usr/bin/env node
/**
 * build-html.js
 *
 * Generates the overview's standalone HTML page from its fragment: the SVG,
 * fitDiagram(), and data-navigate click handling, each domain opening its
 * context page (context-page.js).
 *
 * Usage:
 *   node build-html.js [distDir] [outDir]
 */

import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync } from 'fs';
import { resolve, dirname, basename, extname } from 'path';
import { fileURLToPath } from 'url';
import { COLORS, FONT } from '../lib/theme.js';
import { breadcrumb } from '../lib/html.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// srcDir: where render.js wrote the fragments
// outDir: where to write per-page HTML files
const args       = process.argv.slice(2);
const nameArg    = args.find(a => a.startsWith('--name='));
const positional = args.filter(a => !a.startsWith('--'));
const srcDir     = positional[0] ? resolve(positional[0]) : resolve(__dirname, '../dist');
const outDir     = positional[1] ? resolve(positional[1]) : resolve(__dirname, '..');
const projectName = nameArg ? nameArg.slice('--name='.length) : 'Blueprint';
mkdirSync(outDir, { recursive: true });
readdirSync(outDir).filter(f => f.endsWith('.html')).forEach(f => rmSync(resolve(outDir, f)));

// ── Nav definition — the pages that were generated ───────────────────────────

const availableFiles = new Set(
  readdirSync(srcDir)
    .filter(f => extname(f) === '.html')
    .map(f => basename(f, '.html'))
);

// Derived, not listed. A `nav:` block in the diagram config named six domain
// pages; the contracts had eleven, so five were generated and unreachable.
// Every page that exists gets an entry, and a domain added to the contracts
// needs nobody to remember this file.
const navItems = [
  ...(availableFiles.has('domains') ? [{ file: 'domains', label: 'Overview' }] : []),
  ...[...availableFiles]
    .filter(f => f.startsWith('domain_'))
    .sort()
    .map(f => ({
      file: f,
      label: f.replace(/^domain_/, '').replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
    })),
];

// ── Discover all fragment files to generate pages for ────────────────────────

const fragmentFiles = readdirSync(srcDir)
  .filter(f => extname(f) === '.html' && !f.startsWith('flow_') && f !== 'context-map.html');

// ── Page generator ───────────────────────────────────────────────────────────

function buildNav(currentFile) {
  const links = navItems.map(item => {
    const isActive = item.file === currentFile;
    const style = isActive
      ? `color:white;background:rgba(255,255,255,0.15);border-radius:4px;padding:0.25rem 0.5rem;`
      : `color:${COLORS.lightBlue};border-radius:4px;padding:0.25rem 0.5rem;`;
    if (isActive) {
      return `<span style="${style};font-size:12px;font-family:${FONT};">${item.label}</span>`;
    }
    return `<a href="${item.file}.html" style="${style};font-size:12px;text-decoration:none;font-family:${FONT};">${item.label}</a>`;
  });

  return `<nav style="background:${COLORS.darkBlue};border-bottom:3px solid ${COLORS.midBlue};padding:0 1.5rem;display:flex;align-items:center;gap:0.25rem;height:48px;overflow-x:auto;">
  ${links.join('\n  ')}
</nav>`;
}

function buildPage(fragmentName, svgContent) {
  const nav = navItems.length > 1 ? buildNav(fragmentName) : '';
  const navItem = navItems.find(n => n.file === fragmentName);
  const pageTitle = navItem ? navItem.label : fragmentName;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>${projectName} \u2014 Context Map \u2014 ${pageTitle}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: ${FONT}; background: ${COLORS.bg}; }
    #container { padding: 16px 0; overflow-x: hidden; }
    #map-wrapper { background: white; box-shadow: 0 2px 16px rgba(0,0,0,0.10); overflow: hidden; width: 1400px; transform-origin: top left; }
  </style>
</head>
<body>
  ${breadcrumb([{ label: 'Context Map', href: 'domains.html' }, { label: pageTitle }])}
  ${nav}
  <div id="container">
    <div id="map-wrapper">
      ${svgContent}
    </div>
  </div>

  <script>
    const wrapper = document.getElementById('map-wrapper');

    // Scale the diagram to fill the available viewport width.
    function fitDiagram() {
      var vw = document.documentElement.clientWidth || window.innerWidth || 1400;
      var scale = Math.min(1, vw / 1400);
      wrapper.style.transform = 'scale(' + scale + ')';
      wrapper.style.marginBottom = Math.round(wrapper.offsetHeight * (scale - 1)) + 'px';
    }

    // Wire up data-navigate click targets to navigate to the corresponding page.
    document.querySelectorAll('[data-navigate]').forEach(function(el) {
      el.style.cursor = 'pointer';
      el.addEventListener('click', function() {
        location.href = el.getAttribute('data-navigate') + '.html';
      });
    });

    fitDiagram();
    window.addEventListener('resize', fitDiagram);
  </script>
</body>
</html>`;
}

// ── Generate one page per fragment ───────────────────────────────────────────

for (const fragmentFile of fragmentFiles) {
  const fragmentName = basename(fragmentFile, '.html');
  const svgContent   = readFileSync(resolve(srcDir, fragmentFile), 'utf8');
  const pageHtml     = buildPage(fragmentName, svgContent);
  const outPath      = resolve(outDir, fragmentFile);

  writeFileSync(outPath, pageHtml, 'utf8');
  console.error(`Written: ${outPath}`);
}
