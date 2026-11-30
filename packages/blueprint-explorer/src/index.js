/**
 * The explorer: buildSite builds a site from a build, every page or one.
 *
 * The other exports build one page or step each, and are deprecated:
 * buildSite({ only }) builds one page, and releases the build itself.
 */

import { buildSite } from './site.js';
import { build as annotationsExplorer } from './annotations-explorer/build.js';
import { build as contextMap } from './context-map/build.js';
import { build as dataDictionaries } from './data-dictionaries/build.js';
import { build as stateMachineDocs } from './state-machine-docs/build.js';
import { build as rulesDocs } from './rules-docs/build.js';
import { build as eventCatalog } from './event-catalog.js';
import { build as apiReference } from './api-reference.js';
import { build as tryIt } from './try-it/build.js';
import { build as hub } from './hub.js';
import { bundleSiteRouting as siteRouting } from './lib/site-routing.js';
import { releaseEnvironment as writeRelease } from './lib/environments.js';
import { warnDeprecated } from './lib/flags.js';

export { buildSite };

/** A former export that still works, warning that buildSite replaces it. */
const deprecated = (name, fn, instead = 'buildSite, whose only option builds one page') => (...args) => {
  warnDeprecated(name, instead);
  return fn(...args);
};

/** @deprecated Use buildSite({ only: 'annotations-explorer' }). */
export const buildAnnotationsExplorer = deprecated('buildAnnotationsExplorer', annotationsExplorer);
/** @deprecated Use buildSite({ only: 'context-map' }). */
export const buildContextMap = deprecated('buildContextMap', contextMap);
/** @deprecated Use buildSite({ only: 'data-dictionaries' }). */
export const buildDataDictionaries = deprecated('buildDataDictionaries', dataDictionaries);
/** @deprecated Use buildSite({ only: 'state-machine-docs' }). */
export const buildStateMachineDocs = deprecated('buildStateMachineDocs', stateMachineDocs);
/** @deprecated Use buildSite({ only: 'rules-docs' }). */
export const buildRulesDocs = deprecated('buildRulesDocs', rulesDocs);
/** @deprecated Use buildSite({ only: 'event-catalog' }). */
export const buildEventCatalog = deprecated('buildEventCatalog', eventCatalog);
/** @deprecated Use buildSite({ only: 'api-reference' }). */
export const buildApiReference = deprecated('buildApiReference', apiReference);
/** @deprecated Use buildSite({ only: 'scenarios' }). */
export const buildTryIt = deprecated('buildTryIt', tryIt);
/** @deprecated buildSite builds the hub with every page. */
export const buildHub = deprecated('buildHub', hub, 'buildSite, which builds the hub');
/** @deprecated buildSite bundles the site's routing. */
export const bundleSiteRouting = deprecated('bundleSiteRouting', siteRouting, 'buildSite, which bundles the routing');
/** @deprecated buildSite releases the build itself. */
export const releaseEnvironment = deprecated('releaseEnvironment', writeRelease, 'buildSite, which releases the build itself');
