/**
 * Overlay resolution: overlay/overlay-resolver.js applies OpenAPI Overlay
 * Specification actions. A set's settings, once an overlay's `config:` block,
 * are in its blueprint.yaml (build/settings.js).
 */

export {
  parsePath,
  resolvePath,
  setAtPath,
  removeAtPath,
  renameAtPath,
  checkPathExists,
  rootExists,
  replaceAtPath,
  appendAtPath,
  addAtPath,
  applyOverlay,
} from './overlay/overlay-resolver.js';
export { loadReplacementRef } from './overlay/load-ref.js';
