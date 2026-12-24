# Jeeves Watcher 🎩

Filesystem watcher that keeps a Qdrant vector store in sync with document changes.

## Overview

`jeeves-watcher` monitors a configured set of directories for file changes, extracts text content, generates embeddings, and maintains a synchronized Qdrant vector store for semantic search. It automatically:

- **Watches** directories for file additions, modifications, and deletions
- **Extracts** text from various formats (Markdown, PDF, DOCX, HTML, JSON, plain text)
- **Chunks** large documents for optimal embedding
- **Embeds** content using configurable providers (Google Gemini, Amazon Bedrock, mock for testing)
- **Syncs** to Qdrant for fast semantic search
- **Enriches** metadata via rules and API endpoints
- **Indexes source documents** (v0.20.0+): records that live in another system, retrieved by HTTP callback when the owner notifies the watcher (`POST /documents`)

### Source Documents and the SDK

Besides files, the watcher can index records owned by another application (chat threads, tickets, database rows). The application notifies the watcher with a reference such as `app://chat/thread/<id>` and a designated inference rule; the watcher calls back to a URL configured under `sources`, renders the JSON record with the rule, embeds it and keeps its points in sync. The watcher keeps no copy of the record. See the [Source Documents guide](packages/service/guides/source-documents.md).

[`@karmaniverous/jeeves-watcher-sdk`](packages/sdk/README.md) is a typed TypeScript client for the application-facing API (search, scan, render, metadata, reindex, issues, document notify/delete). When the API is exposed beyond localhost, protect it with `api.apiKey` ([Authentication](packages/service/guides/api-reference.md#authentication)).

### Architecture

![System Architecture](packages/service/assets/system-architecture.png)

For detailed architecture documentation, see [packages/service/guides/architecture.md](packages/service/guides/architecture.md).

## Prerequisites

- **Node.js** >=24.22.2
- **Qdrant** must be running and reachable before starting jeeves-watcher. The Qdrant collection is created automatically on first startup — no manual collection creation required.

## Quick Start

### Installation

```bash
npm install -g @karmaniverous/jeeves-watcher
```

### Initialize Configuration

Create a new configuration file in your project:

```bash
jeeves-watcher init -o ./config
```

`-o` names the output directory; this writes `./config/config.json` with sensible defaults (an existing file is left untouched). The template sets `embedding.dimensions` to `768`; with Gemini (`gemini-embedding-001` returns 3072-dimensional vectors) change it to `3072` before the first start.

### Configure

Edit `./config/config.json` to specify:

- **Watch paths**: Directories to monitor
- **Embedding provider**: Google Gemini, Amazon Bedrock (Cohere Embed v4), or mock (for testing)
- **Qdrant connection**: URL and collection name
- **Inference rules**: Automatic metadata enrichment based on file patterns

Example minimal configuration:

```json
{
  "watch": {
    "paths": ["./docs"],
    "ignored": ["**/node_modules/**", "**/.git/**"]
  },
  "embedding": {
    "provider": "gemini",
    "model": "gemini-embedding-001",
    "apiKey": "${GOOGLE_API_KEY}"
  },
  "vectorStore": {
    "url": "http://localhost:6333",
    "collectionName": "my_docs"
  }
}
```

### Start Watching

```bash
jeeves-watcher start -c ./config/config.json
```

The watcher will:

1. Index all existing files in watched directories
2. Monitor for changes
3. Update Qdrant automatically

## CLI Commands

| Command | Description |
| --- | --- |
| `jeeves-watcher start -c <path>` | Start the filesystem watcher (foreground) |
| `jeeves-watcher init -o <dir>` | Write a default `config.json` into `<dir>` (pass `-o`: without it the command fails) |
| `jeeves-watcher status` | Probe service health and version (`GET /status`) |
| `jeeves-watcher reindex` | Trigger a scoped reindex (default `rules`) |
| `jeeves-watcher rebuild-metadata` | Rebuild the enrichment store from Qdrant payloads |
| `jeeves-watcher search <query>` | Search the vector store |
| `jeeves-watcher enrich <path>` | Enrich document metadata with key-value pairs |
| `jeeves-watcher config validate -c <path>` | Validate a config file against the schema |
| `jeeves-watcher service <action>` | Manage the watcher as a system service (`install`, `uninstall`, `start`, `stop`, `restart`, `status`) |
| `jeeves-watcher scan` | Scan the vector store with filter-only queries |
| `jeeves-watcher config [jsonpath]` | Query the effective config via JSONPath |
| `jeeves-watcher issues` | Show indexing issues and errors |
| `jeeves-watcher helpers` | Show loaded map and template helpers |
| `jeeves-watcher config apply [-f <file>] [--replace]` | Merge a config patch (file or stdin) into the running service's config, validate, write and reload |

The API commands (`search`, `enrich`, `scan`, `walk`, `reindex`, `rebuild-metadata`, `issues`, `helpers`, `vcs ...`, `config`, `config apply`) call the API through the SDK with a 60 s timeout and accept `--api-key` (default: the `JEEVES_WATCHER_API_KEY` environment variable); their errors print `<code>: <message>` (a `401` adds key guidance). See the [CLI Reference](packages/service/guides/cli-reference.md).

## Configuration

### Environment Variable Substitution

Config strings support `${VAR_NAME}` syntax for environment variable injection:

```json
{
  "embedding": {
    "apiKey": "${GOOGLE_API_KEY}"
  }
}
```

If `GOOGLE_API_KEY` is set in the environment, the value is substituted at config load time. Set templates in inference rules use Handlebars `{{...}}` syntax (e.g. `{{frontmatter.title}}`), which is distinct from the `${...}` environment variable syntax used in config values like `embedding.apiKey`.

### Watch Paths

```json
{
  "watch": {
    "paths": ["./docs", "./notes"],
    "ignored": ["**/node_modules/**", "**/*.tmp"]
  }
}
```

- **`paths`**: Array of glob patterns or directories to watch
- **`ignored`**: Array of patterns to exclude
- **`respectGitignore`**: (default: `true`) Skip processing files ignored by `.gitignore` in git repositories. Nested `.gitignore` files are respected within their subtree. A `watch.paths` entry can override it for its own files: `{ "path": "...", "respectGitignore": false }`.
- **`moveDetection`**: (optional) Correlate unlink+add events as file moves to avoid re-embedding. `enabled` (default: `true`), `bufferMs` (default: `2000`) — how long to buffer unlink events before treating as deletes.

### Embedding Provider

#### Google Gemini

```json
{
  "embedding": {
    "provider": "gemini",
    "model": "gemini-embedding-001",
    "apiKey": "${GOOGLE_API_KEY}"
  }
}
```

#### Amazon Bedrock

```json
{
  "embedding": {
    "provider": "bedrock",
    "model": "us.cohere.embed-v4:0",
    "dimensions": 1536
  }
}
```

AWS credentials come from the SDK's default chain (instance role, SSO profile); see the [configuration](packages/service/guides/configuration.md#amazon-bedrock) and [deployment](packages/service/guides/deployment.md#amazon-bedrock) guides.

### Vector Store

```json
{
  "vectorStore": {
    "url": "http://localhost:6333",
    "collectionName": "my_collection"
  }
}
```

### Inference Rules

Automatically enrich metadata based on file patterns using declarative JSON Schemas:

```json
{
  "schemas": {
    "base": {
      "type": "object",
      "properties": {
        "domain": {
          "type": "string",
          "description": "Content domain"
        }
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
            "type": "object",
            "properties": {
              "path": { "type": "string", "glob": "**/meetings/**" }
            }
          }
        }
      },
      "schema": [
        "base",
        {
          "properties": {
            "domain": { "set": "meetings" },
            "category": { "type": "string", "set": "notes" }
          }
        }
      ]
    }
  ]
}
```

Inference rules use `schema` arrays that reference global named schemas. Type coercion automatically converts string interpolation results to declared types (integer, number, boolean, array, object). See [Inference Rules Guide](packages/service/guides/inference-rules.md) for details.

### Chunking

Chunking settings are configured under `embedding`:

```json
{
  "embedding": {
    "chunkSize": 1000,
    "chunkOverlap": 200
  }
}
```

### Enrichment Store

Enrichment metadata (from `POST /metadata` or `watcher_set_metadata`) is stored in a SQLite database at `<stateDir>/enrichments.sqlite`, using Node's built-in `node:sqlite` module (no native addon). Enrichments survive full reindexes. Composable merge: scalar fields overwrite, array fields union+deduplicate with inference rule output.

```json
{
  "stateDir": ".jeeves-metadata"
}
```

## API Endpoints

The watcher provides a REST API (default port: 1936):

| Endpoint | Method | Description |
| --- | --- | --- |
| `/status` | GET | Health check, uptime, collection (name, point count, dimensions, system index states), reindex and initial-scan state, VCS and embedding health; `degraded` while embeddings fail or a VCS breaker is tripped |
| `/openapi.json` | GET | OpenAPI 3.1 document of the catalog routes (every route above and below); open like `/status` |
| `/search` | POST | Semantic search (`{ query: string, limit?: number, offset?: number, filter?: object }`; unknown keys are rejected) |
| `/render` | POST | Render a document through inference rules (`{ path }` or `{ source }`) (v0.8.0+) |
| `/search/facets` | GET | Schema-derived search facet definitions with live values (v0.8.0+); `?rules=a,b` scopes them to those rules (v0.21.0+) |
| `/search/facets/counts` | POST | Approximate value counts per indexed field over a filter, each document once, or `{ min, max }` for number and date fields (`{ fields, filter?, rules?, limit? }`) (v0.21.0+) |
| `/metadata` | POST | Update document metadata with schema validation (`{ path \| source, metadata: object }`) |
| `/documents` | POST | Notify changed source documents (`{ documents: [{ source, rule }] }`); `202`, or per-document results with `?wait=true` (v0.20.0+) |
| `/documents/delete` | POST | Delete source documents (`{ sources }` (at most 1000) or `{ filter }`; never deletes file points) (v0.20.0+) |
| `/reindex` | POST | Scoped reindex with blast area plan (`issues`, `rules`, `full`, `path`, `prune` + `dryRun`). `path` accepts `string \| string[]`; scope `path` also accepts `source` references. |
| `/rebuild-metadata` | POST | Rebuild the enrichment store from Qdrant payloads (file points only; system fields are not copied) |
| `/config` | GET | Merged config document (public keys only: never `api`, `sources`, `embedding` or `vectorStore`) with rule values, helpers and issues; optional `?path=<jsonpath>` filter. Rules include `source` attribution. |
| `/config/schema` | GET | JSON Schema of merged virtual document (v0.5.0+) |
| `/walk` | POST | Watched files matching globs (`{ globs: string[] }`), from the watcher's inventory: only files that pass its filters, sorted by path. Returns `{ paths, matchedCount, scannedRoots }`. |
| `/config/match` | POST | Test paths against inference rules (`{ paths: string[] }`) (v0.5.0+) |
| `/issues` | GET | Current embedding failures and processing errors, including documents over a `processing` ceiling (`too_large`) |
| `/rules/register` | POST | Register virtual inference rules from an external source |
| `/rules/unregister` | DELETE | Remove all virtual rules from a source (`{ source }`) |
| `/rules/unregister/:source` | DELETE | Remove all virtual rules from a named source |
| `/scan` | POST | Filter-only point query with cursor pagination (`{ filter, limit?, cursor?, fields?, countOnly? }`) |
| `/config/validate` | POST | Validate a configuration without applying (`{ config?, testPaths? }`) |
| `/config/apply` | POST | Merge a patch, validate, write, and reload configuration (`{ patch, replace? }`; `config` is a deprecated alias of `patch`). The echoed config is redacted like `GET /config`. |
| `/rules/reapply` | POST | Re-apply inference rules to files matching globs (`{ globs }`) |
| `/points/delete` | POST | Delete points matching a Qdrant filter (`{ filter }`) |
| `/vcs/*` | GET/POST | Version control: `status`, `history`, `show`, `diff`, `check-exclusion`, `revert`, `exclude` (see the [Version Control guide](packages/service/guides/version-control.md)) |

Errors are Fastify's standard error body, `{ statusCode, code?, error, message }`: `code` is a `WATCHER_*` code (`WATCHER_ERROR_CODES` in watcher-core, each with one status), a jeeves `JEEVES_*` code or a Fastify `FST_ERR_*` code, and an unexpected failure is a `500` with no `code` and a fixed message (see [Error Handling](packages/service/guides/api-reference.md#error-handling); 0.21 codes and their successors are in [Upgrading](packages/service/guides/upgrading.md#0220)). Every route is an entry of the endpoint catalog (`WATCHER_CATALOG` in watcher-core), which validates its request (an invalid one is `400 FST_ERR_VALIDATION`, its `message` listing the failures) and its response: a response that doesn't match its schema is a `500 JEEVES_RESPONSE_VALIDATION` that only a server bug produces.

### Example: Search

```bash
curl -X POST http://localhost:1936/search \
  -H "Content-Type: application/json" \
  -d '{"query": "machine learning algorithms", "limit": 5}'
```

### Example: Search With Filter

```bash
curl -X POST http://localhost:1936/search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "error handling",
    "limit": 10,
    "filter": {
      "must": [{ "key": "domain", "match": { "value": "backend" } }]
    }
  }'
```

### Facets

A rule schema property with a `uiHint` (or an `enum`) is a search facet: `GET /search/facets` lists the facets with their known values, and `POST /search/facets/counts` counts documents per value (or gives `{ min, max }`) under a filter, such as a tenant's. Each counted field needs a payload index; the service warns about an unknown `uiHint` (at start, at each config reload and when rules are registered) and about a facet field without one (at start and at each config reload). The [Facets guide](packages/service/guides/facets.md) covers the whole path, from rule to filter, with the one `uiHint` table, date conventions and multi-tenant use.

### Example: Update Metadata

```bash
curl -X POST http://localhost:1936/metadata \
  -H "Content-Type: application/json" \
  -d '{
    "path": "/path/to/document.md",
    "metadata": {
      "priority": "high",
      "category": "research"
    }
  }'
```

## OpenClaw Plugin

This repo includes an OpenClaw plugin (`packages/openclaw`) that exposes the jeeves-watcher API as native agent tools:

| Tool | Description |
| --- | --- |
| `watcher_status` | Service health, version and uptime |
| `watcher_service` | Manage the system service (install, uninstall, start, stop, restart, status) |
| `watcher_search` | Semantic search across indexed documents |
| `watcher_set_metadata` | Set or update document metadata |
| `watcher_config` | Query the effective runtime config via JSONPath |
| `watcher_walk` | List watched files matching globs |
| `watcher_validate_config` | Validate a candidate config, optionally testing file paths |
| `watcher_config_apply` | Apply a config patch (response config redacted) |
| `watcher_reindex` | Trigger a scoped reindex with blast area plan |
| `watcher_scan` | Filter-only point query with cursor pagination |
| `watcher_list_issues` | List processing issues (file paths and source references) |
| `watcher_get_vcs_status` | Version tracking state for every root |
| `watcher_list_vcs_history` | Change history by path or glob, optional date range |
| `watcher_show_vcs_file` | File content at a specific version |
| `watcher_diff_vcs` | Changes between two versions, or a version and the last commit |
| `watcher_revert_vcs` | Restore files from a historical version |
| `watcher_exclude_vcs_path` | Exclude or re-include paths from version tracking |
| `watcher_check_vcs_exclusion` | Whether a path is excluded from version tracking, and why |
| `watcher_list_facets` | Search facets: fields, hints and known values |
| `watcher_count_facets` | Document counts per facet value, or a range, under a filter |
| `watcher_render` | Render a document through its inference rules |
| `watcher_match_config` | Test file paths against the inference rules and watch scope |

The plugin is a standard OpenClaw plugin on [`@karmaniverous/jeeves`](https://www.npmjs.com/package/@karmaniverous/jeeves) 0.18 core, installed by `jeeves install`. Every tool is built from the watcher's endpoint catalog by core's toolset and named `watcher_` plus its catalog entry in snake_case; every tool that calls the watcher does so through the [SDK](packages/sdk/README.md), which the plugin installs as a dependency with watcher-core. It writes no workspace files; its always-in-context watcher rules are injected via the `before_prompt_build` hook. See the [OpenClaw Integration Guide](packages/openclaw/guides/openclaw-integration.md) for details.

Plugin configuration supports `apiUrl` (defaults to `http://127.0.0.1:1936`), an optional `apiKey` (sent as a bearer token when the service sets `api.apiKey`; env fallback `JEEVES_WATCHER_API_KEY`) and `configRoot` (no default: set it in plugin config or via `JEEVES_CONFIG_ROOT`; resolved lazily, so the plugin registers before it is set).

## Supported File Formats

- **Markdown** (`.md`, `.markdown`) — with YAML frontmatter support
- **PDF** (`.pdf`) — text extraction
- **DOCX** (`.docx`) — Microsoft Word documents
- **HTML** (`.html`, `.htm`) — content extraction (scripts/styles removed)
- **JSON** (`.json`) — with smart text field detection
- **Plain Text** (`.txt`, `.text`)

Any other extension is read as plain text.

## Releasing

The packages are released one at a time with `npm run release` (or `npm run release:pre`) from each package directory, using the GitHub token in the root's `.env.local` (copy it from `.env.local.template`). The process is [`repo-tools`'](https://github.com/karmaniverous/repo-tools#releasing), and a release tag publishes the docs site. Release order matters: **`packages/core` first**, then its dependents (`packages/sdk`, `packages/service`, `packages/openclaw`).

Each release starts with `repo-tools check-siblings`, which stops it before any version bump, tag or publish when the package's declared range for another package of this repository:

- does not admit the version that package has here. Release the other package first, then [raise the range](#raising-a-range). The check reads the local versions, not the registry, so it passes as soon as the range is raised, even before the other package is published;
- is not a version range, such as `latest`, `workspace:*` or `file:../core` (a `file:` path is accepted in `devDependencies`).

It also stops when the package does not list a package named in `siblings` in its `.release-it.ts`: core for the SDK; core and the SDK for the service and the plugin.

### Raising a range

After releasing a package, run this in the folder of each package that a new version leaves behind:

```bash
npm run check-siblings -- --fix --commit
```

It waits until npm shows the new version (up to about 10 minutes; Ctrl+C stops it, with nothing changed), raises the range, updates `package-lock.json` and commits those two files, which the next release needs: it refuses uncommitted changes. It doesn't push. Without `--commit` it prints the git commands instead, and `npm run check-siblings` alone only says which ranges leave a version out.

## License

BSD-3-Clause

---

Built for you with ❤️ on Bali! Find more great tools & templates on [my GitHub Profile](https://github.com/karmaniverous).

Need a team that builds like this? [John Galt Services](https://johngalt.id) gets it done fast, right, and for less than you'd expect.
