/**
 * Speech to text in the page, for the Whisper session adapter (whisper.js):
 * OpenAI's Whisper, tiny multilingual model (MIT code, Apache-2.0 weights), run by
 * Hugging Face's transformers.js (Apache-2.0) on ONNX Runtime Web.
 *
 * Nothing is bundled with the explorer. The library comes from jsDelivr and
 * the model from Hugging Face the first time a session's adapter is Whisper's,
 * about 47 MB, and the browser keeps them for the next time. It hears the
 * language the profile names, as a service would; the tiny model does
 * widely spoken languages well and less common ones poorly. The audio
 * never leaves the page. It works on a page opened from disk, as the
 * explorer is.
 */

const LIBRARY = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
// The timestamped export gives each word's start and end.
const MODEL = 'onnx-community/whisper-tiny_timestamped';

/** The rate Whisper hears at. */
export const WHISPER_RATE = 16000;

let loading = null;

/**
 * A transcriber, loaded once per page.
 *
 * @returns {Promise<(samples: Float32Array, options?: { language?: string }) => Promise<{ text: string, words: Array<{ word: string, startMs: number, endMs: number }> }>>}
 *   Mono samples at WHISPER_RATE in, with the language to hear them in (a
 *   BCP 47 tag, such as es-US; Whisper's guess when there's none), and what
 *   was said and when each word was out
 */
export function loadWhisper() {
  loading ??= (async () => {
    // A URL in a variable, so the bundle leaves the import to the page.
    const library = LIBRARY;
    const { pipeline } = await import(library);
    const recognize = await pipeline('automatic-speech-recognition', MODEL, { dtype: 'q8' });
    return async (samples, { language } = {}) => {
      // Whisper names a language by its code alone: es-US is es.
      const spoken = language ? { language: language.split('-')[0].toLowerCase(), task: 'transcribe' } : {};
      const result = await recognize(samples, { return_timestamps: 'word', ...spoken });
      return {
        text: String(result.text ?? '').trim(),
        words: (result.chunks ?? []).map((chunk) => ({
          word: String(chunk.text).trim(),
          startMs: Math.round((chunk.timestamp?.[0] ?? 0) * 1000),
          endMs: Math.round((chunk.timestamp?.[1] ?? chunk.timestamp?.[0] ?? 0) * 1000),
        })).filter((w) => w.word),
      };
    };
  })();
  // A failed load can be tried again.
  loading.catch(() => { loading = null; });
  return loading;
}
