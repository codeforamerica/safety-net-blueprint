/**
 * The stories on a context's Components tab, each running live on the page's
 * own mock (web-components/build.js): a story with a render draws its
 * template; one without is its component with its args set as properties, as
 * Storybook's web components renderer makes it. Each gets clients of its own,
 * so one story's doings don't reach another's.
 *
 * A story that names a workflow (`parameters.arazzo: { workflowId, actor }`)
 * has it walked beside it, a step at a time, as on the scenarios page
 * (tour.js). A step its component makes, the actor it plays, waits for the
 * component's own call: a person using it, or, when the whole run goes on,
 * the story's play. A value of the story's that names a step's output, as an
 * Arazzo runtime expression such as `$steps.start.outputs.id`, is filled in
 * once that step has run, and the component is drawn once all of them are.
 * Its component starts when its run does, so only the story being tried
 * does anything.
 */

import { extract } from '@codeforamerica/blueprint-core/browser';
import { operationIndex, controlOperations } from '@codeforamerica/blueprint-mock-server/server';
import { storiesIn, storyCode } from '../lib/csf.js';
import { provideClients } from './own-mock.js';
import { ORIGIN } from './start-mock.js';
import { mountTour, stepFetch, startOverButton } from './tour.js';
import { componentCalls } from './component-calls.js';
import { stepsReached, runPlay } from './play.js';
import { logPlayed } from './activity.js';
import { mockChanged } from './control-panel.js';

/**
 * The words a story's component shows from the contracts' annotations, listed
 * in its "Where it comes from" as it reads them: each with its section and
 * key, and the annotations file that says it. It reads them from its
 * client's Annotations (the generated client's), so each one read is noted.
 */
function showWords(figure, clients, docs, sources) {
  const list = figure.querySelector('.story-words');
  if (!list) return;
  const shown = new Set();
  for (const [context, client] of Object.entries(clients)) {
    if (!client?.Annotations) continue;
    const files = docs.filter((doc) => doc.type === 'annotations' && doc.domain === context);
    const note = (section, key, value) => {
      // The file that says it: the last of the context's that has the key,
      // as a set's own annotations come after its packages'.
      const file = files.findLast((doc) => doc.content?.[section]?.[key]) ?? files[0];
      const id = `${context} ${section} ${key}`;
      if (shown.has(id) || !value?.label) return;
      shown.add(id);
      const item = document.createElement('li');
      item.append(Object.assign(document.createElement('strong'), { textContent: value.label }), ' — ');
      item.append(Object.assign(document.createElement('code'), { textContent: `${section}: ${key}` }), ' in ');
      const name = Object.assign(document.createElement(file && sources[file.relativePath] ? 'a' : 'code'), { textContent: file?.relativePath.split('/').pop() ?? context });
      if (name.localName === 'a') Object.assign(name, { href: sources[file.relativePath], target: '_blank', rel: 'noopener' });
      item.append(name);
      list.append(item);
    };
    const annotations = client.Annotations;
    client.Annotations = new Proxy(annotations, {
      get: (target, section) => {
        const entries = target[section];
        if (!entries || typeof entries !== 'object') return entries;
        return new Proxy(entries, { get: (inner, key) => { note(String(section), String(key), inner[key]); return inner[key]; } });
      },
    });
  }
}

/** Whether a value is an Arazzo runtime expression, which a step of the story's workflow fills in. */
const isExpression = (value) => typeof value === 'string' && value.startsWith('$');

/**
 * Run each story the page marks (`.story-live`, naming its package, component
 * and story), with its code, and its workflow where it names one.
 *
 * @param {ParentNode} root
 * @param {{ components: object, contracts: object, mock: () => object, where: object, restart: () => Promise<void>, links?: object }} options -
 *   components: BlueprintComponents (lib/web-components.js), with each package's story modules;
 *   restart: a fresh mock, which a failed step is tried again on (own-mock.js);
 *   links: where a step's files and operations are, as mountTour takes them
 */
export function showStories(root, { components, contracts, mock, where, restart, links = {} }) {
  const docs = extract(contracts, 'docs');
  const operations = () => new Map([...operationIndex(docs), ...controlOperations(mock())]);
  // The workflows' own calls, to the page's mock, as the scenarios page sends them.
  const send = stepFetch((request) => {
    const { pathname, search } = new URL(request.url);
    return mock().fetch(new Request(`${ORIGIN}${pathname}${search}`, request));
  }, where);

  for (const live of root.querySelectorAll('.story-live')) {
    const { package: name, component, story: exportName } = live.dataset;
    const found = (components.stories[name] ?? []).map(storiesIn)
      .find((file) => file.component === component)?.stories.find((each) => each.exportName === exportName)?.story;
    if (!found) continue;
    const attributes = JSON.parse(live.dataset.attributes ?? '[]');
    const figure = live.closest('.story');
    const code = figure.querySelector('.story-code code');
    const workflow = found.parameters?.arazzo;
    const calls = workflow ? componentCalls() : undefined;
    const { clients } = provideClients(live, { components, contracts, mock, where, calls });
    showWords(figure, clients, docs, links.sources ?? {});

    // Its values as they stand: a step's output once the step has run.
    let args = found.args;
    let element;
    // A story with a workflow starts its component when its run starts, so
    // only the story being tried does anything.
    let started = !workflow;
    const waiting = (text) => live.replaceChildren(Object.assign(document.createElement('p'), { className: 'story-waiting', textContent: text }));
    const show = () => {
      if (!started) {
        waiting('Press Run below, or go through it a step at a time, to start it.');
        return showCode();
      }
      const ready = !Object.values(args).some((value) => value === undefined || isExpression(value));
      if (!ready) {
        waiting('Shown once the step that gives its values has run.');
        return showCode();
      }
      live.querySelector(':scope > .story-waiting')?.remove();
      if (found.render) components.render(found.render(args), live);
      else if (element) Object.assign(element, args);
      else live.append(element = Object.assign(document.createElement(component), args));
      showCode();
    };
    // Its code, with a value not filled in yet as the expression that names it.
    const showCode = () => {
      code.textContent = storyCode({ ...found, args: Object.fromEntries(Object.entries(args).map(([key, value]) => [key, value ?? found.args[key]])) }, component, attributes);
    };
    show();
    if (!workflow) continue;

    const doc = docs.find((each) => each.type === 'arazzo' && each.package === name
      && (each.content.workflows ?? []).some((candidate) => candidate.workflowId === workflow.workflowId));
    if (!doc) continue;
    let steps = stepsReached();
    let onward = false;
    let playing = null;
    // Starting over: a new run, the component drawn again from the story's
    // own values, and its play ready to run again. On the same mock, so the
    // other stories keep what they've made.
    const startOver = async () => {
      started = false;
      calls.forget();
      steps = stepsReached();
      playing = null;
      args = found.args;
      element = undefined;
      live.replaceChildren();
      show();
      walk.reset();
    };
    const walk = mountTour(doc, {
      list: figure.querySelector('.story-steps'),
      stage: figure.querySelector('.story-stage'),
      docs,
      fetch: send,
      operations,
      restart,
      workflows: [workflow.workflowId],
      links,
      header: () => startOverButton(startOver, 'Run the story again from its first step'),
      actors: {
        [workflow.actor]: (step, operation) => {
          // The run going on past this step: the play does the component's part.
          if (onward) {
            playing ??= runPlay(found, live, args, steps, (action) => {
              logPlayed(where, { time: new Date().toISOString(), story: found.name ?? exportName, action });
              mockChanged();
            });
          }
          steps.reached(step.stepId);
          return calls.waitFor(operation);
        },
      },
      onRun: (on) => {
        onward = on;
        if (!started) { started = true; show(); }
      },
      onStep: (result, run) => {
        steps.finished(result.stepId);
        args = run.resolve(workflow.workflowId, found.args);
        show();
      },
    });
  }
}
