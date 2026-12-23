---
title: Configuration Reference
---

# Configuration Reference

Complete reference for all `jeeves-watcher` configuration options.

## Configuration File

The CLI always takes the config path explicitly: `jeeves-watcher start -c <path>` (and `service install -c <path>`, `config validate -c <path>`). `start` loads the file with [cosmiconfig](https://github.com/cosmiconfig/cosmiconfig), so it may be JSON, YAML or JavaScript/TypeScript; `jeeves-watcher init -o <dir>` writes `<dir>/config.json`.

Only programmatic use without a path (`startFromConfig()` or `loadConfig()` with no argument) searches for a config: a legacy `jeeves-watcher.config.json` in the working directory is first moved to `jeeves-watcher/config.json` and that file is loaded; otherwise cosmiconfig searches the working directory (not its parents) for:

- a `jeeves-watcher` property in `package.json`
- `.jeeves-watcherrc` (JSON or YAML)
- `.jeeves-watcherrc.json`, `.yaml`, `.yml`, `.js`, `.ts`, `.cjs`, `.mjs`
- the same `jeeves-watcherrc` files under `.config/` (for example `.config/jeeves-watcherrc.json`)
- `jeeves-watcher.config.js`, `.ts`, `.cjs`, `.mjs`

When the config is loaded, string `inferenceRules` entries and string `maps` values (JSON file paths) are read relative to the config file's directory, defaults are applied and `${ENV_VAR}` references are substituted (see [Environment Variable Substitution](#environment-variable-substitution)).

### Schema Validation

The `init` command generates a config with a `$schema` pointer for IDE autocomplete and validation:

```jsonc
{
  "$schema": "node_modules/@karmaniverous/jeeves-watcher/config.schema.json",
  "watch": { ... }
}
```

This enables IntelliSense in VSCode and other editors that support JSON Schema.

`jeeves-watcher config validate -c <path>` checks a JSON config file against the same schema (without substituting `${ENV_VAR}` references or loading rule files). A running service validates a candidate config more deeply with [`POST /config/validate`](./api-reference.md#post-configvalidate).

Top-level keys the schema does not define are dropped without an error or warning. In particular `metadataDir`, `extractors` and `slots`, documented by older versions, are not config keys: enrichment lives in the SQLite enrichment store under [`stateDir`](#statedir-persistent-state), and extractors are built in (see [Text Extraction](./architecture.md#text-extraction)).

> **Check the version before deploying new keys.** Versions before 0.20.0 silently ignore config keys they do not know. A config that uses `sources`, `api.apiKey` or `vectorStore.payloadIndexes` loads without error on an older watcher, which then runs without those features (for example, with an open API). Confirm `jeeves-watcher --version` reports 0.20.0 or later before deploying such a config.

## Top-Level Schema

```typescript
interface JeevesWatcherConfig {
  description?: string; // Organizational strategy description (v0.5.0+)
  schemas?: Record<string, SchemaEntry>; // Global named schemas (v0.5.0+)
  watch: WatchConfig;
  configWatch?: ConfigWatchConfig;
  embedding: EmbeddingConfig;
  vectorStore: VectorStoreConfig;
  stateDir?: string; // Persistent state directory (default ".jeeves-metadata")
  api?: ApiConfig;
  inferenceRules?: (InferenceRule | string)[]; // Inline rules or JSON rule file paths
  maps?: Record<string, unknown>; // Named JsonMap definitions
  templates?: Record<string, unknown>; // Named template definitions
  mapHelpers?: Record<string, HelperRef>; // Named map helper modules
  templateHelpers?: Record<string, HelperRef>; // Named template helper modules
  search?: SearchConfig; // Score thresholds and hybrid search
  reindex?: ReindexConfig; // Completion callback and concurrency
  vcs?: VcsConfig; // Version control settings
  processing?: ProcessingConfig; // Per-document ceilings (v0.21.0+)
  sources?: Record<string, SourceConfig>; // Named callback sources for source documents (v0.20.0+)
  logging?: LoggingConfig;
  shutdownTimeoutMs?: number;
  maxRetries?: number;
  maxBackoffMs?: number;
}
```

---

## description: Deployment Description

**v0.5.0+**

```json
{
  "description": "This archive indexes documents across organizational domains (email, slack, jira, etc.). The domain property is the primary partition: every record belongs to exactly one domain."
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `description` | `string` | `undefined` | Human-readable description of this deployment's organizational strategy and content domains. Consumed by LLM agents for orientation. |

This field provides organizational context for LLM consumers. Delivered alongside the JSON Schema from `GET /config/schema`.

---

## schemas: Global Schemas Collection

**v0.5.0+**

Define reusable named schemas referenced by inference rules:

```json
{
  "schemas": {
    "base": {
      "type": "object",
      "properties": {
        "domain": {
          "type": "string",
          "description": "Content domain",
          "uiHint": "select"
        },
        "created": {
          "type": "integer",
          "description": "Record creation date as unix timestamp (seconds)",
          "uiHint": "date"
        }
      }
    },
    "jira-common": "schemas/jira-common.json"
  }
}
```

| Entry Type | Description |
| --- | --- |
| Inline object | JSON Schema object defined directly in config |
| File path (string) | Relative path to a JSON schema file (resolved from config directory) |

Schema entries define property shapes (`type`, `description`, `uiHint`, `enum`) without `set` wiring. Inference rules reference these by name and layer on `set` templates in their inline tail objects.

See [Inference Rules Guide](./inference-rules.md) for merge semantics and usage patterns.

---

## watch: Filesystem Watching

```json
{
  "watch": {
    "paths": ["./docs/**/*.md", "./notes/**/*.txt"],
    "ignored": ["**/node_modules/**", "**/.git/**"],
    "debounceMs": 2000,
    "stabilityThresholdMs": 500,
    "pollIntervalMs": 1000,
    "usePolling": false,
    "changeSource": "parcel",
    "reconcileIntervalMs": 900000,
    "indexCheckOnStart": true,
    "respectGitignore": true
  }
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `paths` | `(string \| { path, vcs?, respectGitignore? })[]` | **Required** | Glob patterns for files to watch (at least one). Supports picomatch syntax. An entry may be an object with a `path` glob and per-root `vcs` overrides (see [Version Control](./version-control.md#per-root-overrides)) or its own `respectGitignore` (see **Indexing gitignored files** below). |
| `ignored` | `string[]` | `["**/node_modules/**"]` | Glob patterns to exclude from watching. Setting the key replaces the default, so list `**/node_modules/**` again if you need it. Change events under each watch root's own `.git` folder are always dropped, whatever this key says, so the watcher's VCS commits never become events. |
| `debounceMs` | `number` | `300` | Events for the same file are collapsed until this long has passed since the last one (prevents re-embedding during rapid edits). |
| `stabilityThresholdMs` | `number` | `500` | File must be stable (no size changes) for this long before processing. `0` processes at once. Files that reconciliation finds wait the same way, on one shared ticker. |
| `pollIntervalMs` | `number` | `1000` | Polling interval if `usePolling` is enabled. |
| `usePolling` | `boolean` | `false` | Use polling instead of native filesystem events. Enable for network drives or Docker volumes. Forces the chokidar source. |
| `changeSource` | `'parcel' \| 'chokidar'` | `parcel` | The local change source: `parcel` (`@parcel/watcher`, one native subscription per watch root) or `chokidar` (the manual switch, and the source when `usePolling` is on). There is no automatic fallback: if `@parcel/watcher` cannot load, the service refuses to start (or a reload refuses the rebuild and the running watcher stays) and the error names this switch. |
| `reconcileIntervalMs` | `integer` | `900000` | How often (ms) each watch root is walked and compared with the watcher's inventory, to recover events the change source missed; `0` turns it off. Roots are staggered across the interval. A 110,000-file root walks in about 0.6 to 2.3 s; every walk shares one limit of 8 filesystem calls in flight (the service runs with `UV_THREADPOOL_SIZE` 16 unless set). |
| `indexCheckOnStart` | `boolean` | `true` | After the start walk, delete the indexed documents of files gone from disk (deleted or moved away while the service was down); see **Index check at start** below. Read at start. |
| `respectGitignore` | `boolean` | `true` | Skip files ignored by `.gitignore` in git repositories. Nested `.gitignore` files are respected within their subtree. Only applies to repos with a `.git` directory. A `paths` entry can override it for the files it matches; see **Indexing gitignored files** below. |
| `moveDetection.enabled` | `boolean` | `true` | Treat an unlink followed by an add of the same content as a move: the points are re-keyed to the new path without re-embedding. Under parcel it also pairs a directory delete with a directory create (either order, within `bufferMs`) when at least 90% of the old subtree's files reappear at the same relative path and size: a renamed directory becomes one move per file. |
| `moveDetection.bufferMs` | `integer` | `2000` | How long (ms, min 100) an unlink is held while waiting for a matching add before it is treated as a delete. |

A config reload that changes `paths`, `ignored`, `moveDetection`, `respectGitignore`, `usePolling`, `pollIntervalMs`, `stabilityThresholdMs` or `changeSource` rebuilds the filesystem watcher with the new `watch` settings (values are compared after defaults, so writing a default out is no change). A rebuild walks every root again for its initial scan, so switching `changeSource` costs one full initial scan. Under parcel on Windows a rebuild is a restart: the service exits with code 75 and its service manager starts it with the new config (see [Deployment](./deployment.md#windows-nssm)). `reconcileIntervalMs` takes effect at once without a rebuild: a changed interval restarts the staggered schedule, an unchanged one leaves it running. `debounceMs` belongs to the file event queue and is read at startup only.

**Indexing gitignored files (v0.25.0+).** To index files a `.gitignore` excludes, mark the path that matches them with `respectGitignore: false`; every other gitignored file stays out. For example, to index one installed package's guides beside a content folder:

```json
{
  "watch": {
    "paths": [
      "/data/content/**/*.md",
      {
        "path": "/data/app/node_modules/@org/pkg/guides/**/*.md",
        "respectGitignore": false,
        "vcs": { "enabled": false }
      }
    ],
    "ignored": ["/data/content/**/node_modules/**"]
  }
}
```

- `watch.ignored` always wins. Its default, `**/node_modules/**`, would exclude the path above, so the example sets a narrower list.
- The override covers only the files the marked path matches. A file that several paths match is skipped as gitignored only if every one of them respects `.gitignore`.
- An entry without the key takes `watch.respectGitignore`. An entry can also set `true` under `watch.respectGitignore: false`.
- Keep the path narrow. The service logs one warning per path marked `false` that takes in files under a `node_modules` folder the path does not name (`/data/app/**/*.md`, or a `node_modules` nested in the one it names), with an example file. Narrow the path or add the folder to `watch.ignored`.
- It changes indexing only; version control still follows git's own ignore rules. With `vcs.enabled` on, a marked path is a version-control root like any other, so the watcher would create a git repository in its folder: set `vcs.enabled: false` on the entry, as above, when that folder belongs to an installed package.

**Reconciliation.** The watcher keeps an inventory of the files that pass its filters. A reconcile walks a directory and compares it with that inventory: a file missing from the inventory goes through the stability wait and is then added; an inventory file that `lstat` confirms gone is deleted; a file now filtered out but still on disk is left alone. A failed walk, an unreachable root, or a root walk that finds no files while the inventory holds some emits nothing, so an unmounted share never deletes its points (a subdirectory already gone is no failure: its files are checked one by one). Symlinked directories are not walked, so a missed event below one is not recovered. A file that both a reconcile and the change source report is enqueued once. Reconciles run periodically (`reconcileIntervalMs`) and for every directory created after the initial scan. Events under each root's own `.git` are always dropped, whatever `ignored` says. Under parcel on Linux each periodic reconcile first renews the root's subscription, which repairs the dead watches inotify leaves after a directory rename; with `reconcileIntervalMs: 0` that renewal is off too, and the service warns at start. `GET /status` reports the counts under `health.changeSource`.

**Index check at start.** The start walk finds files added or changed while the service was down, but not files deleted meanwhile. Once the first start walk completes (the API already answers), the service lists the file documents the index holds (one per document, by its chunk 0) and compares each watch root's with the inventory the walk built. A document the inventory lacks is deleted when `lstat` confirms its file gone, through the same path as a delete event: under its document lock, with its enrichment, content hash and VCS change. A file still on disk but now filtered out (a new `ignored` pattern, a `.gitignore` change, a glob that no longer matches) is left alone, as reconciliation leaves it; `reindex` with scope `prune` removes those. A root that is unavailable, unwatched, gone, or whose start walk failed is skipped. A root where more than 10% of its indexed documents (once more than 20 are missing) or more than 1,000 are missing from the inventory is not touched: the service logs a warning naming the root, and you run `reindex` with scope `prune` deliberately (dry run first). So a small root loses up to 20 documents whatever their share. Source documents and points outside every watch root are never touched (that also remains prune's job). The check runs once per service start on every platform and change source, in the background. A reload that rebuilds the watcher while the check runs interrupts it, and it runs again after the new start walk; a reload after it ended does not run it again. `watch.indexCheckOnStart: false` turns it off. `GET /status` reports it under `health.indexCheck`: `state` (`pending`, `running`, `done`, `failed` or `off`), `at` and `durationMs` when it ended, and the counts `checked`, `removed`, `skippedRoots` and `capped`.

**Glob examples:**

```jsonc
{
  "paths": [
    "d:/email/archive/**/*.json", // All .json files under archive (Windows)
    "./meetings/**/*.{txt,md}", // .txt or .md files under meetings
    "**/*.pdf", // All PDFs recursively
    "/absolute/path/to/docs/**", // Absolute path (Linux/macOS)
  ],
}
```

---

## configWatch: Config File Watching

```json
{
  "configWatch": {
    "enabled": true,
    "debounceMs": 10000
  }
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `true` | Watch config file for changes and trigger scoped reindex. |
| `debounceMs` | `number` | `1000` | Debounce window for config changes. |
| `reindex` | `string` | `"issues"` | Reindex scope on config change: `"issues"` (re-process files with open issues), `"rules"` (re-apply inference rules without re-embedding), or `"full"` (clear the values index and re-process every watched file; files whose embedded text is unchanged are still skipped by content hash). `"path"` and `"prune"` fail config validation here. |

When the config file changes:

1. Watcher reloads and validates the new config (non-fatal warnings, such as a rule property named like a reserved system field, are logged)
2. Inference rules are recompiled and templates and helpers rebuilt
3. The filesystem watcher is rebuilt if the `watch` settings changed
4. A reindex is triggered with the configured scope

Before step 2, a reload that changed the `embedding` or `vectorStore` section (v0.24.0+; the embedding's live keys `alertUrl`, `rateLimitPerMinute`, `tokensPerMinute` and `concurrency` excepted, which apply in place) is checked, and then either restarts the service or is refused; see [Changing the embedding at runtime](#changing-the-embedding-at-runtime). `vcs.commitMessage` changes need nothing: they apply at the next commit.

A reload that fails (invalid config, unreadable rule file) is logged as `Failed to reload config` and the previous config stays in effect. `POST /config/apply` triggers the same `configWatch.reindex` scope after it writes the file.

The config-triggered reindex covers files only; source documents are re-processed by an explicit `POST /reindex`. Settings read only at startup (`api.apiKey`, `sources`) do not change on reload: restart the watcher. A change to `vectorStore` (including `payloadIndexes`) or `embedding` restarts the service by itself (v0.24.0+).

---

## embedding: Embedding Provider

```json
{
  "embedding": {
    "provider": "gemini",
    "model": "gemini-embedding-001",
    "apiKey": "${GOOGLE_API_KEY}",
    "chunkSize": 1000,
    "chunkOverlap": 200,
    "dimensions": 3072,
    "rateLimitPerMinute": 4000,
    "concurrency": 5
  }
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `provider` | `string` | `"gemini"` | Embedding provider: `"gemini"`, `"bedrock"` (Amazon Bedrock, v0.24.0+), `"mock"`. Any other name stops the service at startup (`Unsupported embedding provider`). |
| `model` | `string` | `"gemini-embedding-001"` | Model name (e.g., `"gemini-embedding-001"` for Gemini; a Bedrock model or system inference profile id such as `"cohere.embed-v4:0"` or `"us.cohere.embed-v4:0"` for Bedrock, where it must be set). Recorded on the collection: see [Collection embedding check](#collection-embedding-check). |
| `apiKey` | `string` | `undefined` | API key. Supports `${ENV_VAR}` template syntax. Required by the Gemini provider (startup fails without it); ignored by mock, and by Bedrock with one warning at startup (Bedrock uses the AWS credential chain). |
| `region` | `string` | see description | Bedrock only. AWS region of the Bedrock endpoint. Default: the region in `inferenceProfileArn`, else `AWS_REGION`, else `AWS_DEFAULT_REGION`, else the AWS profile's region, else (on EC2) the instance's region. A `region` that differs from the ARN's region stops the service at startup. |
| `inferenceProfileArn` | `string` | `undefined` | Bedrock only. An application inference profile ARN: every request is sent to it instead of to `model`, so spend is metered by the profile's tags. `model` still names the model recorded on the collection. |
| `format` | `string` | see description | Bedrock only. The request and response shape the model speaks: `"cohere"` (Cohere Embed v4). Default: `"cohere"` when `model` contains `cohere.embed`; any other model needs it set. |
| `batchSize` | `number` | `96` | Bedrock only. Most texts in one Bedrock request; a larger call is sent as several requests, in order. `96` is Cohere Embed v4's limit. |
| `chunkSize` | `number` | `1000` | Maximum characters per chunk for text splitting. |
| `chunkOverlap` | `number` | `200` | Overlap between consecutive chunks (helps preserve context at boundaries). |
| `dimensions` | `number` | `3072` (`1536` for Bedrock) | Vector dimensions: the size of a new collection, and the vector size requested from the provider (Gemini `outputDimensionality`, Cohere `output_dimension`). Must match an existing collection, or the service refuses to start. |
| `rateLimitPerMinute` | `number` | `4000` | Max embeddings (**items**: texts embedded) per minute, shared by every caller. `0` disables the rate limit. A reload applies it without a restart. See [Rate Limiting](#embedding-rate-limiting). |
| `tokensPerMinute` | `integer` (≥ 1) | `undefined` | v0.24.0+. Max input **tokens** embedded per minute, shared by every caller: estimated at 4 characters a token, then replaced by the count the provider reports (Bedrock). Unset: no token limit. The Bedrock governor; a reload applies it without a restart. See [Rate Limiting](#embedding-rate-limiting). |
| `concurrency` | `number` | `5` | Max documents processed concurrently by the file event queue, and by the source-document notify queue. A reload applies it without a restart (v0.24.0+). |
| `alertUrl` | `string` | `undefined` | URL that receives a POST when embedding health turns failing or recovers. Read at each transition (a reload applies). See [Embedding Health](#embedding-health). |

### Embedding Rate Limiting

> **Behaviour change after 0.21.0.** `embedding.rateLimitPerMinute` now counts **embeddings (items) per minute**: each text sent to the provider, not each HTTP request. Its default rises from `300` (requests) to `4000` (items), about 80% of Gemini paid Tier 2's 5,000 embeddings per minute. Review it when upgrading: a value set explicitly under request counting (`300` or `1000`, say) now caps indexing at 270 or 940 texts a minute (the limit less the search reserve), up to 100 times slower than 0.21.0, which allowed that many requests of up to 100 texts each; set it a little under your provider's per-minute embedding quota instead (see [Sizing](#sizing-ratelimitperminute)). An install left on the default gets `4000`: on a lower quota (the free tier or Tier 1) set it lower, or indexing runs into `429`s.
>
> **Behaviour change in 0.20.0.** `rateLimitPerMinute` limits embedding API calls from every path, not file-watch events.

Before 0.20.0, `rateLimitPerMinute` drove a token bucket inside the file event queue that counted processed watch events, while reindex and search called the provider without any limit. In 0.20.0 and 0.21.0 one shared limiter counted provider requests.

One limiter wraps the embedding provider. It is created once at startup and shared by file watching, source-document notifications, reindex and search:

- Every text embedded counts as one item, because providers meter embedding quota per item (Gemini `batchEmbedContents` counts each content of a request). A request is a batch of up to 100 chunks of one document, or a single search query.
- No 60-second span holds more than `rateLimitPerMinute` items (a sliding window; the value is rounded down to a whole number). A batch larger than one request may take is split into requests that fit, sent in order.
- Indexing (watch, notify, reindex) leaves a reserve free for search: 10% of `rateLimitPerMinute` rounded up, at most 60 items (so 1 item for limits 2 to 10, and none at `1`). Capacity comes back only as earlier requests leave the 60-second window, so without the reserve a reindex that keeps the window full would make every search wait past its 10-second budget. Indexing uses at most `rateLimitPerMinute` minus the reserve; search may use all of it.
- `0` disables the rate limit. When the key is omitted, the default of `4000` applies (a search reserve of 60, so indexing uses at most 3,940 a minute).
- `embedding.concurrency` is unchanged in meaning: it caps how many queued documents are processed at once.

**Token budget (v0.24.0+).** With `tokensPerMinute` set, the limiter keeps a second sliding window, of input tokens. A request waits until it fits both windows and takes from both, and a batch is split so each request fits both.

- Before the call, a request's tokens are estimated from its texts' characters at 4 characters a token (conservative), rounded up, at least 1 a text.
- When the provider reports the request's actual input tokens, the estimate is replaced by that count, so an over-estimate frees budget at once. The Bedrock provider reads it from the `X-Amzn-Bedrock-Input-Token-Count` response header; Gemini reports none, so its estimate stands.
- Indexing leaves a token reserve free for search too: 10% of `tokensPerMinute`, at most 10,000 tokens.
- A single text over the token capacity is sent alone, once the window is empty.

**Live limits (v0.24.0+).** A config reload that changes `rateLimitPerMinute`, `tokensPerMinute` or `concurrency` applies them without a restart. Each window takes its new limit and keeps the requests of the last 60 seconds, so lowering a limit holds new requests until usage falls under it, and raising one frees budget at once; a limit set or unset adds or drops its window. A new `concurrency` reaches both queues: a higher value starts more at once, a lower one lets work in flight finish. Each change is logged as `Embedding limits updated` with the old and new values (`concurrency` under its own key).

On HTTP `429` the limiter pauses callers, then retries. The pause is the provider's requested delay (the `Retry-After` header, or Google's `retryDelay` in the response body) or the backoff (1 second, doubling per attempt, capped at max(root `maxBackoffMs`, 65 seconds)), whichever is longer. Gemini answers a spent per-minute quota with `retryDelay: "0s"`; the backoff keeps those retries from all landing in the same quota minute.

- A requested delay of up to **max(`maxBackoffMs`, 65 seconds)** is waited **in full** (never shortened, so the retry is not throttled again). With the default `maxBackoffMs` (60 seconds) that ceiling is 65 seconds, enough for any per-minute quota.
- A requested delay **longer** than that ceiling (a daily quota, say) fails the request at once, and every other caller, search included, fails fast until the pause has fully passed.
- **Who is paused (v0.24.0+).** A `429` on indexing (watch, notify, reindex) pauses indexing. Search is not shut out: during that pause one search at a time makes its attempt (with its own rate budget); a second search waits for that attempt or for the pause, whichever ends first, within its 10 seconds. A `429` on a search that will retry pauses every caller, searches included; the `429` on which a search gives up pauses indexing only (`givesUp: true` in the log line), so the next search still makes its attempt. The pause log line says who set it (`setBy`: `background` or `interactive`). Before 0.24.0 every `429` paused every caller.
- **Indexing** (watch, notify, reindex): up to 7 attempts per request (63 seconds of backoff between them, past one quota minute), then the document gets an `embedding_error` issue.
- **Search**: at most 10 seconds of waiting (or at once on a delay over the ceiling), then `POST /search` answers `503` (with a `Retry-After` header when the back-off is known) instead of `500`; the provider's error is logged. Since 0.24.0 a search retries its `429`s until its next attempt would start past the 10 seconds (before, it stopped after 3 attempts), and its back-off is jittered (half to all of the exponential value) so concurrent searches do not retry in step. In the log, the three ways a search runs out are: its own `429`s (`Embedding provider still rate-limited after N attempts`), another search's attempt holding the single search slot (`Another search held the embedding slot past the request budget`), and a pause or rate-window wait outlasting its budget (`Embedding rate limit wait of N ms exceeds the request budget`). The answer is the same:

```json
{
  "statusCode": 503,
  "code": "WATCHER_EMBEDDING_UNAVAILABLE",
  "error": "Service Unavailable",
  "message": "The embedding provider is unavailable; retry later."
}
```

- Retries the Gemini client makes on its own after other failures go through the limiter too: each takes its items and waits out any pause, so every request to the provider counts against `rateLimitPerMinute`.

#### Sizing rateLimitPerMinute

Set it a little under the provider's per-minute **embedding** quota for the project the key belongs to, minus what other services using the same project take. For Gemini (`gemini-embedding-001`) the quota is per project and model, counted per content: paid Tier 2, for example, allows 5,000 per minute (its 429 names the quota: `embed_content_paid_tier_2_requests`, limit 5000) (check your project's limits in Google AI Studio). The default `4000` is sized for Tier 2 and leaves 20% headroom for other services on the project; `4500` leaves 10%. On a lower tier, set it lower.

### Embedding Health

**v0.21.0+**

Every embedding call (watch, notify, reindex, search) counts towards one health state, shown in `GET /status` as `health.embedding`:

- **`failing`** once at least 3 calls have failed since the last success **and** 60 seconds have passed without a success (since startup, when there has been none). Any error counts, including a call that fails fast during a provider back-off; a rate-limit wait that then succeeds does not.
- **`ok`** again at the first successful call.
- While `failing`, `GET /status` reports `status: "degraded"` (still HTTP 200).

Each transition is logged (an error when failing, info on recovery) and, when `embedding.alertUrl` is set, POSTed there:

```json
{
  "event": "embedding_failed",
  "at": "2026-11-04T10:01:00.000Z",
  "service": "watcher",
  "version": "0.21.0",
  "host": "docs-01",
  "collection": "jeeves_archive",
  "failingSince": "2026-11-04T10:01:00.000Z",
  "lastError": { "at": "2026-11-04T10:01:00.000Z", "code": "http_503" }
}
```

`event` is `embedding_failed` or `embedding_recovered` (whose `failingSince` is when the outage began). Error codes are `rate_limited`, `timeout`, `http_<status>`, `network` or `error`; provider error text goes to the log only. The body is unsigned and sent without credentials, so point `alertUrl` at a private endpoint. Delivery makes up to 3 attempts (1 s, then 2 s apart) with a 10 s timeout each; a failed delivery is logged and never affects embedding.

A provider back-off (a requested delay over the pause ceiling, max(`maxBackoffMs`, 65 s)) is stored for at most 5 minutes, then expires: the first call after it probes the provider. A success never shortens a pause. `health.embedding.backoffUntil` shows when.

### Supported Providers

#### Google Gemini

```json
{
  "embedding": {
    "provider": "gemini",
    "model": "gemini-embedding-001",
    "apiKey": "${GOOGLE_API_KEY}",
    "dimensions": 3072
  }
}
```

**Models:**

- `gemini-embedding-001` - 3072 dimensions (recommended)

The provider calls the Gemini `batchEmbedContents` REST endpoint and requests vectors of the configured `dimensions` (`outputDimensionality`), so any size the model supports works: `3072` (native, the default and the `init` template value) or a smaller one such as `768` or `1536`. A response of any other length fails with `Gemini embedding returned invalid dimensions`. Reduced-size Gemini vectors are not normalised; the collection's Cosine distance makes that irrelevant for search. `dimensions` must still match an existing collection.

#### Amazon Bedrock

**v0.24.0+**

```json
{
  "embedding": {
    "provider": "bedrock",
    "model": "us.cohere.embed-v4:0",
    "inferenceProfileArn": "arn:aws:bedrock:us-east-1:123456789012:application-inference-profile/abc123",
    "dimensions": 1536,
    "rateLimitPerMinute": 1800,
    "tokensPerMinute": 250000
  }
}
```

The provider calls Bedrock `InvokeModel` through the AWS SDK. Credentials come from the SDK's default chain (environment, SSO or shared profile, container, EC2 instance role); the config never holds an AWS credential. The [deployment guide](./deployment.md#amazon-bedrock) covers credentials, IAM, the one-time model subscription and quotas.

- **Models are configuration.** The code holds no list of models: `model` is any Bedrock embedding model id or system profile id, and `format` says how to talk to it. `"cohere"` (Cohere Embed v4) is the format this release implements; a newer Cohere model needs only config.
- **Documents and queries.** Cohere embeds a document and a search query differently: indexed chunks are sent as `search_document`, the query of `POST /search` as `search_query`.
- **Size.** Every request asks for `dimensions` values (`output_dimension`; Cohere Embed v4 offers 256, 512, 1024 and 1536). Over-long texts are cut on the right rather than failing (`truncate: RIGHT`).
- **Check at startup.** The provider embeds one probe text. A size the model does not return, a missing region, or an access or validation error (`403`, `400`, including a model the account has not subscribed to) stops the service, naming the model. A transient failure (throttling, a `5xx`, a network error or timeout) only logs a warning.
- **Errors.** Throttling (`ThrottlingException`, `ServiceQuotaExceededException`) goes to the shared limiter as a `429` (Bedrock sends no `Retry-After`, so the limiter's backoff applies). Server errors, timeouts, network errors and an expired request signature (a request that waited too long after signing) are retried (5 attempts, each taking its items from the limiter). Access, validation, missing-model and model errors are not retried: the document gets an `embedding_error` issue, and `health.embedding` reports `http_<status>`. The SDK makes no retries of its own; each request times out after 60 seconds. Requests go over HTTP/1.1 on a pool of keep-alive connections (at most 50), not over the SDK's default single HTTP/2 connection, on which a busy process's requests queued.
- **Rate limit.** Bedrock meters input tokens per minute, per account and region, shared by every instance there. Set `tokensPerMinute` a little under this instance's share of the account's quota and `rateLimitPerMinute` to this instance's share of about 1,800 (900 each for two instances): a file of one chunk is one request, so the item limit is what keeps requests under Bedrock's request quota (2,000 a minute on a default account); the provider reports each request's actual tokens, which replace the estimate ([Sizing for Bedrock](./deployment.md#sizing-the-limits-for-bedrock)).

#### Mock (Testing)

```json
{
  "embedding": {
    "provider": "mock",
    "dimensions": 3072
  }
}
```

Generates deterministic embeddings from content hashes. No API calls, no cost. Ideal for CI/CD tests.

---

## vectorStore: Qdrant Configuration

```json
{
  "vectorStore": {
    "url": "http://localhost:6333",
    "collectionName": "jeeves-watcher",
    "apiKey": "${QDRANT_API_KEY}"
  }
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | `string` | **Required** | Qdrant server URL. |
| `collectionName` | `string` | **Required** | Qdrant collection name. Created automatically if it doesn't exist. |
| `apiKey` | `string` | `undefined` | Qdrant API key (for Qdrant Cloud). |
| `payloadIndexes` | `PayloadIndex[]` | `[]` | Qdrant payload indexes to create at startup (v0.20.0+). See [Payload Indexes](#payload-indexes). |

**On startup**, the watcher:

1. Checks if the collection exists
2. If not, creates it with the configured vector dimensions and Cosine distance, recording the configured embedding in the collection's metadata
3. If it already exists, checks it against the configured embedding (see [Collection embedding check](#collection-embedding-check))
4. Creates any missing payload index (configured, plus the automatic `source` and `source_rule` indexes)

### Collection embedding check

**v0.24.0+**

Vectors from different models, or of different sizes, cannot share a collection. The collection records the embedding it was built with in its Qdrant metadata, `metadata.embedding = { provider, model, dimensions }`, and `GET /status` shows it as `health.collection.embedding`. For `bedrock`, the recorded model drops a cross-region profile's leading segment (`us.cohere.embed-v4:0` is recorded as `cohere.embed-v4:0`); a profile ARN is never recorded, so a new application profile for the same model is not a change.

At every start:

| Collection | Result |
| --- | --- |
| Missing | Created, with the embedding recorded. |
| Vector size differs from `embedding.dimensions` | The service refuses to start, naming both sizes. |
| Records another `provider` or `model` | The service refuses to start, naming both. |
| Records nothing (built before 0.24.0) | Adopted: the configured embedding is recorded (one collection update, no reindex). An install that changed model without changing size before upgrading cannot be detected. |
| The Qdrant server keeps no collection metadata | One warning; the model check is skipped. |

To change the embedding model or size, set a new `vectorStore.collectionName` with the new `embedding`: the start creates the new collection and indexes every watched file into it, and the old collection stays until you delete it, so going back is restoring the old settings. With `configWatch.enabled` (the default) you only edit the config: the service checks the change and restarts itself, and the restarted process carries the old collection's source documents over (see below). With it off, restart the watcher yourself; a reindex cannot add source documents to the new collection (it finds them in the collection it runs on), so notify them again. The service never deletes or re-creates a collection itself.

### Changing the embedding at runtime

**v0.24.0+**

The embedding provider and the collection are built at start, so a reload that changes the `embedding` section or the `vectorStore` section goes through a restart, except for the embedding's live keys: `alertUrl` (read at each transition), `rateLimitPerMinute`, `tokensPerMinute` and `concurrency` (applied in place; see [Live limits](#embedding-rate-limiting)). A reload that changes only those never restarts. Before restarting, the running service checks the new settings:

1. The start checks of the new `embedding`: the provider must be known and its keys valid; for `bedrock`, the region rules and the probe embedding (a transient probe failure only warns, as at start).
2. The collection the new config names (the current one, or another when `collectionName` or `url` changed) is read from Qdrant.

| Result | What happens |
| --- | --- |
| A start check fails, the collection holds another size or records another provider or model, or Qdrant cannot be read | **Refused.** An error is logged naming what differs and the fix; the service keeps running on its current `embedding` and `vectorStore`, and the rest of the reload (rules, watch paths, commit messages, the embedding's live keys) applies. The next start would refuse the same config. |
| The collection does not exist | **Restart** (cause `embedding-config-changed`), then the new process creates the collection and its initial scan indexes every watched file into it. Once the scan is done and the file queue has drained, it carries the source documents of the old collection over: each is retrieved again through its source's callback and embedded into the new collection. A new collection on another Qdrant `url` gets no source documents (one warning); notify them again. Search is partial until all this finishes; `GET /status` `health.collection.pointCount` shows progress. |
| The same collection is kept (a new `inferenceProfileArn`, `region`, `batchSize`, chunking or `payloadIndexes`) | **Restart**, no reindex. |
| Another existing collection that matches (going back to the old one) | **Restart**; the start's scan re-indexes files changed meanwhile, then, once the file queue has drained, the `configWatch.reindex` scope runs, as for any config change. |

The restart is the process exiting with code 75 for the service manager to start it again (NSSM, systemd's `Restart=on-failure`; see the [deployment guide](./deployment.md)); `GET /status` reports `health.changeSource.lastRestartCause: "embedding-config-changed"`. A watcher run in the foreground exits, and the log says to start it again. The old process writes nothing with the new settings: nothing reaches a collection with the wrong model.

### Payload Indexes

**v0.20.0+**

Qdrant filters on large collections are fast only on indexed fields. Declare the fields you filter on:

```json
{
  "vectorStore": {
    "url": "http://localhost:6333",
    "collectionName": "app_documents",
    "payloadIndexes": [
      { "field": "user_id", "type": "keyword", "isTenant": true },
      { "field": "type", "type": "keyword" },
      { "field": "updated_at", "type": "integer", "isPrincipal": true }
    ]
  }
}
```

| Field | Type | Description |
| --- | --- | --- |
| `field` | `string` | Payload field to index. |
| `type` | `string` | Qdrant index type: `keyword`, `integer`, `float`, `bool`, `datetime`, `uuid` or `text`. |
| `isTenant` | `boolean?` | Qdrant `is_tenant: true`: optimises storage for per-tenant filtering. Valid only for `keyword` and `uuid`. |
| `isPrincipal` | `boolean?` | Qdrant `is_principal: true`: optimises storage for range filtering on the main ordering field. Valid only for `integer`, `float` and `datetime`. |

Behaviour:

- Indexes are created **at startup only**, when missing. A config reload does not create them; restart after adding one.
- Indexes are never dropped or recreated. If a field is already indexed with a different type, or with the same type but different `isTenant` / `isPrincipal` flags, the watcher logs a warning and leaves it alone (drop the index in Qdrant and restart to apply the configured one).
- `source` and `source_rule` always get `keyword` indexes and may not be listed here: an entry for either fails config validation.
- **System indexes** (v0.21.0+) are created whatever `payloadIndexes` says, in the background after startup (startup does not wait for them, and a start that finds them already built creates nothing):
  - `chunk_index` (`integer`): lets [`POST /search/facets/counts`](./api-reference.md#post-searchfacetscounts) count documents rather than chunks. Until it is `ready`, that route answers `503 WATCHER_NOT_AVAILABLE`.
  - `file_path` (`keyword`): lets a metadata change write a document's chunks with one filtered write. Until it is `ready`, writes address chunks by ID.
  - `matched_rules` (`keyword`): lets facet counts be scoped by `rules`. Until it is `ready`, a counts request with `rules` answers `503 WATCHER_NOT_AVAILABLE` naming it.

  `GET /status` reports each under `health.collection.systemIndexes`: `building`, `ready`, `conflict` (the field already has an index of another type, which is left alone; drop it and restart to get the system index) or `failed` (creation failed; retried at the next start). A `conflict` or `failed` system index leaves what needs it unavailable (or falling back) until it is fixed.

- **Facet counts** need a payload index on every field they count: `keyword`, `integer` or `bool` for value counts; `integer`, `float` or `datetime` for a range. Index each field your UI offers as a facet (a tenant field as `isTenant`), or [`POST /search/facets/counts`](./api-reference.md#post-searchfacetscounts) answers `400` naming it. At startup and at each config reload the watcher logs a warning for every facet field of the configured rules (a property with a `uiHint` or `enum`) that has no payload index; it never creates one. See the [Facets guide](./facets.md) for the whole path from rule to filter. Counts reveal the values of any indexed field under the caller's filter, as [`POST /scan`](./api-reference.md#post-scan) already does for whoever holds the API key.
- Each field may be listed once: a repeated `field` fails config validation.
- Failing to create an index stops startup with an error naming the field.
- The `chunk_text` full-text index is separate: it is managed by `search.hybrid.enabled`, not by `payloadIndexes`.
- `isTenant` / `isPrincipal` on an unsupported type fails config validation.

---

## api: HTTP API Server

```json
{
  "api": {
    "host": "127.0.0.1",
    "port": 1936
  }
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `host` | `string` | `"127.0.0.1"` | Host to bind to. Use `"0.0.0.0"` to accept external connections. |
| `port` | `number` | `1936` | Port to listen on. |
| `cacheTtlMs` | `number` | `30000` | TTL in milliseconds for caching read-heavy endpoints. |
| `apiKey` | `string` | `undefined` | Bearer API key required on every route except `GET /status` (v0.20.0+). Supports `${ENV_VAR}`. Read at startup only. |

The API provides endpoints for search, metadata enrichment, reindexing, and status. See [API Reference](./api-reference.md).

When `apiKey` is set, every request except `GET /status` must send `Authorization: Bearer <apiKey>`, or it gets `401`. It must be non-empty: `""`, or a `${...}` that substitutes to an empty string, fails config validation, and an unresolved `${...}` stops the service at startup. Omit the key to run without authentication. The whole `api` block is left out of `GET /config`. Changing the key requires a restart. The CLI API commands read the key from `--api-key` or `JEEVES_WATCHER_API_KEY`, and the OpenClaw plugin from its `apiKey` setting or the same variable; setting `apiKey` here does not configure them. See [Authentication](./api-reference.md#authentication).

---

## inferenceRules: Metadata Enrichment Rules

**v0.5.0:** Inference rules now use `schema` arrays instead of `set` objects. Rules require `name` and `description` fields.

```json
{
  "schemas": {
    "base": {
      "type": "object",
      "properties": {
        "domain": { "type": "string", "description": "Content domain" }
      }
    }
  },
  "inferenceRules": [
    {
      "name": "meeting-classifier",
      "description": "Classify files under meetings directory",
      "match": {
        "properties": {
          "file": {
            "properties": {
              "path": { "type": "string", "glob": "**/meetings/**" }
            }
          }
        }
      },
      "schema": ["base", { "properties": { "domain": { "set": "meetings" } } }]
    },
    {
      "name": "frontmatter-title",
      "description": "Extract title from frontmatter",
      "match": {
        "properties": {
          "frontmatter": {
            "properties": {
              "title": { "type": "string" }
            },
            "required": ["title"]
          }
        }
      },
      "schema": [
        {
          "properties": {
            "title": {
              "type": "string",
              "description": "Document title",
              "uiHint": "text",
              "set": "{{frontmatter.title}}"
            }
          }
        }
      ]
    }
  ]
}
```

Each rule requires:

- **`name`** (non-empty string, unique): rule identifier
- **`description`** (non-empty string): human-readable purpose
- **`match`** (JSON Schema object): attributes matcher

Optional fields:

- **`schema`** (array of named schema references and/or inline objects): metadata schema with `set` templates
- **`map`** (inline JsonMap, named map reference, or `.json` file path): transformation to derive metadata
- **`template`** (inline Handlebars string, named template, or `.hbs`/`.handlebars` file path): content transformation for embedding
- **`render`** (declarative `frontmatter` + `body` sections): structured Markdown output; mutually exclusive with `template`
- **`renderAs`** (1–10 lowercase alphanumeric characters, e.g. `"md"`): output file extension override; requires `template` or `render`

An `inferenceRules` entry may also be a string: the path of a JSON file holding one rule, resolved relative to the config file's directory.

See the [Inference Rules Guide](./inference-rules.md) for full details on schema merge semantics, type coercion, `uiHint` and reserved field names.

---

## maps: Named JsonMap Definitions

`maps` is an optional dictionary of reusable [JsonMap](https://github.com/karmaniverous/jsonmap) definitions.

Rules can reference these by name via `inferenceRules[*].map: "mapName"`.

Each value is an inline JsonMap, a `.json` file path (resolved relative to the config directory when the config loads), or a wrapper object `{ "map": <JsonMap or file path>, "description": "..." }`:

```json
{
  "maps": {
    "extractProject": {
      "description": "Extract project name from first path segment",
      "map": {
        "project": {
          "$": [
            { "method": "$.lib.split", "params": ["$.input.file.path", "/"] },
            { "method": "$.lib.slice", "params": ["$[0]", 0, 1] },
            { "method": "$.lib.join", "params": ["$[0]", ""] }
          ]
        }
      }
    },
    "fromFile": "maps/from-file.json"
  }
}
```

---

## mapHelpers: Map Helper Modules

```json
{
  "mapHelpers": {
    "dateUtils": {
      "path": "./helpers/date-utils.js",
      "description": "Date parsing utilities"
    },
    "pathUtils": { "path": "./helpers/path-utils.js" }
  }
}
```

Named object format (`Record<string, { path, description? }>`), paths relative to the config directory. Every exported function of the module (or of its default-export object) is added to the JsonMap `$.lib` as `<namespace>_<export>` (e.g., `$.lib.dateUtils_parseDate`).

---

## templateHelpers: Template Helper Modules

```json
{
  "templateHelpers": {
    "jira": {
      "path": "./helpers/jira-helpers.js",
      "description": "Jira-specific Handlebars helpers"
    },
    "formatting": { "path": "./helpers/formatting.js" }
  }
}
```

Named object format (`Record<string, { path, description? }>`), paths relative to the config directory. The module's default export is called as `register(handlebars, namespace)`; every helper it registers is renamed to `<namespace>_<name>` (e.g., `{{jira_ticketUrl key}}`).

---

## templates: Named Template Definitions

```json
{
  "templates": {
    "jira-issue": "templates/jira-issue.hbs",
    "simple-doc": {
      "description": "Simple document template",
      "template": "# {{heading}}\n\n{{body}}"
    }
  }
}
```

Each value is a template string or a wrapper object `{ "template": "...", "description": "..." }`. A string ending in `.hbs` or `.handlebars` is a file path (relative to the config directory); any other string is the template source.

---

## search: Search Behavior

```json
{
  "search": {
    "scoreThresholds": {
      "strong": 0.85,
      "relevant": 0.7,
      "noise": 0.5
    },
    "hybrid": {
      "enabled": true,
      "textWeight": 0.3
    }
  }
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `scoreThresholds.strong` | `number` | none | Minimum score for a strong match (-1 to 1). |
| `scoreThresholds.relevant` | `number` | none | Minimum score for a relevant match (-1 to 1). |
| `scoreThresholds.noise` | `number` | none | Score below which results are noise (-1 to 1). |
| `hybrid.enabled` | `boolean` | `false` | Combine vector search with full-text (BM25) search on `chunk_text`, fused with RRF. |
| `hybrid.textWeight` | `number` | `0.3` | Weight of the text results in the fusion (0 to 1). |

`scoreThresholds` has no defaults: the block is optional, but when present all three values are required. The service does not use them itself: they are published in `GET /config` for clients that grade results (the OpenClaw plugin, for example, tells agents to read them there).

With `hybrid.enabled`, the watcher creates a full-text index on `chunk_text` at startup if it is missing. Searches read the `hybrid` settings on every request, so a reload switches modes; after enabling hybrid search, restart once so the index exists.

---

## stateDir: Persistent State

```json
{
  "stateDir": "/var/lib/jeeves-watcher"
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `stateDir` | `string` | `".jeeves-metadata"` | Directory for the watcher's persistent state. Created if missing; a relative path resolves against the working directory. |

Contents:

- `enrichments.sqlite`: the enrichment store (metadata written by `POST /metadata` and `POST /rebuild-metadata`), a SQLite database opened with Node's built-in `node:sqlite` (WAL mode, so `-wal` and `-shm` files sit next to it)
- `issues.json`: open processing issues, as returned by `GET /issues`
- `values.v8`: the values index behind `GET /search/facets` and the rule `values` in `GET /config`
- `parcel-sentinel/`: an empty directory the parcel source subscribes briefly when it rebuilds its Linux subscriptions
- `restart.json`: the cause of the last exit for a restart (on Windows under parcel, and from v0.24.0 for an embedding change), with the work deferred to the next start (a `configWatch.reindex`, the collection whose source documents to carry over), read by the next start and removed once that work has run, so a crash or stop before then leaves it for the start after

The enrichment store is the only file that cannot be regenerated: back it up (see [Deployment](./deployment.md)). With VCS enabled, `stateDir` must not be equal to, inside, or a parent of any watch root; startup fails otherwise. Keep it out of the watched paths in any case (or add it to `watch.ignored`) so its files are not indexed.

---

## reindex: Reindex Behavior

```json
{
  "reindex": {
    "callbackUrl": "http://localhost:8080/webhook/reindex-complete",
    "concurrency": 50
  }
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `callbackUrl` | `string` (URL) | `undefined` | URL to `POST` a JSON summary to when a reindex run completes. |
| `concurrency` | `integer` (≥ 1) | `50` | Items a reindex works on at once: files, source documents submitted to the notify queue, and stored-rule lookups (issue-source discovery, `POST /reindex` with `source`). A reindex processes files itself, outside the file event queue, so `embedding.concurrency` does not bound it: provider calls during a reindex are bounded by this value and by `embedding.rateLimitPerMinute`. |

The callback body is `{ scope, filesProcessed, durationMs, errors, sources? }`: `errors` lists the failed file paths, then the failed source references (or the run's error message when the run failed as a whole), and `sources` counts the source outcomes (`indexed`, `unchanged`, `deleted`, `failed`) when the run covered source documents. Delivery is attempted up to 3 times (exponential backoff from 1 s, capped at 4 s); a non-2xx answer counts as a failure. If every attempt fails, `Reindex callback delivery failed; giving up` is logged: the run's result is unaffected and the callback is not re-sent. Dry runs and `path` reindexes of source references send no callback. A failing file never stops a run: it is logged and listed in `errors`, and the remaining files are still processed.

---

## logging: Logging Configuration

```json
{
  "logging": {
    "level": "info",
    "file": "./logs/watcher.log",
    "rotation": { "maxSize": "10m", "frequency": "daily", "maxFiles": 14 }
  }
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `level` | `string` | `"info"` | pino log level: `"trace"`, `"debug"`, `"info"`, `"warn"`, `"error"`, `"fatal"`, or `"silent"` to turn logging off. Any other value stops the service at startup. |
| `file` | `string` | `undefined` | Log file path. If omitted, logs to stdout. |
| `rotation` | `object \| false` | see below | Rotation of `file`; `false` writes one file without rotation. |
| `rotation.maxSize` | `number \| string` | `"10m"` | Rotate when the file reaches this size: bytes, or a string with a `k`, `m` or `g` suffix (binary units). |
| `rotation.frequency` | `"daily" \| "hourly" \| number` | `"daily"` | Also rotate on this schedule (a number is milliseconds). |
| `rotation.maxFiles` | `number` | `14` | Rotated files kept in addition to the active one, so up to `maxFiles + 1` files remain; older ones, including those of earlier runs, are deleted. |

Uses structured JSON logging via [pino](https://github.com/pinojs/pino). With `file`, logs rotate through [pino-roll](https://github.com/mcollina/pino-roll):

- Every file, the active one included, is named `<name>.<yyyy-MM-dd>.<n>.<ext>` (for `watcher.log`: `watcher.2026-11-04.1.log`); no plain `watcher.log` is written. The number restarts each day, so follow the newest file by modification time.
- Pruning happens when the log rolls, not at startup, and deletes any file of that shape in the folder, earlier runs' included. Give the log a folder of its own.
- `logging` is read at startup: a rotation change takes effect at the next restart.

The file is opened before the service logs its first line, and a refused or failed start is written to the log file and to stderr.

---

## shutdownTimeoutMs: Graceful Shutdown

```json
{
  "shutdownTimeoutMs": 10000
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `shutdownTimeoutMs` | `number` | `10000` | Max time (ms) to wait for in-flight operations on shutdown (SIGTERM/SIGINT). |

On shutdown, the watcher (v0.20.0+ order):

1. Stops the config watcher
2. Closes the API server, so no new request (notification, reindex, ...) is accepted
3. Stops the remaining producers: VCS (each root commits its pending files), then the filesystem watcher
4. Drains and stops the file event queue, then drains and stops the source notify queue (each drain and each stop bounded by `shutdownTimeoutMs`); stopping drops work the drain did not reach and waits for in-flight runs
5. Flushes the values index
6. Closes the enrichment store, unless a queue step timed out: runs may then still be in flight, so the store is left open (and a warning is logged) rather than closed under them
7. Exits

---

## maxRetries and maxBackoffMs: Error Resilience

```json
{
  "maxRetries": 10,
  "maxBackoffMs": 60000
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `maxRetries` | `number` | `Infinity` | Maximum consecutive system-level failures before triggering fatal error. |
| `maxBackoffMs` | `number` | `60000` | Maximum backoff delay in milliseconds for system errors. Embedding 429s: the longest computed backoff, and (with a 65 s floor) the longest requested delay waited for; see [Rate Limiting](#embedding-rate-limiting). |

---

## vcs: Version Control

```json
{
  "vcs": {
    "enabled": true,
    "commitThrottleMs": 30000,
    "maxBatchSize": 1000,
    "branch": "master",
    "commitMessage": {
      "enabled": true,
      "provider": "anthropic",
      "model": "claude-haiku-5-5",
      "maxTokens": 1024,
      "apiKey": "${ANTHROPIC_API_KEY}"
    },
    "retention": {
      "maxAgeDays": 30,
      "maxVersions": 100,
      "squashCron": "0 0 * * *"
    },
    "defaultAccessToken": "${GIT_ACCESS_TOKEN}",
    "staleLockThresholdMs": 60000,
    "maxConsecutiveFailures": 5,
    "circuitBreakerCooldownMs": 300000
  }
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `false` | Enable git-backed content versioning. |
| `commitThrottleMs` | `number` | `30000` | Throttle interval (ms) for batching commits (min: 1000). |
| `maxBatchSize` | `number` | `1000` | Max files per commit batch (min: 1). |
| `maxFileBytes` | `number \| string` | `100000000` | Size cap for versioned files: bytes, or a string with a `k`, `m` or `g` suffix (binary units). A new file over it is not staged; a tracked file that grows past it is untracked in its own commit. `0` disables. Read at each staging; per root via `watch.paths[].vcs.maxFileBytes`. GitHub warns on files over 50 MB and refuses files over 100 MiB, so a root pushed there wants a lower cap. See [Version Control](./version-control.md#file-size-cap). |
| `branch` | `string` | `"master"` | Git branch name for VCS operations. Squash retention targets this branch, and startup warns when HEAD is not on it. |
| `author.name` | `string` | `"jeeves-watcher"` | Git commit author name, written to each repository's local git config at startup. |
| `author.email` | `string` | `"watcher@localhost"` | Git commit author email. |
| `commitMessage.enabled` | `boolean` | `true` | Enable AI-generated commit messages. |
| `commitMessage.provider` | `string` | `"anthropic"` | `"anthropic"` (Anthropic Messages API) or `"bedrock"` (Amazon Bedrock Converse, v0.24.0+). Anything else: one warning, template messages. |
| `commitMessage.model` | `string` | `"claude-haiku-5-5"` | Any model the provider serves. For `bedrock`, a Bedrock model id or system profile id (it contains a `.`, e.g. `us.anthropic.claude-haiku-5-5`) unless `inferenceProfileArn` is set; otherwise one warning and template messages. A model the provider answers with HTTP 404 (retired) is logged once per process, naming this key; commits then use the template message. |
| `commitMessage.region` | `string` | see description | `bedrock` only (v0.24.0+): the AWS region. Default: the region in `inferenceProfileArn`, else `AWS_REGION`, else `AWS_DEFAULT_REGION`, else the AWS profile's, else (on EC2) the instance's. Must agree with the ARN (a config error otherwise). No region at all: one warning, template messages. |
| `commitMessage.inferenceProfileArn` | `string` | `undefined` | `bedrock` only (v0.24.0+): an inference profile ARN, sent as the model id so spend is metered by the profile's tags. A 404 for it names this key. |
| `commitMessage.maxTokens` | `number` | `1024` | Output-token budget of one request, reasoning included (v0.24.0+; 256 before). The message is still cut to 100 characters. |
| `commitMessage.requestFields` | `object` | none | Model-specific request fields, sent as is (v0.24.0+): Converse `additionalModelRequestFields` for `bedrock`, merged into the request body for `anthropic`, where `model`, `max_tokens`, `system` and `messages` are a config error. See [Commit messages through Bedrock](#commit-messages-through-bedrock). |
| `commitMessage.apiKey` | `string` | `undefined` | `anthropic` only: API key (`${ENV_VAR}` supported). Falls back to the provider key in the local OpenClaw config; without either, commits use a template message. Ignored for `bedrock` (one warning). |
| `retention.maxAgeDays` | `number` | `30` | Squash commits older than this (min: 1). |
| `retention.maxVersions` | `number` | `100` | Keep at most this many commits (min: 1). |
| `retention.squashCron` | `string` | `"0 0 * * *"` | Cron schedule for squash (5-field format). |
| `defaultAccessToken` | `string` | `undefined` | Shared access token for remote push (`${ENV_VAR}` supported). |
| `staleLockThresholdMs` | `number` | `60000` | Age in ms after which an `index.lock` is considered stale and force-removed (min: 5000). |
| `maxConsecutiveFailures` | `number` | `5` | Circuit breaker: trip after this many consecutive commit failures (min: 1). Pending files are retained. |
| `circuitBreakerCooldownMs` | `number` | `300000` | Cooldown in ms before a tripped breaker makes a single recovery attempt (min: 1000). |

`commitMessage` is read at each commit (v0.24.0+): a config reload that changes it, or a root's override, applies at the next commit, with no restart. A setting that cannot work (no key for `anthropic`, no region or no Bedrock model id for `bedrock`) is warned about once per change, and commits use template messages until it is fixed. A failed request never stops the service: that commit uses the template message.

### Commit messages through Bedrock

**v0.24.0+**

```json
{
  "vcs": {
    "commitMessage": {
      "provider": "bedrock",
      "model": "us.anthropic.claude-haiku-5-5",
      "inferenceProfileArn": "arn:aws:bedrock:us-east-1:123456789012:application-inference-profile/abc123",
      "requestFields": { "thinking": { "type": "disabled" } }
    }
  }
}
```

The call is Bedrock `Converse` (system prompt, one user message, `inferenceConfig.maxTokens`), with the AWS credentials and IAM of the [Bedrock embedding provider](#amazon-bedrock) and a 15-second timeout. Claude Haiku 5.5 has no on-demand model id on Bedrock: use a system profile (`us.` or `global.`) or an application profile copied from one.

`requestFields` is how a model's reasoning is set. The watcher does not interpret it; a field the model rejects is a `400`, logged as a warning, and that commit uses the template message. Tested on Bedrock (2026-12):

| Model | `model` | `requestFields` |
| --- | --- | --- |
| Claude Haiku 5.5 | `us.anthropic.claude-haiku-5-5` | `{ "thinking": { "type": "disabled" } }`: Haiku reasons by default and can spend the budget before writing any text. |
| Claude Opus 5.5 | `us.anthropic.claude-opus-5-5` | `{ "thinking": { "type": "adaptive" }, "output_config": { "effort": "low" } }`: Opus rejects `"disabled"` with a `400`. |
| OpenAI GPT 6.2 Sol | `us.openai.gpt-6.2-sol` | `{ "reasoning": { "effort": "low" } }`. Slower than Claude; keep `maxTokens` at 1024 or more. |

Retention defaults (30 days, 100 versions, daily midnight cron) apply automatically when `vcs.enabled` is `true`, even if the `retention` block is omitted.

Per-root overrides (including `remote` and `accessToken`) are configured via `watch.paths` object entries. A per-root `vcs` block takes the schema defaults for omitted keys (notably `enabled: false`), not the root-level values; see [Per-Root Overrides](./version-control.md#per-root-overrides). The root-level `vcs` block is never returned by `GET /config`. See [Version Control (VCS) Guide](./version-control.md) for full details on configuration, API endpoints, squash retention, and remote push.

---

## processing: Processing Ceilings

**v0.21.0+**

```json
{
  "processing": {
    "maxFileBytes": "64m",
    "maxChunksPerFile": 5000,
    "maxTextBytes": "8m"
  }
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `maxFileBytes` | `number \| string` | `"64m"` | Largest file processed, checked with `stat` before extraction (files only; a source response keeps its 10 MiB cap). Bytes, or a string with a `k`, `m` or `g` suffix (binary units). |
| `maxChunksPerFile` | `number` | `5000` | Most chunks one document (file or source) may split into. |
| `maxTextBytes` | `number \| string` | `"8m"` | Largest extracted text of one document, in UTF-8 bytes. |

A document over a ceiling has its points deleted and a `too_large` issue recorded (a source document answers `failed` with code `too_large`). A value equal to the ceiling is allowed. The ceilings are read for each document, so a reload applies to the next one; after raising one, `POST /reindex` with scope `issues` brings the documents back. The checks run before the unchanged-content check, so a document already indexed is deleted the next time it is processed.

The defaults come from a survey of a 780,178-point collection (332,481 files), where only the single largest file, at 6,185 chunks, was over. To re-derive them, or to list the documents a set of ceilings would make `too_large` before applying them, run the read-only survey from a clone of the repository:

```bash
node scripts/corpus-survey.mjs --url http://localhost:6333 --collection <collectionName> [--api-key <key>] [--max-file-bytes 64m] [--max-chunks 5000] [--max-text-bytes 8m] [--json survey.json]
```

It prints the documents-by-chunk-count distribution and every document over a ceiling. Its text size is the sum of the stored chunks, an upper bound (chunk overlap counts twice).

---

## sources: Source Documents

**v0.20.0+**

Named HTTP callbacks for [source documents](./source-documents.md): records that live in another system and are retrieved by reference (`<name>://<id>`).

```json
{
  "sources": {
    "app": {
      "url": "https://app.internal.example/watcher/documents/{id}",
      "headers": { "Authorization": "Bearer ${APP_CALLBACK_TOKEN}" },
      "timeoutMs": 10000,
      "concurrency": 8
    }
  }
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| _key_ | `string` | — | Source name used in references: a lowercase letter, then 1–31 of `[a-z0-9-]`. |
| `url` | `string` | **Required** | Callback URL template containing `{id}`. Each `/`-segment of the id is URL-encoded; slashes are kept. Absolute `http`/`https` only, with `{id}` outside the scheme, host and port. |
| `headers` | `Record<string, string>` | `undefined` | Headers sent with every callback. |
| `timeoutMs` | `number` | `10000` | Callback timeout (ms). |
| `concurrency` | `number` | `8` | Max concurrent callbacks to this source. |

- `url` and `headers` support `${ENV_VAR}`; an unresolved reference stops the service at startup.
- Read at startup only: restart to change.
- Never exposed by `GET /config`.
- Unknown keys under a source (for example `timeout`) are ignored with a warning: logged at startup and on config reload, and returned by `POST /config/validate` as `warnings`.
- Callback responses larger than 10 MiB fail with `source_unavailable` (`response too large`).

See the [Source Documents guide](./source-documents.md#the-callback-contract) for the callback contract.

---

## Environment Variable Substitution

All string fields support `${ENV_VAR}` template syntax:

```json
{
  "embedding": {
    "apiKey": "${GOOGLE_API_KEY}"
  },
  "vectorStore": {
    "url": "https://qdrant.example.com:6333",
    "collectionName": "jeeves_archive",
    "apiKey": "${QDRANT_API_KEY}"
  }
}
```

When the config is loaded (at startup and on every reload), these are replaced with the environment variable values. A reference to a variable that is not set is left as the literal `${...}` text, except for the secret-bearing values `api.apiKey`, `sources.*.url` and `sources.*.headers.*`: there a reference that cannot be resolved stops the service at startup (the error names the config path, never the value). Set templates in inference rules use Handlebars `{{...}}` syntax (e.g. `{{frontmatter.title}}`), which is distinct from the `${...}` environment variable syntax used in config values like `embedding.apiKey`.

---

## Example: Full Configuration

```json
{
  "description": "Production watcher indexing organizational documents across email, meetings, and projects",
  "schemas": {
    "base": {
      "type": "object",
      "properties": {
        "domain": {
          "type": "string",
          "description": "Content domain",
          "uiHint": "select"
        }
      }
    }
  },
  "watch": {
    "paths": [
      "d:/email/archive/**/*.json",
      "d:/meetings/**/*.{txt,md}",
      "d:/projects/**/*.{md,pdf,docx}"
    ],
    "ignored": ["**/node_modules/**", "**/.git/**"],
    "debounceMs": 2000,
    "stabilityThresholdMs": 500
  },
  "configWatch": {
    "enabled": true,
    "debounceMs": 1000,
    "reindex": "issues"
  },
  "embedding": {
    "provider": "gemini",
    "model": "gemini-embedding-001",
    "apiKey": "${GOOGLE_API_KEY}",
    "chunkSize": 1000,
    "chunkOverlap": 200,
    "dimensions": 3072,
    "rateLimitPerMinute": 4000,
    "concurrency": 5
  },
  "vectorStore": {
    "url": "http://localhost:6333",
    "collectionName": "jeeves_archive"
  },
  "stateDir": "d:/jeeves-watcher/state",
  "api": {
    "host": "127.0.0.1",
    "port": 1936
  },
  "inferenceRules": [
    {
      "name": "meetings-classifier",
      "description": "Classify meeting transcripts and notes",
      "match": {
        "properties": {
          "file": {
            "properties": {
              "path": { "type": "string", "glob": "d:/meetings/**" }
            }
          }
        }
      },
      "schema": ["base", { "properties": { "domain": { "set": "meetings" } } }]
    }
  ],
  "search": {
    "scoreThresholds": {
      "strong": 0.85,
      "relevant": 0.7,
      "noise": 0.5
    }
  },
  "logging": {
    "level": "info",
    "file": "./logs/watcher.log"
  }
}
```
