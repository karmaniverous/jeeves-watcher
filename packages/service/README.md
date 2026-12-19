# @karmaniverous/jeeves-watcher

Filesystem watcher that keeps a [Qdrant](https://qdrant.tech/) vector store in sync with document changes. Extract text from files, chunk it, generate embeddings, and query your documents with semantic search.

## Requirements

- **Node.js** ≥ 24.22.2

## Features

- **Filesystem watching** — monitors directories for file changes via [@parcel/watcher](https://github.com/parcel-bundler/watcher) (one native subscription per watch root; [chokidar](https://github.com/paulmillr/chokidar) on request or when polling)
- **Multi-format extraction** — PDF, HTML, DOCX, Markdown, JSON and plain text (other extensions are read as plain text)
- **Configurable chunking** — character-based text splitting with overlap control
- **Embedding providers** — Gemini (default), Amazon Bedrock (Cohere Embed v4), or mock (for testing); extensible via provider registry
- **Qdrant sync** — automatic upsert/delete keeps the vector store current
- **Rules engine** — glob-based inference rules for metadata enrichment
- **REST API** — Fastify server for search, status, config, and management, with optional bearer API key (`api.apiKey`)
- **Source documents** — index records owned by another application, retrieved by HTTP callback on notification (`sources` config, `POST /documents`); see the [Source Documents guide](https://docs.karmanivero.us/jeeves-watcher/documents/Service_Guides.Source_Documents.html)
- **SDK** — [`@karmaniverous/jeeves-watcher-sdk`](https://www.npmjs.com/package/@karmaniverous/jeeves-watcher-sdk), a typed TypeScript client for the application-facing API
- **CLI** — `jeeves-watcher init`, `config validate`, `start`, and more

## Version Control (VCS)

The watcher supports optional git-backed version control of watched content. When enabled, every file change under a watch root is automatically committed, providing full history, diff, and revert capabilities.

### Configuration

Add a `vcs` block to your config:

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
      "apiKey": "${ANTHROPIC_API_KEY}"
    },
    "retention": {
      "maxAgeDays": 30,
      "maxVersions": 100,
      "squashCron": "0 0 * * *"
    },
    "defaultAccessToken": "${GIT_TOKEN}"
  }
}
```

| Property | Default | Description |
| --- | --- | --- |
| `vcs.enabled` | `false` | Enable git-backed version control globally |
| `vcs.author.name` / `vcs.author.email` | `"jeeves-watcher"` / `"watcher@localhost"` | Git commit author identity |
| `vcs.commitThrottleMs` | `30000` | Throttle interval (ms) for batching file changes into commits. Min: 1000 |
| `vcs.maxBatchSize` | `1000` | Maximum files per commit batch. Flushes immediately when exceeded. Min: 1 |
| `vcs.maxFileBytes` | `100000000` | Size cap for versioned files (bytes, or `k`/`m`/`g`). A new file over it is not staged; a tracked file that grows past it is untracked in its own commit. `0` disables |
| `vcs.branch` | `"master"` | Git branch name for VCS operations. Squash retention targets this branch, and startup warns when HEAD is not on it |
| `vcs.commitMessage.enabled` | `true` | Enable AI-generated commit messages |
| `vcs.commitMessage.provider` | `"anthropic"` | AI provider (currently only `"anthropic"` supported) |
| `vcs.commitMessage.model` | `"claude-haiku-5-5"` | AI model for commit message generation |
| `vcs.commitMessage.apiKey` | — | API key for the commit message provider. Supports env var substitution |
| `vcs.retention.maxAgeDays` | `30` | Commits older than this are squashed into a baseline |
| `vcs.retention.maxVersions` | `100` | Maximum commits retained per root (older ones squashed) |
| `vcs.retention.squashCron` | `"0 0 * * *"` | Cron schedule for squash retention (5-field, checked every 60s) |
| `vcs.defaultAccessToken` | — | Fallback git access token for all roots. Supports env var substitution |
| `vcs.staleLockThresholdMs` | `60000` | Age (ms) after which a git `index.lock` is considered stale and removed. Min: 5000 |
| `vcs.maxConsecutiveFailures` | `5` | Commit circuit breaker: trips after this many consecutive commit failures. Min: 1 |
| `vcs.circuitBreakerCooldownMs` | `300000` | Cooldown (ms) before a tripped breaker allows one recovery attempt; pending files are kept. Min: 1000 |

### Per-Root Overrides via `watch.paths`

Watch path entries can be objects with per-root VCS overrides:

```json
{
  "watch": {
    "paths": [
      "/data/notes/**/*.md",
      {
        "path": "/data/tickets/**/*.json",
        "vcs": {
          "enabled": false
        }
      },
      {
        "path": "/data/email/**/*.json",
        "vcs": {
          "remote": "https://github.com/org/email-archive.git",
          "accessToken": "${GITHUB_TOKEN}",
          "retention": {
            "maxAgeDays": 7,
            "maxVersions": 50
          }
        }
      }
    ]
  }
}
```

Per-root properties (`remote`, `accessToken`) are only available in per-root overrides. All other `vcs.*` properties can be overridden per root.

### Deployment Notes

- **Git dependency:** `git` must be on the system PATH. The watcher initializes a git repository in each VCS-enabled watch root automatically.
- **stateDir:** With VCS enabled, `stateDir` (default `.jeeves-metadata`) must not overlap any watch root (equal, parent or child): startup fails otherwise. The `.gitignore` the watcher maintains in each VCS root always lists `.git/`, `node_modules/`, `.jeeves-watcher/` and `.jeeves-metadata/`. VCS state (git repos) lives inside the watch roots themselves, not in stateDir.
- **Filesystem constraints:** Each VCS-enabled watch path entry must resolve to a single directory root (not a glob with wildcards in directory segments).

### Remote Push

When `remote` is set on a per-root VCS config, the watcher pushes to the remote after every commit. Configure authentication via `accessToken` (per-root) or `defaultAccessToken` (global fallback):

```json
{
  "vcs": {
    "enabled": true,
    "defaultAccessToken": "${GIT_TOKEN}"
  },
  "watch": {
    "paths": [
      {
        "path": "/data/notes",
        "vcs": {
          "remote": "https://github.com/org/notes-archive.git"
        }
      }
    ]
  }
}
```

Push failures are logged and recorded in `/vcs/status` but do not block commits.

### Squash Retention

To prevent unbounded history growth, the squash retention system periodically compresses old commits into a single baseline. Controlled by `vcs.retention`:

- **`maxAgeDays`** and **`maxVersions`** define retention boundaries. The tighter constraint wins — if `maxAgeDays: 30` would keep 200 commits but `maxVersions: 100` caps at 100, only 100 are retained.
- **`squashCron`** controls when squash runs (e.g., `"0 0 * * *"` = daily at midnight). Checked every 60 seconds.
- After squash, old commits are replaced with a single "historical baseline" commit. If a remote is configured, squash triggers a force push.
- Squash rewrites history with git plumbing only: it never touches the working tree or the index, and moves the branch with a compare-and-swap, so a concurrent commit makes it stop without changing anything.

### API Endpoints

| Endpoint | Method | Description |
| --- | --- | --- |
| `/vcs/status` | GET | VCS state for all roots |
| `/vcs/history` | GET | Commit history for a path/glob |
| `/vcs/show` | GET | File content at a specific commit |
| `/vcs/diff` | GET | Diff between commits |
| `/vcs/revert` | POST | Restore files from a past commit |
| `/vcs/exclude` | POST | VCS-only exclusion (`.git/info/exclude`), untracking matches |
| `/vcs/check-exclusion` | GET | Whether git ignores a path: rule, file, line |

## JsonMap Built-in Helpers

The following helpers are available in every JsonMap `lib` context:

| Helper | Description |
| --- | --- |
| `split(str, sep)` | Split a string into an array |
| `slice(arr, start, end?)` | Slice an array |
| `join(arr, sep)` | Join an array into a string |
| `toLowerCase(str)` | Lowercase a string |
| `replace(str, search, replacement)` | String replacement |
| `get(obj, path)` | Dot-path property access |
| `lookupJson(filePath, key, field?)` | Load a JSON file and look up a value by key |
| `mapLookup(filePath, keys, field)` | Map keys through a JSON lookup, collecting a field from each |
| `fetchSiblings(filePath, options?)` | Extract text from neighboring files for contextual embedding |

### `fetchSiblings`

Retrieves text from sibling files (same directory, same extension) around the current file, useful for contextual embedding (e.g., injecting surrounding email thread messages). JSON siblings use the JSON text derivation; other files are read raw.

**Options:** `{ before?: number (default 3), after?: number (default 1), sort?: "name" | "mtime" (default "name") }`

Returns `string[]` of sibling text. Files that cannot be read are silently skipped. For a source document there is no file to read around, so `fetchSiblings` returns `[]`.

## Install

```bash
npm install @karmaniverous/jeeves-watcher
```

## Quick Start

```bash
# Generate ./config/config.json (--output is a directory)
npx jeeves-watcher init --output ./config

# Validate it
npx jeeves-watcher config validate --config ./config/config.json

# Start the watcher
npx jeeves-watcher start --config ./config/config.json
```

## Documentation

Full docs, guides, and API reference:

**[docs.karmanivero.us/jeeves-watcher](https://docs.karmanivero.us/jeeves-watcher)**

Upgrading an existing deployment? See [Upgrading](guides/upgrading.md).

## License

BSD-3-Clause
