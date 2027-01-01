/**
 * Names as the site writes them, from the names in the contracts: a page's
 * slug, a domain's name, and a schema's or field's name in words. Every page
 * that names something the same way uses these, so a link and the page it
 * leads to agree.
 */

/** Lower case with dashes, for a page or an anchor: "Transcription Sessions" → transcription-sessions. */
export const slugOf = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** A domain's name, as the settings and the site's pages use it: decision_support → decision-support. */
export const domainName = (domain) => String(domain).replace(/_/g, '-');

/** A schema's or field's name in words: TranscriptEntry → transcript entry, transcriptId → transcript id. */
export const words = (name) => String(name).replace(/(?<!^)([A-Z])/g, ' $1').toLowerCase();
