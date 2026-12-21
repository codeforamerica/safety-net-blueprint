/**
 * A controller a component adds to follow the events that match its filters,
 * through the platform client's `streamEvents`, while it's on the page. It
 * starts once the page provides the platform client and the filters are
 * known, starts again when they change, and stops when the component leaves
 * the page. A component adds one for each thing it follows.
 *
 * As the browser's EventSource does (HTML, "server-sent events"), it connects
 * again when the connection is lost, which fetch reports as a TypeError (the
 * Fetch standard's network error), waiting longer each time; and stops for
 * anything else, such as an error status or an event the contract doesn't
 * allow, reporting it once through the component (BlueprintElement.failed).
 */
export class EventStream {
  #connection = null;
  #following = null;

  /**
   * @param {import('lit').ReactiveControllerHost & { clients: object }} host - The component
   * @param {() => ({ type?: string, source?: string, subject?: string }|null)} filters -
   *   The filters `streamEvents` takes, read each time the component updates;
   *   null while there's nothing to follow
   * @param {(event: object) => void} onEvent - Each event, as it happens
   */
  constructor(host, filters, onEvent) {
    this.host = host;
    this.filters = filters;
    this.onEvent = onEvent;
    host.addController(this);
  }

  hostConnected() {
    this.#follow();
  }

  hostUpdated() {
    this.#follow();
  }

  hostDisconnected() {
    this.#connection?.abort();
    this.#connection = null;
    this.#following = null;
  }

  #follow() {
    const { platform } = this.host.clients;
    const query = this.filters();
    const following = platform && query ? [platform, JSON.stringify(query)] : null;
    if (following?.[0] === this.#following?.[0] && following?.[1] === this.#following?.[1]) return;
    this.hostDisconnected();
    this.#following = following;
    if (!following) return;
    const connection = new AbortController();
    this.#connection = connection;
    // The client tries again after every failure; only a lost connection is
    // worth it.
    const onSseError = (error) => {
      if (error instanceof TypeError || connection.signal.aborted) return;
      connection.abort();
      this.host.failed?.('Stopped following updates.', error);
    };
    (async () => {
      const { stream } = await platform.streamEvents({ query, signal: connection.signal, onSseError });
      try {
        for await (const event of stream) this.onEvent(event);
      } catch {
        // Stopped: the component left the page, or its filters changed.
      }
    })();
  }
}
