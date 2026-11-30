/**
 * Printing contract nodes back as YAML, for showing a declaration in the
 * page: Scenarios' excerpts (page.html) and Activity's "What ran"
 * (what-ran.js).
 */

/**
 * Print a contract node the way it was authored.
 *
 * The artifact is parsed data, so there is no original text to quote — this
 * renders the node back to YAML. Only the shapes contracts actually use are
 * handled, which is the whole point: it is here to show a few lines of a
 * state machine, not to be a serializer.
 */
export const asYaml = (node, indent = 0) => {
  const pad = '  '.repeat(indent);
  if (node === null || node === undefined) return 'null';
  if (Array.isArray(node)) {
    if (node.every((v) => v === null || typeof v !== 'object')) return `[${node.join(', ')}]`;
    return '\n' + node.map((v) => `${pad}- ${asYaml(v, indent + 1).replace(/^\n/, '').trimStart()}`).join('\n');
  }
  if (typeof node === 'object') {
    const entries = Object.entries(node).filter(([, v]) => v !== undefined);
    if (entries.length === 0) return '{}';
    return '\n' + entries
      .map(([k, v]) => {
        const printed = asYaml(v, indent + 1);
        return printed.startsWith('\n')
          ? `${pad}${k}:${printed}`
          : `${pad}${k}: ${printed}`;
      })
      .join('\n');
  }
  // Several lines, such as a long condition, as a block, the way they're written.
  if (typeof node === 'string' && node.trim().includes('\n')) {
    return `|-\n${node.trim().split('\n').map((line) => `${pad}${line.trim()}`).join('\n')}`;
  }
  if (typeof node === 'string' && (node === '' || /[:#]/.test(node))) return JSON.stringify(node);
  return String(node);
};

/**
 * Strip what the step does not talk about.
 *
 * Every contract node carries a `description`, and no step narrates one — the
 * step has its own prose for that, and the excerpt is there to show structure.
 * Leaving them in buries the two lines that matter under paragraphs nobody
 * reads at that moment.
 */
export const essential = (node) => {
  if (Array.isArray(node)) return node.map(essential);
  if (node === null || typeof node !== 'object') return node;
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => key !== 'description')
      .map(([key, value]) => [key, essential(value)])
  );
};
