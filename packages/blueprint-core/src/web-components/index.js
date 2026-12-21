/**
 * What every contract package's UI components share: the keys a page
 * provides the API clients and the renderer set under, the building blocks a
 * renderer set supplies, the plain renderer set, the base the components
 * extend, the event they fire when a call fails, and the controller they
 * follow events with. See
 * docs/architecture/package-components.md.
 *
 * Its own subpath export, `@codeforamerica/blueprint-core/web-components`, so a
 * consumer that never uses the components does not load it, nor need Lit and
 * `@lit/context`, which are optional peer dependencies: install them to use
 * it.
 */

export { clientsContext, renderersContext } from './context.js';
export { BUILDING_BLOCKS } from './building-blocks.js';
export { plainRenderers } from './plain-renderers.js';
export { BlueprintElement, errorEvent } from './blueprint-element.js';
export { EventStream } from './event-stream.js';
