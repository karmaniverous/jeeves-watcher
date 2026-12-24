# Changelog

All notable changes to this project will be documented in this file.

## [0.9.0] - 2026-12-24

### 🚀 Features

- Let a watch path override respectGitignore

### 🐛 Bug Fixes

- Keep a gitignored directory's 403 when no path opts out

### 📚 Documentation

- Say when a gitignored directory target is accepted
- Count an inherited respectGitignore in the path reindex rule
- Comment every property, and correct four wrong descriptions
- Correct what the review found, here and in the guides
- Finish the corrections in the guides
- Name the status exception in the core README

### 🧪 Testing

- Record the respectGitignore override in the wire baseline and cover its wiring

### 🎨 Styling

- Fix what the shared lint rules find

### 🔧 Build & CI

- Take the tooling and its configs from repo-tools

### 📦 Dependencies

- *(deps)* Move every package to jeeves 0.18.0
- *(deps)* Take repo-tools 0.4.1
- *(deps)* Take repo-tools 0.4.2

## [0.8.0] - 2026-12-20

### 🚀 Features

- Amazon Bedrock embeddings and the collection embedding check
- Bedrock commit messages and embedding changes at runtime (0.24.0 P2) (#332) ([#332](https://github.com/karmaniverous/jeeves-watcher/pull/332))
- Embedding token budget, search during a pause, live limits (0.24.0 P2b) (#333) ([#333](https://github.com/karmaniverous/jeeves-watcher/pull/333))
- [**breaking**] A refused exclusion is a 428, with userConfirmed and dryRun (0.24.0 P3, #320)

POST /vcs/exclude over the threshold without



### 🐛 Bug Fixes

- Honour AWS_DEFAULT_REGION for Bedrock, and pin the request timeout

### ⚙️ Chores

- Update dependencies to their latest minor and patch versions

## [0.7.0] - 2026-12-14

### 🐛 Bug Fixes

- *(service)* GET /status answers from cached collection figures (#317)
- *(service)* Status cache sends fixed error text, logs the cause, and shows a quick refresh in the same reply

### 📚 Documentation

- What a rule set can write, the values index, upgrading to 0.23.0 (#324)
- Array sets, ${…} values are still written (#324)

### ⚙️ Chores

- *(core)* Regenerate openapi.json for collection ageMs and error

### 📦 Dependencies

- *(deps)* Depend on @karmaniverous/jeeves ^0.17.0

## [0.6.4] - 2026-12-07

### 📦 Dependencies

- *(deps)* Update dependencies; depend on @karmaniverous/jeeves ^0.13.0

## [0.6.3] - 2026-11-23

### 💼 Other

- Updated dependencies

## [0.6.2] - 2026-11-13

### 🚀 Features

- One exported uiHint vocabulary; warn on unknown uiHints and unindexed facet fields (D206)

### 📚 Documentation

- Facets guide, links into it, skill hint table and the four tools (D206)
- Text filter without an index, pick the fields to count, when the warnings fire, watcher_render for source documents

### 💼 Other

- Updated dependencies

## [0.6.1] - 2026-11-12

### 💼 Other

- Updated dependencies

## [0.6.0] - 2026-11-12

### 🚀 Features

- [**breaking**] Adopt Fastify's standard error body with WATCHER_* codes (#312)

error codes and bodies change; see guides/upgrading.md#0220.



## [0.5.1] - 2026-11-07

### 🐛 Bug Fixes

- *(embedding)* Default rateLimitPerMinute is 4000 items per minute (was 300) (#309)

### 📚 Documentation

- The embedding 429 backoff is capped at max(maxBackoffMs, 65 s); default rate limit slowdown note (#309)

### 💼 Other

- *(vcs)* Default commit message model claude-haiku-5-5; warn once on 404
- Embedding rate limit counts items per minute; 429 pause rules and ceiling (#309)

## [0.5.0] - 2026-11-07

### 🚀 Features

- Prompt rules and skill live in watcher-core (#281)
- WATCHER_CATALOG in watcher-core (#281)
- OpenAPI in watcher-core (#281)
- Name the missing /vcs/show query parameter (#281)
- *(core)* Schemas for the remaining catalog routes (A1)
- *(core)* Catalog entries for every route (A2)
- *(service)* Serve every route from the catalog (A3)
- *(vcs)* Staging, untracking, squash plumbing, git process layer (0.21.0 B2, B3)
- *(vcs)* VCS-only exclusion through .git/info/exclude (spec B4)
- *(config)* Processing ceilings, embedding.alertUrl and the too_large issue type (B5a, B6; D44, D64)
- *(processor)* Lock every document operation; API routes wait 10 s then 503 Retry-After: 10 (B5a; D98, D118)
- *(vectorStore)* File_path system index built in the background, by-filter payload writes and existing-ID reads; health.collection.systemIndexes (B5a; D74, D154)
- *(embedding)* Embedding health with transition alerts, 5-minute back-off cap, health.embedding and status degraded (B6; D86, D88, D89)
- ListFacets rules scoping (A8, D117, D123)
- CountFacets (POST /search/facets/counts, A8)
- *(service)* CountFacets uses approximate facet counts (D194)
- *(core,service)* Health.changeSource in D133's whole shape (B5b, D133, D157)
- *(core,service)* Periodic reconciliation, watch.reconcileIntervalMs (B5b, D111)
- *(service)* On Windows parcel never unsubscribes; rebuilds and subscription recoveries exit for a service-manager restart (D196)
- *(core)* Watch.indexCheckOnStart (default true) and the health.indexCheck schema (D197)
- *(service)* The index check at start: one chunk-0 listing, per-root cap, stat-confirmed deletes through the delete-event path (D197)
- *(service)* The index check's 10% cap applies only once more than 20 of a root's documents are missing; 1,000 unchanged (D198)
- *(service)* Delete an indexed file's points when it fails extraction (D201)

### 🐛 Bug Fixes

- *(core)* Close the vcs/status push error and breaker shapes, enum the exclude action, describe wait
- Independent review findings on the clients
- *(core,service)* Regenerate openapi.json as written; plain docs for the sink methods
- *(service)* Review fixes for the change-source seam and reconciliation
- *(service)* Keep an indexed file's points on a system read error (D201 review)
- *(service)* A file over 2 GiB is a content failure; Node-error wording in every guide (D201 review 3)

### 🔨 Refactoring

- One requiredQueryParam for the vcs/show query schema (#281)
- *(service)* DRY and file-size pass over the catalog completion
- *(vcs)* Exclude nits (threshold constant, remove text, commit message template, VcsManager doc)
- [**breaking**] Verb-first operation names (D77); retire WATCHER_ENDPOINTS (D41)
- *(core)* [**breaking**] Drop the client fetch helpers
- *(core)* Split the catalog entry list into catalog/ modules by kind

### 📚 Documentation

- Document the catalog slice (#281)
- Review fixes for auth exemptions, error formats and key order (#281)
- Review fixes for the skill, API reference and plugin README (#281)
- *(core)* Skill authoring notes for maps, set, frontmatter globs, virtual rules (#258)
- Core README describes the full catalog; walk no longer 500s without a body
- *(logging)* MaxFiles keeps that many rotated files plus the active one (D184); cite D182/D183 in the API reference
- Rollback step for .git/info/exclude, absolute vs root-relative globs, core skill
- *(vcs)* Leading-slash glob with root in the upgrade guide, tool and skill text; stronger remove test
- Clients on the catalog (SDK guide, CLI reference, plugin guide, upgrading)
- Fix health doc-comment order and decision citations (D86, D87, D88)
- *(skill)* Too_large, health.embedding, systemIndexes, degraded causes and the 10 s document-lock 503
- Facets (countFacets, listFacets rules, chunk_index and matched_rules system indexes)
- Parcel change source, directory pairing, switching and native binary (C2, C3)
- Windows restart-on-exit requirement under parcel, restart record and health fields (D196)
- The index check at start (D197): configuration, architecture, API reference, upgrading, deployment, skill
- No 0.17.0 tool name or WATCHER_ENDPOINTS outside the upgrading guide and the tool-name tests (Design 14)
- One 0.20.0 -> 0.21.0 upgrade guide with the full rollback (D95, D171, D173, D180), skill troubleshooting, deployment (inotify limits, NSSM restart on exit, long paths reconcile-only per D199); anchors fixed and docs build at zero warnings (R2)
- RC guide fixes F1-F4, F6, F7 and an accurate over-cap log line (D201)

### 🧪 Testing

- Second-review nits on the fix commits (#281)
- *(vcs)* Assert a timed-out git call is killed, not left to finish; skill: health.vcs

### 🔧 Build & CI

- Pin @karmaniverous/jeeves 0.9.0-0 (D42)
- Patch and minor dependency updates
- Require Node >=24.22.2 (D188)
- *(service)* Pin @parcel/watcher 2.6.0 with its loader, selection and CI binary check (C2, D125)

### ⚙️ Chores

- Pin @karmaniverous/jeeves 0.8.0-5 (#281)
- Update dependencies (patch and minor) (#281)
- Pin jeeves 0.8.0-6; drop fastify-type-provider-zod, zod-openapi, openapi-types
- Pin jeeves 0.8.0
- Patch/minor deps, prettier-ignore generated baselines, squash test timeout
- *(skills)* Trim jeeves-watcher skill description to 160 chars or less

### 📦 Dependencies

- *(deps)* Pin @karmaniverous/jeeves 0.8.0-1 and add catalog plumbing (#281)
- *(deps)* Re-pin @karmaniverous/jeeves to 0.8.0-4 (#281)
- *(deps)* Pin @karmaniverous/jeeves 0.9.0
- *(deps)* Rollup 4.67.5

## [0.4.0] - 2026-10-14

### 🚀 Features

- *(core)* Config schema for payload indexes, API key and sources
- *(core)* Request/response schemas for public API endpoints
- *(service)* Record processing failures as typed issues
- *(service)* POST /documents, POST /documents/delete, source references on render/metadata/reindex
- *(service)* Reindex scopes cover source documents
- Machine-readable error codes on API error responses

### 🐛 Bug Fixes

- Harden delete filters, issue records and config schemas
- *(service)* Harden source processing, reindex routing and shutdown
- *(service)* Client-input errors are 4xx; reindex prepares once
- *(service)* Gemini requests the configured dimensions; init template uses 3072
- *(release)* GitHub release notes and changelog use the new version tag

### 🔨 Refactoring

- One HTTP client contract in core; error status comes from the code
- Shared reindex deps, defaults and work policy; admin route schemas; route handlers wrapped
- Core owns defaults, limits and index-type guards; uniform route registrars

### 📚 Documentation

- Typedoc covers core, sdk and service; fix docs warnings
- *(core)* Rebuild-metadata endpoint description and status uptime comment match the code
- Root README, CONTRIBUTING and package READMEs match the code
- *(core)* StateDir description names values.v8
- Neutral example paths and names in guides, skill and tests

### 🧪 Testing

- Neutral example names; remove client wording from tests and docs
- Route-wide auth, shared limiter, reload and deletion proofs
- Rule handlers, plugin config tools, CLI helpers and edges

### ⚙️ Chores

- Ship LICENSE in every package; core README and license metadata
- Tsdoc config for core; real-git reconciliation tests get the suite's 30 s budget

### 📦 Dependencies

- *(deps)* @karmaniverous/jeeves 0.7.0
- *(deps)* Update dependencies

## [0.3.1] - 2026-09-30

### 🐛 Bug Fixes

- *(vcs)* Resilient commit pipeline and squash guard (#249)

## [0.3.0] - 2026-09-29

### 🚀 Features

- [**breaking**] Move core and service to @karmaniverous/jeeves 0.6.0-4

### 🐛 Bug Fixes

- *(release)* Use --github.preRelease for release-it 21
- Post-e2e fixes for core 0.6 (#238, #239, #240, #241)

### ⚙️ Chores

- Knip and prettier clean-up
- *(core)* Use root TypeScript 6
- Update root package-lock in release-it after:bump hooks

### 📦 Dependencies

- *(deps)* Ncu --peer across all packages (keep @karmaniverous/jeeves pinned)
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-6
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-7
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-8
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-9

### 💼 Other

- Updated jeeves

## [0.2.5] - 2026-06-30

### 🐛 Bug Fixes

- Squashmanager compound defect (#230)

## [0.2.4] - 2026-06-13

### 🚀 Features

- Add shared endpoint catalog in core package (#196)

### 🐛 Bug Fixes

- Replace VCS commit debounce with throttle (#221)

### 🧪 Testing

- Add endpoint catalog unit tests

### 🎨 Styling

- Fix

## [0.2.3] - 2026-06-13

### 🚀 Features

- *(core)* Add staleLockThresholdMs and maxConsecutiveFailures to vcsConfigSchema

## [0.2.2] - 2026-06-12

### 🚀 Features

- Declarative VCS git identity config (#209)

### 🐛 Bug Fixes

- Address Copilot review comments on PR #210

## [0.2.1] - 2026-06-11

### 💼 Other

- Updated jeeves-core

## [0.2.0] - 2026-06-11

### 🚀 Features

- *(vcs)* Phase 1 — foundation (config schema, watch.paths, startup checks)

### 🐛 Bug Fixes

- Export VCS types + fix typedoc anchor
- Address Copilot review comments

### 💼 Other

- Updated core

## [0.1.2] - 2026-05-29

### ⚙️ Chores

- Update dependencies
- Update dependencies

## [0.1.1] - 2026-05-13

### 🚀 Features

- Extract core package with shared schemas, types, defaults, and constants

### 🐛 Bug Fixes

- Address review feedback — remove temp script, tslib external, gemini dimensions

### ⚙️ Chores

- Update all deps, switch core to rollup build, fix lint errors
