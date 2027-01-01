/**
 * Shared page layout helpers for all explorer build scripts.
 *
 * twoColumnPage() — the bar across the top, then a centered column: the menu
 *   down the left, with search and the page's place in it, and the page beside
 *   it, scrolling on its own, its breadcrumbs and title at its top.
 *   Used by: api-reference domain pages.
 *
 *
 * Nav markup conventions for twoColumnPage:
 *   - Nav links:       <a class="nav-link" href="#some-id">...</a>
 *   - Section groups:  <div class="nav-section">
 *                        <div class="nav-section-label">Label</div>
 *                        <a class="nav-link" ...>...</a>
 *                      </div>
 *   Active highlighting and search filtering are applied automatically.
 *
 * Content markup conventions for twoColumnPage:
 *   - Top-level anchored sections: <section id="some-id"> or <div id="some-id">
 *     must match the href="#some-id" in nav links so IntersectionObserver can
 *     highlight the correct nav item.
 */

import { COLORS, FONT } from './theme.js';
import { breadcrumb as renderBreadcrumb, SITE_BAR } from './html.js';

// ── Two-column page ───────────────────────────────────────────────────────────

/**
 * @param {object}  opts
 * @param {string}  opts.title          <title> text
 * @param {Array}   opts.breadcrumbs    [{label, href?}] passed to breadcrumb()
 * @param {string}  opts.headerHtml     content of dark title bar below breadcrumb
 * @param {string}  opts.navHtml        sidebar content (use nav-link / nav-section classes)
 * @param {string}  opts.mainHtml       main scrollable content
 * @param {number} [opts.navWidth=260]  sidebar width in px
 * @param {boolean}[opts.navSearch]     add a search box that filters nav-link items
 * @param {string} [opts.extraStyle]    additional CSS
 * @param {string} [opts.extraScript]   additional JS (runs after shared scripts)
 * @param {string} [opts.contextEnd]    what a context's page puts at its tab row's end
 */
export function twoColumnPage({
  title,
  breadcrumbs,
  headerHtml,
  navHtml,
  mainHtml,
  navWidth = 260,
  navSearch = false,
  extraStyle = '',
  extraScript = '',
  contextEnd = '',
}) {
  const searchHtml = navSearch ? `
      <div style="padding:1.2rem 0.8rem 0.2rem 0;flex-shrink:0;">
        <input id="nav-search" type="search" placeholder="Filter…"
          style="width:100%;padding:0.35rem 0.5rem;border:1px solid var(--line);border-radius:4px;background:var(--card);color:var(--ink);font-size:var(--text-sm);outline:none;"
          aria-label="Filter navigation" />
      </div>` : '';

  const searchJs = navSearch ? `
    (function () {
      // Returns only text that is currently visible — skips content inside closed <details>
      function visibleText(node) {
        if (node.nodeType === Node.TEXT_NODE) return node.textContent;
        if (node.tagName === 'DETAILS' && !node.open) {
          const summary = node.querySelector('summary');
          return summary ? summary.textContent : '';
        }
        return [...node.childNodes].map(visibleText).join('');
      }
      function clearHighlights() {
        document.querySelectorAll('#content mark.search-hl').forEach(el => {
          const parent = el.parentNode;
          el.replaceWith(document.createTextNode(el.textContent));
          parent?.normalize();
        });
      }
      // What isn't text to read on the page: code that runs, drawings, and
      // form controls, where a mark would break them.
      const NOT_TEXT = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'SELECT', 'svg']);
      // Only highlight text in visible nodes: not in what the filter hid, nor
      // in closed <details> bodies
      function highlightInElement(root, q) {
        function walk(node) {
          if (node.nodeType === Node.ELEMENT_NODE && (NOT_TEXT.has(node.tagName) || node.hidden || node.style.display === 'none')) return;
          if (node.tagName === 'DETAILS' && !node.open) {
            // Only walk the summary
            const summary = node.querySelector('summary');
            if (summary) walk(summary);
            return;
          }
          if (node.nodeType === Node.TEXT_NODE) {
            const text = node.textContent;
            const lower = text.toLowerCase();
            if (!lower.includes(q)) return;
            const frag = document.createDocumentFragment();
            let last = 0, idx = lower.indexOf(q);
            while (idx !== -1) {
              if (idx > last) frag.appendChild(document.createTextNode(text.slice(last, idx)));
              const mark = document.createElement('mark');
              mark.className = 'search-hl';
              mark.textContent = text.slice(idx, idx + q.length);
              frag.appendChild(mark);
              last = idx + q.length;
              idx = lower.indexOf(q, last);
            }
            if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
            node.parentNode.replaceChild(frag, node);
            return;
          }
          for (const child of [...node.childNodes]) walk(child);
        }
        walk(root);
      }
      document.getElementById('nav-search')?.addEventListener('input', function () {
        const q = this.value.trim().toLowerCase();
        clearHighlights();
        document.querySelectorAll('#content section, #content tbody').forEach(sec => { sec.style.display = ''; });
        document.querySelectorAll('#sidebar .page-nav .nav-link[href^="#"]').forEach(a => {
          const id = a.getAttribute('href').slice(1);
          const el = document.getElementById(id);
          const items = el ? [...el.querySelectorAll('.content-item')] : [];
          const navMatches = !q || a.textContent.toLowerCase().includes(q);
          const anyItemMatches = q && items.some(item => visibleText(item).toLowerCase().includes(q));
          // Section visible if nav label matches, any item matches, or (no items) visible section text matches
          const sectionMatches = !q || navMatches || anyItemMatches ||
            (el && !items.length && visibleText(el).toLowerCase().includes(q));
          a.style.display = sectionMatches ? '' : 'none';
          if (el) {
            el.style.display = sectionMatches ? '' : 'none';
            if (items.length > 0) {
              items.forEach(item => {
                // Show all items when nav label matched; otherwise filter by visible text only
                item.style.display = (!q || navMatches || visibleText(item).toLowerCase().includes(q)) ? '' : 'none';
              });
            }
          }
        });
        // Items no link in the menu leads to, such as an index's rows, by
        // their own text.
        const led = [...document.querySelectorAll('#sidebar .page-nav .nav-link[href^="#"]')]
          .map(a => document.getElementById(a.getAttribute('href').slice(1))).filter(Boolean);
        document.querySelectorAll('#content .content-item').forEach(item => {
          if (led.some(el => el.contains(item))) return;
          item.style.display = (!q || visibleText(item).toLowerCase().includes(q)) ? '' : 'none';
        });
        // A link in the menu to another page shows while its label matches,
        // or while an item shown leads where it does.
        const shownLinks = [...document.querySelectorAll('#content .content-item')]
          .filter(item => item.style.display !== 'none').flatMap(item => [...item.querySelectorAll('a[href]')]);
        document.querySelectorAll('#sidebar .page-nav .nav-link:not([href^="#"])').forEach(a => {
          const same = (link) => link.href === a.href || (!a.hash && link.href.split('#')[0] === a.href);
          a.style.display = (!q || a.textContent.toLowerCase().includes(q) || shownLinks.some(same)) ? '' : 'none';
        });
        // A section or group of rows of items, when the nav links to the
        // items themselves, hides with the last of them.
        document.querySelectorAll('#content section, #content tbody').forEach(sec => {
          const items = [...sec.querySelectorAll('.content-item')];
          if (q && items.length && items.every(item => item.style.display === 'none')) sec.style.display = 'none';
        });
        document.querySelectorAll('#sidebar .page-nav .nav-section').forEach(sec => {
          const any = [...sec.querySelectorAll('.nav-link')].some(a => a.style.display !== 'none');
          sec.style.display = any ? '' : 'none';
        });
        // Groups that fold open while a search shows what's in them, and go
        // back as they were when it's cleared.
        document.querySelectorAll('#sidebar .page-nav details.nav-fold').forEach(d => {
          if (q) { if (d.dataset.wasOpen === undefined) d.dataset.wasOpen = String(d.open); d.open = true; }
          else if (d.dataset.wasOpen !== undefined) { d.open = d.dataset.wasOpen === 'true'; delete d.dataset.wasOpen; }
        });
        if (q) highlightInElement(document.getElementById('content'), q);
        // Say so when nothing matches, rather than leave the page blank.
        const none = document.getElementById('nav-search-none');
        none.hidden = !q || !!document.querySelector('#content mark.search-hl')
          || [...document.querySelectorAll('#sidebar .page-nav .nav-link')].some(a => a.style.display !== 'none');
        none.textContent = 'No matches for \u201c' + this.value.trim() + '\u201d.';
      });
    })();` : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>${title}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { height: 100%; }
    body { font-family: ${FONT}; background: var(--bg); color: var(--ink); display: flex; flex-direction: column; height: 100vh; overflow: hidden; }
    ${FONTS_STYLE}
    details summary::-webkit-details-marker { display: none; }

    /* Full-viewport layout: header pinned, sidebar + content fill remaining height */
    #page-header { flex-shrink: 0; }
    .page-layout { display: flex; flex: 1; min-height: 0; overflow: hidden; width: 100%; max-width: 86rem; margin: 0 auto; padding: 0 1.2rem; }
    #sidebar {
      width: 17rem;
      min-width: 17rem;
      background: var(--bg);
      border-right: 1px solid var(--line);
      color: var(--ink);
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    #sidebar-nav { padding: 0.8rem 0.8rem 1rem 0; overflow-y: auto; flex: 1; min-height: 0; }
    #content { flex: 1; min-width: 0; padding: 1.4rem 0 5rem 2rem; overflow-y: auto; }
    mark.search-hl { background: #fff176; color: inherit; border-radius: 2px; padding: 0 1px; }
    #content [id]:target { scroll-margin-top: 1rem; outline: none; box-shadow: none; }

    ${MENU_STYLE}
    .nav-count {
      font-size: var(--text-xs); font-weight: 400;
      background: rgba(255,255,255,0.15); border-radius: 8px;
      padding: 0.1rem 0.35rem; margin-left: auto;
    }

    /* Interactive element hover states — applied centrally so all tools get consistent behavior */
    .content-item { background: var(--card); }
    .content-item > details > summary:hover { background: var(--soft); }
    details summary:hover { background: var(--soft); }
    [data-expand-id] { transition: opacity 0.1s; }
    [data-expand-id]:hover { opacity: 0.75; }

    /* Deep-link target highlighting — fades out after arrival so it doesn't persist */
    @keyframes target-fade { 0%,60% { background: #fff9c4; } 100% { background: transparent; } }
    [id]:target { scroll-margin-top: 1rem; }
    tr[id]:target td { animation: target-fade 4s ease forwards; }
    .content-item[id]:target > details > summary { animation: target-fade 4s ease forwards; }
    .content-item[id]:target { animation: target-fade 4s ease forwards; }
    .field[id]:target > details > summary, .field[id]:target:not(:has(> details)) { animation: target-fade 4s ease forwards; }

    /* Permalink anchors — hidden until parent is hovered */
    .permalink { opacity: 0; font-size: var(--text-xs); text-decoration: none; color: inherit; transition: opacity 0.1s; }
    tr:hover .permalink,
    .content-item:hover .permalink,
    summary:hover .permalink { opacity: 0.4; }
    ${extraStyle}
  </style>
</head>
<body>
  <div id="page-header">${SITE_BAR}</div>
  <div class="page-layout">
    <nav id="sidebar">
      ${searchHtml}
      <div id="sidebar-nav">
        <!-- site menu --><!-- /site menu -->
        <!-- page menu --><div class="page-nav">${navHtml}</div><!-- /page menu -->
      </div>
    </nav>
    <main id="content">
      <div class="page-head">${breadcrumbs.length ? '' : '<!-- crumbs --><!-- /crumbs -->'}${renderBreadcrumb(breadcrumbs, contextEnd).replace(SITE_BAR, '')}${headerHtml}</div>
      ${navSearch ? `<p id="nav-search-none" hidden style="color:${COLORS.textLight};font-style:italic;"></p>` : ''}
      ${mainHtml}
    </main>
  </div>
  <script>
    // Chevron toggle for <details> — set initial state and keep in sync on toggle
    document.querySelectorAll('details').forEach(d => {
      const ch = d.querySelector('.chevron');
      if (ch) ch.textContent = d.open ? '\u25BC' : '\u25B6';
      d.addEventListener('toggle', () => {
        const ch = d.querySelector('.chevron');
        if (ch) ch.textContent = d.open ? '\u25BC' : '\u25B6';
      });
    });
    // Show less folds its description again (moreHtml), and puts the reader
    // back on Show more, scrolling to it if it is above the window.
    document.addEventListener('click', (event) => {
      const less = event.target.closest('details.more button.show-less');
      if (!less) return;
      const fold = less.closest('details.more');
      fold.open = false;
      const summary = fold.querySelector(':scope > summary');
      summary.focus();
      if (summary.getBoundingClientRect().top < 0) summary.scrollIntoView({ block: 'nearest' });
    });
    // data-expand-id toggles — click any [data-expand-id] element to show/hide the
    // element with the matching id. Works for any target element type (<div>, <tr>, etc.)
    document.querySelectorAll('[data-expand-id]').forEach(btn => {
      const target = document.getElementById(btn.getAttribute('data-expand-id'));
      if (!target) return;
      btn.addEventListener('click', () => {
        const visible = target.style.display !== 'none';
        target.style.display = visible ? 'none' : '';
        const ch = btn.querySelector('.chevron, .chip-arrow');
        if (ch) ch.textContent = visible ? '\u25B6' : '\u25BC';
      });
    });
    // Active nav highlighting — click sets immediately; IntersectionObserver keeps it current on scroll
    (function () {
      const links = Array.from(document.querySelectorAll('#sidebar .page-nav a.nav-link[href^="#"]'));
      if (!links.length) return;
      function setActive(id) {
        links.forEach(a => a.classList.toggle('nav-active', a.getAttribute('href') === '#' + id));
      }
      // Highlight immediately on click so there's instant feedback
      links.forEach(a => a.addEventListener('click', () => setActive(a.getAttribute('href').slice(1))));
      const sections = links
        .map(a => document.getElementById(a.getAttribute('href').slice(1)))
        .filter(Boolean);
      if (!sections.length) return;
      // Opening or closing a row is choosing it: highlight it. Closing one also
      // pulls the next row up into view, which the observer would otherwise
      // take for scrolling to it, so the shift a toggle causes is ignored.
      let toggledAt = 0;
      document.addEventListener('toggle', (event) => {
        const item = event.target.parentElement?.closest('.content-item[id]');
        if (!item || event.target.parentElement !== item || !sections.includes(item)) return;
        toggledAt = performance.now();
        setActive(item.id);
      }, true);
      // The current section is the one at the top of the content area: the
      // last whose top has scrolled up to it. The observer says when sections
      // cross the top of the area, but several can cross at once after a jump,
      // listed in no useful order, so it's worked out from where they are.
      const content = document.getElementById('content');
      const io = new IntersectionObserver(() => {
        if (performance.now() - toggledAt < 400) return;
        const line = content.getBoundingClientRect().top + 60;
        // The sidebar's order needn't be the page's, so it's the lowest top above the line.
        let current = null, best = -Infinity;
        for (const s of sections) {
          const top = s.getBoundingClientRect().top;
          if (s.offsetParent && top <= line && top > best) { current = s; best = top; }
        }
        if (current) setActive(current.id);
      }, { root: content, rootMargin: '0px 0px -70% 0px', threshold: 0 });
      sections.forEach(s => io.observe(s));
      setActive(sections[0].id);
    })();
    ${searchJs}
    // Fragment navigation — body has overflow:hidden so the browser cannot scroll to
    // anchors natively. Read the hash and scroll #content to the target element instead.
    // Back and Forward return #content to where it was, as a browser does for
    // a page that scrolls the window: following a link within the page
    // remembers where #content was in the history entry it leaves.
    (function () {
      let restored = false;
      document.addEventListener('click', (event) => {
        const content = document.getElementById('content');
        // Any link to a place on this page, however its href is written.
        const link = event.target.closest?.('a[href]');
        if (content && link?.hash && link.origin === location.origin && link.pathname === location.pathname) {
          history.replaceState({ ...(history.state ?? {}), contentScroll: content.scrollTop }, '');
        }
      }, true);
      window.addEventListener('popstate', (event) => {
        const content = document.getElementById('content');
        restored = content && typeof event.state?.contentScroll === 'number';
        if (restored) content.scrollTop = event.state.contentScroll;
      });
      function scrollToHash() {
        // Back to a place the reader was: it's already there.
        if (restored) { restored = false; return; }
        const hash = window.location.hash;
        if (!hash) return;
        const el = document.getElementById(decodeURIComponent(hash.slice(1)));
        if (!el) return;
        // A link to a collapsed card (an endpoint, say) should show the card,
        // not its one-line summary — open it and anything it sits inside.
        const own = el.matches('details') ? el : el.querySelector(':scope > details');
        if (own) own.open = true;
        for (let d = el.parentElement?.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
        const content = document.getElementById('content');
        if (!content) { el.scrollIntoView(); return; }
        const top = el.getBoundingClientRect().top - content.getBoundingClientRect().top + content.scrollTop - 16;
        content.scrollTop = top;
      }
      document.addEventListener('DOMContentLoaded', scrollToHash);
      window.addEventListener('hashchange', scrollToHash);
    })();
    ${extraScript}
  </script>
</body>
</html>`;
}

/**
 * The site's two fonts on what a browser gives fonts of its own: code in the
 * code font, and controls in the page's.
 */
/** The thin lines between parts of a page and its menu. */
const LINE = `color-mix(in srgb, ${COLORS.text} 12%, white)`;

/**
 * The menu's look: its links, groups and folds, and the site's menu
 * (site-menu.js) in it. Every page's sidebar has it, and a page with a layout
 * of its own, such as Scenarios (try-it/build.js), puts it in its own.
 */
export const MENU_STYLE = `
    /* Nav links: muted until hovered; the one for where you are, in the link color */
    a.nav-link, span.nav-link {
      display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
      padding: .22rem .45rem; font-size: var(--text); line-height: 1.35; border-radius: 4px;
      color: var(--muted); text-decoration: none;
    }
    a.nav-link:hover { background: var(--soft); color: var(--ink); }
    a.nav-link.nav-active { background: var(--current); color: var(--accent); font-weight: 600; }
    /* The site's menu (site-menu.js): its items, a domain's pages under it, the page it's on, and that page's own menu under it */
    .site-menu { padding-bottom: 0.25rem; }
    .site-menu a.nav-link.nav-current { background: var(--current); color: var(--accent); font-weight: 600; }
    .nav-under { margin: 0.1rem 0 0.4rem 0.6rem; }
    .nav-under:not(:has(a)) { display: none; }
    .nav-apart { margin-top: 0.5rem; border-top: 1px solid var(--line); padding-top: 0.25rem; }
    .page-crumbs a { color: var(--accent); text-decoration: none; }
    #sidebar a.nav-link code { color: inherit; background: transparent; border: none; font-size: var(--text-sm); }
    .nav-section-label {
      font-size: var(--text-xs); font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase;
      color: var(--faint); padding: 0.7rem 0.45rem 0.1rem;
    }
    /* A group's name in a menu in groups (groupedMenu in html.js), and its items under it */
    .nav-link.nav-group { font-weight: 700; color: var(--ink); }
    a.nav-link.nav-group-item { padding-left: 1.1rem; }
    /* A group that folds: its name, with a mark that turns when it's open */
    details.nav-fold > summary { list-style: none; cursor: pointer; display: flex; align-items: center; border-radius: 4px; }
    details.nav-fold > summary:hover { background: var(--soft); }
    details.nav-fold > summary::-webkit-details-marker { display: none; }
    details.nav-fold > summary::before { content: '▸'; color: var(--faint); font-size: var(--text-sm); width: 1.1rem; text-align: center; }
    details.nav-fold[open] > summary::before { content: '▾'; }
    details.nav-fold > summary > .nav-link { flex: 1; padding-left: 0; }
    details.nav-fold > summary > .nav-link:hover { background: none; }
    /* A fold in a domain, Guides or Reference: its name level with the domain's other items, its pages under it */
    details.nav-sub > summary { padding-left: 0.6rem; }
    details.nav-sub > summary > .nav-link.nav-group-item { padding-left: 0; font-weight: 600; }
    a.nav-link.nav-sub-item { padding-left: 2.2rem; }
    /* A fold among a fold's pages, such as Registries among Resources: level with them, its pages under it */
    details.nav-sub details.nav-sub > summary { padding-left: 1.1rem; }
    details.nav-sub details.nav-sub > a.nav-link.nav-sub-item { padding-left: 3.3rem; }
    /* A group inside a section: indented under it, so it reads as part of the section */
    details.nav-subsection > summary { padding-left: 0.5rem; }
    .nav-link.nav-subgroup { font-weight: 600; }
`;

const FONTS_STYLE = 'code, pre, kbd, samp { font-family: var(--font-mono); } button, input, select, textarea { font-family: inherit; }';

// ── Single-column page ────────────────────────────────────────────────────────

/**
 * How a single-column page styles its content: links, code and tables. A
 * two-column page of the same kind of content passes it as extraStyle.
 */
/**
 * "Show more", which opens the rest of a description in place, wherever one
 * is cut short. Once open, Show more goes, so the description reads straight
 * through, and Show less at its end folds it again (the page's script).
 * Other small folds that close again, such as a call's steps, share the look.
 */
export const MORE_STYLE = `
  details.more > summary, details.more button.show-less { list-style: none; cursor: pointer; font-size: var(--text-xs); color: ${COLORS.midBlue}; background: none !important; }
  details.more[open] > summary { margin-bottom: 4px; }
  details.more.rest[open] > summary { display: none; }
  details.more button.show-less { display: block; padding: 0; border: 0; font-family: inherit; }`;

/**
 * The rest of a description, behind Show more, with Show less at its end
 * (MORE_STYLE).
 *
 * @param {string} html - What follows the first paragraph, as HTML
 */
export const moreHtml = (html) => `<details class="more rest"><summary>Show more</summary>${html}<button type="button" class="show-less">Show less</button></details>`;

/**
 * The rest of a description after what's shown: behind Show more only when
 * there's more of it than is shown, since a fold hiding less than it shows
 * isn't worth the click. Lengths are of the Markdown, a fair measure of what
 * a reader sees.
 *
 * @param {string} shown - The Markdown shown
 * @param {string} rest - The Markdown after it
 * @param {string} restHtml - The rest, rendered
 * @returns {string}
 */
export const restHtml = (shown, rest, restHtml) => (rest.length > shown.length ? moreHtml(restHtml) : restHtml);

/**
 * A table's look: a line between rows, small capitals over the columns.
 * Within `scope`, a selector, such as a registry's entries; every table when none.
 */
export const tableStyle = (scope = '') => `
    ${scope}table { border-collapse: collapse; width: 100%; }
    ${scope}th { color: var(--faint); font-size: var(--text-xs); font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; padding: 8px 12px; text-align: left; border-bottom: 1px solid var(--line); }
    ${scope}td { padding: 9px 12px; border-bottom: 1px solid var(--line); vertical-align: top; font-size: var(--text); word-break: break-word; overflow-wrap: anywhere; }
    ${scope}tr:last-child td { border-bottom: none; }
    ${scope}tr:hover td { background: var(--soft); }`;

export const CONTENT_STYLE = `
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    code { font-family: var(--font-mono); font-size: .88em; color: inherit; }${tableStyle()}`;
