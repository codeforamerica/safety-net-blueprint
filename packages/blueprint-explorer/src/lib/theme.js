/**
 * Shared design tokens for all explorer build scripts.
 *
 * The site's colors are CSS custom properties, named as the U.S. Web Design
 * System names a theme's colors (https://designsystem.digital.gov/design-tokens/color/theme-tokens/):
 * brand colors, primary, secondary, accent-cool and accent-warm, base for
 * text, and state colors, info, success, warning, error and emergency, some
 * with lighter versions under the same names (secondary-lighter). The defaults are
 * Code for America's; a set's settings change any (colors, in the
 * explorer's settingsSchema), and a version it doesn't set is worked out from the color it does,
 * with CSS's color-mix(). Every page defines them (site-colors.js), so pages
 * use the properties, never the values.
 *
 * Its two fonts, one for text and one for code, are defined the same way, as
 * --font-sans and --font-mono, so what runs in the page uses them too. A
 * page's own markup, and a drawing's attributes, which can't use a property,
 * use FONT and MONO.
 */

export const FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";
export const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/** Code for America's colors, by the theme's names: the defaults. */
export const DEFAULT_COLORS = {
  primary: '#2B1A78',
  secondary: '#5650BE',
  'secondary-light': '#C2C0E8',
  'secondary-lighter': '#E6EBF9',
  'accent-cool': '#00AD93',
  'accent-warm': '#E9CCBE',
  'accent-warm-lighter': '#F7EDE8',
  base: '#1a1a1a',
  'base-light': '#666666',
  'base-lightest': '#F3F3F3',
  info: '#5650BE',
  'info-lighter': '#E6EBF9',
  success: '#006152',
  'success-lighter': '#E2F9F6',
  warning: '#FFB446',
  'warning-lighter': '#FFF3E0',
  error: '#AF121D',
  'error-lighter': '#F9C8CB',
  emergency: '#9C3D10',
  'emergency-lighter': '#F4E3DB',
};

/** How much of a color a version mixes with white, when it's worked out. */
const MIX = { light: 40, lighter: 12, lightest: 6 };

/**
 * The colors a page defines: each the set's, or else, for a version of a
 * color the set gives, worked out from it, or else Code for America's.
 *
 * @param {Record<string, string>} [colors] - The set's, by the theme's names
 * @returns {Record<string, string>} Every color, by name
 */
export function themeColors(colors = {}) {
  return Object.fromEntries(Object.keys(DEFAULT_COLORS).map((name) => {
    if (colors[name]) return [name, colors[name]];
    const [, of, version] = /^(.+)-(light|lighter|lightest)$/.exec(name) ?? [];
    if (of && colors[of]) return [name, `color-mix(in srgb, var(--color-${of}) ${MIX[version]}%, white)`];
    return [name, DEFAULT_COLORS[name]];
  }));
}

/**
 * The page's neutral colors, every page's, as the Scenarios player first had
 * them: text (ink, muted and faint), the lines between parts, the page and a
 * card on it, a link, and what's fine, wrong or to watch. Each is a CSS
 * property of its own name: var(--line).
 */
export const SURFACES = {
  ink: '#1a1a1a',
  muted: '#555',
  faint: '#888',
  line: '#e2e2e2',
  bg: '#fafafa',
  card: '#fff',
  soft: '#f1f4f8',
  current: '#eef4fb',
  accent: '#2b6cb0',
  ok: '#2f7a3f',
  bad: '#b02b2b',
  warm: '#8a6d3b',
};

/**
 * The page's type sizes, every page's: one scale, so text of one kind is one
 * size wherever it is. Prose and field text, secondary lines and labels, tags
 * and small headings, code, small code, and a card's title. Each is a CSS
 * property of its own name: var(--text-sm).
 */
export const TYPE = {
  text: '.88rem',
  'text-sm': '.8rem',
  'text-xs': '.7rem',
  code: '.82rem',
  'code-sm': '.75rem',
  'text-lg': '1.05rem',
};

/** A color by the theme's name, as CSS: var(--color-NAME). */
export const color = (name) => `var(--color-${name})`;

/** The site's old names for its colors, each now one of the theme's, for the build scripts that use them. */
export const COLORS = {
  darkBlue:    color('primary'),
  midBlue:     color('secondary'),
  lightBlue:   color('secondary-light'),
  paleBlue:    color('secondary-lighter'),
  deepGreen:   color('success'),
  midGreen:    color('accent-cool'),
  lightGreen:  color('success-lighter'),
  richRed:     color('error'),
  lightRed:    color('error-lighter'),
  warmYellow:  color('warning'),
  lightYellow: color('warning-lighter'),
  // Lines and the soft background of what's hovered or set apart.
  sandDark:    'var(--line)',
  sandMid:     'var(--soft)',
  bg:          color('base-lightest'),
  white:       '#FFFFFF',
  text:        color('base'),
  // Headings, in the text's own color.
  heading:     'var(--ink)',
  textLight:   color('base-light'),
};
