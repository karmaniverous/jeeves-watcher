/**
 * @module catalog/routes
 * Shared parts of the watcher catalog entries: the bearer auth every entry but `status` takes, and the `route`/`vcsRoute` helpers giving an entry its name, method, path, description and auth. No I/O.
 */

/** Bearer-key auth (`api.apiKey`) required by every entry except `status`. */
export const bearer = {
  /** The accepted ways to send the key: only this one. */
  schemes: [
    {
      /** In the `Authorization: Bearer` header. */
      in: 'bearer',
    },
  ],
} as const;

/**
 * What a watcher catalog entry can hold, documented here once for all of
 * them. {@link entries} gives each entry's fields these comments.
 */
interface EntryFields {
  /** The operation's one name: the SDK method, the OpenAPI `operationId` and, as `watcher_` plus the name in snake_case, the plugin's tool. */
  readonly name: unknown;
  /** HTTP method. */
  readonly method: unknown;
  /** Route path, with its parameters as `:name`. */
  readonly path: unknown;
  /** What the operation does, for the OpenAPI document and the plugin's tool. */
  readonly description: unknown;
  /** Who may call it. */
  readonly auth: unknown;
  /** Schema of the path parameters. */
  readonly params: unknown;
  /** Schema of the query string, whose values arrive as text. */
  readonly query: unknown;
  /** Schema of the JSON request body. */
  readonly body: unknown;
  /** Schema of the successful reply; an error replies with the shared error body. */
  readonly response: unknown;
  /** Type of a successful reply that is not JSON. */
  readonly contentType: unknown;
  /** Whether it only reads, changes state in a way that can be undone or repeated (`write`), or can lose data (`destructive`). */
  readonly kind: unknown;
}

/**
 * Give catalog entries the field comments of {@link EntryFields}.
 *
 * @param list - The entries.
 * @returns The same entries, their types unchanged.
 */
export const entries = <const L extends readonly Partial<EntryFields>[]>(
  list: L,
) =>
  list as {
    // Not a named type: TypeDoc would show its argument, without the comments.
    readonly [I in keyof L]: {
      readonly [
        K in keyof EntryFields as K extends keyof L[I] ? K : never
      ]: K extends keyof L[I] ? L[I][K] : never;
    };
  };

/**
 * Name, method, path, description and auth of a bearer-protected entry.
 *
 * @param name - Entry name: verb-first (D77), the operation's one name.
 * @param method - HTTP method.
 * @param path - Route path.
 * @param description - What the operation does.
 */
export function route<
  const N extends string,
  const M extends 'DELETE' | 'GET' | 'POST',
  const P extends string,
>(name: N, method: M, path: P, description: string) {
  return { name, method, path, description, auth: bearer } as const;
}

/**
 * Description suffix of every entry the service serves only while version
 * control is on (spec Design 3): with VCS off, the route answers the
 * not-found 404 an unregistered route sends.
 */
export const VCS_DISABLED_NOTE =
  'Answers 404 `WATCHER_NOT_FOUND` when version control is disabled (`vcs.enabled: false`).';

/**
 * {@link route} for a version-control entry: its description ends with
 * {@link VCS_DISABLED_NOTE}.
 *
 * @param name - Entry name.
 * @param method - HTTP method.
 * @param path - Route path.
 * @param description - What the operation does.
 */
export function vcsRoute<
  const N extends string,
  const M extends 'DELETE' | 'GET' | 'POST',
  const P extends string,
>(name: N, method: M, path: P, description: string) {
  return route(name, method, path, `${description} ${VCS_DISABLED_NOTE}`);
}
