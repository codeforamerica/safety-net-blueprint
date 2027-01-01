// The environments released, the first the default, put together by the Explorer.
globalThis.BlueprintExplorer ??= {};
globalThis.BlueprintExplorer.environments = [{"name":"dev-browser","notice":{"type":"warning","label":"Sandbox","html":"Fictional data only. Calls go to a mock in your browser, not a real server."}},{"name":"dev-browser-hybrid","notice":{"type":"warning","label":"Sandbox","html":"Fictional data only. Calls go to a mock in your browser, and signing in uses a stand-in."},"signIn":true},{"name":"dev-localhost","notice":{"type":"info","label":"This machine","html":"Calls go to a server on this machine at localhost:1080, such as the mock server (npm run mock:start)."}}];
// The top bar that shows them (try-it/top-bar.js).
(() => {
  // packages/blueprint-explorer/src/try-it/environments.js
  var environmentScope = (scope2, name) => `${scope2}#${encodeURIComponent(name)}`;
  var CHOSEN = "blueprint-mock-environment:";
  var SWITCHING = "blueprint-mock-switching:";

  // packages/blueprint-explorer/src/try-it/signed-in.js
  var keyFor = (scope2) => `blueprint-mock-sign-in:${scope2}`;
  var SIGNED_IN_EVENT = "blueprint-sign-in";
  function signedIn({ scope: scope2 }) {
    try {
      const kept = JSON.parse(sessionStorage.getItem(keyFor(scope2)) ?? "null");
      if (!kept?.accessToken) return null;
      if (kept.expiresAt && Date.parse(kept.expiresAt) <= Date.now()) return null;
      return kept;
    } catch {
      return null;
    }
  }
  function signOut({ scope: scope2 }) {
    try {
      sessionStorage.removeItem(keyFor(scope2));
    } catch {
    }
    dispatchEvent(new Event(SIGNED_IN_EVENT));
  }

  // packages/blueprint-explorer/src/try-it/top-bar.js
  var root;
  var scope;
  var el = (tag, text = "", attributes = {}) => Object.assign(document.createElement(tag), text ? { textContent: text } : {}, attributes);
  function picked() {
    const listed = globalThis.BlueprintExplorer?.environments ?? [];
    let name = null;
    try {
      name = sessionStorage.getItem(CHOSEN + scope);
    } catch {
    }
    return { listed, chosen: listed.find((environment) => environment.name === name) ?? listed[0] };
  }
  function picker(listed, chosen) {
    const select = el("select", "", { id: "environment-picker", title: "Where calls are sent. Each environment keeps its own records." });
    for (const { name } of listed) select.append(new Option(name, name));
    select.value = chosen.name;
    select.onchange = () => {
      try {
        sessionStorage.setItem(CHOSEN + scope, select.value);
        sessionStorage.setItem(SWITCHING + scope, "1");
      } catch {
      }
      location.reload();
    };
    const label = el("label", "Environment ", { id: "environment-label" });
    label.append(select);
    return label;
  }
  var runtime = () => globalThis.BlueprintMock ? Promise.resolve() : new Promise((resolve, reject) => document.head.append(
    el("script", "", { src: new URL("mock/mock.js", root).href, onload: resolve, onerror: reject })
  ));
  function signIn(chosen, redraw) {
    const where = { scope: environmentScope(scope, chosen.name) };
    const who = signedIn(where);
    const box = el("span", "", { id: "environment-sign-in" });
    const said = el("span", who ? `Signed in as ${who.name}` : "Not signed in", { className: "who" });
    const button = el("button", who ? "Sign out" : "Sign in", { type: "button" });
    button.onclick = async () => {
      if (who) {
        signOut(where);
        return;
      }
      button.disabled = true;
      try {
        await runtime();
        await globalThis.BlueprintMock.signInFromHeader(await globalThis.BlueprintMock.inEnvironment({ scope }));
      } catch (error) {
        said.textContent = `Not signed in: ${error.message}.`;
        button.disabled = false;
        return;
      }
      redraw();
    };
    box.append(said, button);
    return box;
  }
  function notice({ type, label, html }) {
    const strip = el("div", "", { className: "site-notice" });
    strip.setAttribute("role", "note");
    strip.dataset.type = type;
    if (label) strip.append(el("strong", label));
    strip.insertAdjacentHTML("beforeend", html);
    return strip;
  }
  var STYLE = `
  #environment-picker, #environment-sign-in button { font: 600 var(--text-xs) var(--font-sans); color: #fff; background: var(--color-primary);
    border: 1px solid rgba(255,255,255,.3); border-radius: 4px; padding: 2px 6px; cursor: pointer; }
  #environment-label { display: inline-flex; align-items: center; gap: 6px; font: var(--text-xs) var(--font-sans); color: var(--color-secondary-light); }
  #environment-sign-in { display: inline-flex; align-items: center; gap: 8px; font: var(--text-xs) var(--font-sans); }
  #environment-sign-in .who { color: var(--color-secondary-light); }
  #environment-sign-in button:disabled { opacity: .5; cursor: default; }
  .site-notice { padding: .45rem 1rem; font: var(--text) var(--font-sans); color: var(--color-base); }
  .site-notice strong { display: inline-block; margin-right: .6rem; padding: 0 .45rem; border-radius: 3px; font-size: var(--text-xs);
    text-transform: uppercase; letter-spacing: .03em; color: #fff; }
  .site-notice[data-type="info"] { background: var(--color-info-lighter); border-bottom: 2px solid var(--color-info); }
  .site-notice[data-type="info"] strong { background: var(--color-info); }
  .site-notice[data-type="warning"] { background: var(--color-warning-lighter); border-bottom: 2px solid var(--color-warning); }
  .site-notice[data-type="warning"] strong { background: var(--color-warning); color: var(--color-base); }
  .site-notice[data-type="emergency"] { background: var(--color-emergency); color: #fff; }
  .site-notice[data-type="emergency"] strong { background: #fff; color: var(--color-emergency); }
`;
  function draw() {
    const { listed, chosen } = picked();
    if (!chosen) return;
    const controls = document.querySelector(".page-controls");
    if (controls) {
      for (const old of controls.querySelectorAll("#environment-label, #environment-sign-in")) old.remove();
      if (chosen.signIn) controls.prepend(signIn(chosen, draw));
      if (listed.length > 1) controls.prepend(picker(listed, chosen));
    }
    if (chosen.notice && !document.querySelector(".site-notice")) document.body.prepend(notice(chosen.notice));
  }
  if (typeof document !== "undefined") {
    root = new URL("./", document.currentScript.src).href;
    scope = new URL("mock/", root).href;
    document.head.append(el("style", STYLE));
    draw();
    addEventListener(SIGNED_IN_EVENT, draw);
  }
})();
