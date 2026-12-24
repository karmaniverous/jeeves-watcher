# Changelog

All notable changes to this project will be documented in this file.

## [0.25.0] - 2026-12-24

### 🚀 Features

- Let a watch path override respectGitignore

### 🐛 Bug Fixes

- A path reindex of a gitignored directory reaches its opted-out files
- Keep a gitignored directory's 403 when no path opts out
- *(service)* Restore files that are not text byte for byte

### 📚 Documentation

- Name the per-path opt-out in the version control guide
- Describe the shared checks and release process
- Correct why the audit exceptions are safe, and note CI's one warning
- Say when a gitignored directory target is accepted
- Count an inherited respectGitignore in the path reindex rule
- List everything the release check refuses
- Comment every property, and correct four wrong descriptions
- Correct what the review found, here and in the guides
- Finish the corrections in the guides
- Name the status exception in the core README
- Name the main CI where the integration workflow was named
- *(service)* Say how a revert restores files
- *(test)* State the Qdrant defaults and the likely cause exactly

### 🧪 Testing

- Record the respectGitignore override in the wire baseline and cover its wiring
- Compare watched paths case-insensitively (Windows roots are lower-cased)
- Pin an empty AWS_DEFAULT_REGION, and keep VcsManager under 300 lines
- Refuse a gitignored target with no marked files when another path opts out
- Drop an unused reply mock
- Make the 0.20.0 wire capture work again
- Check the packages the wire capture loads, and dynamic imports
- Name packages too in the wire harness's portability test
- Stage the bulk files as one object, so slow Windows runs don't time out
- Give git and Qdrant tests time to run on slow Windows runners
- Leave the 30-second limits to the shared Vitest preset
- Keep the longer waits from passing for the wrong reason
- Stop the zero-threshold watcher test from racing its own write
- Check that a stability threshold of 0 turns the wait off
- Make small collections in the throwaway Qdrant

### 🎨 Styling

- Fix what the shared lint rules find

### 🔧 Build & CI

- Take the tooling and its configs from repo-tools
- Stop a release that doesn't list the packages it imports
- Remove the integration workflow, which repeats the main CI

### 📦 Dependencies

- *(deps)* Update aws-sdk bedrock client, qdrant client and rimraf
- *(deps)* Move every package to jeeves 0.18.0
- *(deps)* Take repo-tools 0.4.1
- *(deps)* Take repo-tools 0.4.2
- *(deps)* Take @karmaniverous/jeeves-watcher-core 0.9.0, @karmaniverous/jeeves-watcher-sdk 0.7.0

## [0.24.0] - 2026-12-20

### 🚀 Features

- Amazon Bedrock embeddings and the collection embedding check
- Bedrock commit messages and embedding changes at runtime (0.24.0 P2) (#332) ([#332](https://github.com/karmaniverous/jeeves-watcher/pull/332))
- Embedding token budget, search during a pause, live limits (0.24.0 P2b) (#333) ([#333](https://github.com/karmaniverous/jeeves-watcher/pull/333))
- Search uses its whole wait budget under a saturated bucket (0.24.0 P2c) (#334) ([#334](https://github.com/karmaniverous/jeeves-watcher/pull/334))
- [**breaking**] A refused exclusion is a 428, with userConfirmed and dryRun (0.24.0 P3, #320)

POST /vcs/exclude over the threshold without


- *(service)* Write rendered front matter with yaml, as js-yaml did (#287)

### 🐛 Bug Fixes

- Report a Bedrock timeout or network failure as timeout or network
- Honour AWS_DEFAULT_REGION for Bedrock, and pin the request timeout
- Warn before replacing a collection embedding record that cannot be read
- Classify the Bedrock HTTP/2 client's network failures as network
- *(service)* Read config/validate test paths as indexing does (#330)
- *(service)* Preview test paths with indexing's rule options, inside the watch scope
- *(service)* Preview inside the running watch scope, with indexing's rule wiring
- *(service)* Keep a preview's fetchSiblings inside the running watch scope
- *(service)* Confine a preview's map files and sibling reads to what the running config reads
- *(service)* Confine preview schema files and document what a preview reads
- *(service)* Return preview map and schema skips as warnings
- *(service)* Warn only of used schema skips and skip empty previews
- *(service)* Depend on uuid ^14 rather than any version
- *(service)* Write front matter as js-yaml 5.6 does

### 🔨 Refactoring

- One check of a provider's vectors for Gemini and Bedrock
- One reader of a collection's embedding metadata
- Share the exclude untrack request and the departure strip; keep files under 300 lines
- *(service)* One fold-width helper in the front-matter scalar writer

### 📚 Documentation

- Qualify "nothing written" for a dry run and a refusal in every place
- Qualify the remaining "nothing written" claims for a refusal
- *(service)* State exactly which preview skips warn and what validation reads
- *(service)* Say which js-yaml version drops out-of-range dates

### 🧪 Testing

- Pin the cause walk's depth; count only HTTP/2 transport codes as network
- Pin the SDK refusal's class; docs: a dry run settles an interrupted untrack first
- *(service)* Cover fitsCeiling directly

### ⚙️ Chores

- Update dependencies to their latest minor and patch versions
- Dedupe typescript-eslint and pin js-yaml at 5.5.0

### 💼 Other

- Updated core
- Updated sdk

## [0.23.0] - 2026-12-14

### 🚀 Features

- *(service)* Never write object text or empty strings from a rule set (#324)
- *(service)* Record each rule's own fields in the values index (#324)
- *(service)* Warn about ${...} in a rule set (#324)

### 🐛 Bug Fixes

- *(service)* GET /status answers from cached collection figures (#317)
- *(service)* Status cache sends fixed error text, logs the cause, and shows a quick refresh in the same reply
- *(service)* Status cache age uses a monotonic clock; cold reads share the first read; timeout cause
- *(service)* Read a dotted [key] and a leading this in a single-path set (#324)
- *(service)* An array set drops object and empty elements (#324)
- *(service)* The ${…} warning skips ${{ and names the Handlebars form (#324)
- *(service)* Keep virtual rules across a config reload; reindex after the processor holds new rules (#229, #228)
- *(service)* The latest rules update wins; a bad virtual rule no longer blocks a reload (#229, #228)
- *(service)* An older rule set never replaces a newer one; a failed newer one leaves the older to apply (#228)

### 🔨 Refactoring

- *(service)* Move per-rule values bookkeeping out of apply, one schema warning helper (#324)
- *(service)* Drop an unreachable fallback in lookupPath (#324)
- *(service)* Track rule fields in one helper; apply.ts within 300 lines (#324)

### 📚 Documentation

- What a rule set can write, the values index, upgrading to 0.23.0 (#324)
- Fix the facets guide link to type coercion (#324)
- Array sets, ${…} values are still written (#324)
- Which sets skip object text; array set elements are not spread (#324)
- Split the facets guide's values sentence (#324)
- *(service)* Describe the apply-if-newer rule and registration reindex accurately

### 🧪 Testing

- *(service)* Wire baseline for cached status figures
- *(service)* Clock-step test also checks the refresh after the clock catches up
- *(service)* Legacy set checks in their own file, under 300 lines (#324)
- *(service)* Shared facet warning test helpers; pin unspread array set elements (#324)
- *(service)* A reload overtaken by a newer rules update (#228)

### 📦 Dependencies

- *(deps)* Depend on @karmaniverous/jeeves ^0.17.0

### 💼 Other

- Updated core
- Updated sdk

## [0.22.4] - 2026-12-07

### 🔨 Refactoring

- *(service)* Adopt createServiceCli's catalog and apiKey options

### 📦 Dependencies

- *(deps)* Update dependencies; depend on @karmaniverous/jeeves ^0.13.0

### 💼 Other

- Updated core
- Updated sdk

## [0.22.3] - 2026-11-23

### 🧪 Testing

- *(service)* Satisfy typescript-eslint 8.73 no-unsafe-class-instance-assignment

### 💼 Other

- Updated dependencies
- Updated core
- Updated sdk

## [0.22.2] - 2026-11-13

### 🚀 Features

- One exported uiHint vocabulary; warn on unknown uiHints and unindexed facet fields (D206)

### 🐛 Bug Fixes

- Read no payload indexes when no rule has a facet field; test the merged hint both ways

### 📚 Documentation

- Facets guide, links into it, skill hint table and the four tools (D206)
- Text filter without an index, pick the fields to count, when the warnings fire, watcher_render for source documents

### 🧪 Testing

- Cover a facet config check without inference rules
- Catch a hint-set literal spread over several lines

### 💼 Other

- Updated dependencies
- Updated core

## [0.22.1] - 2026-11-12

### 🐛 Bug Fixes

- *(service)* Depend on the SDK instead of bundling it (D205)

### 📚 Documentation

- The SDK as a dependency of the service and the plugin (D205)
- Correct the 0.22.1 plugin differences, jeeves 0.11, the status timeout

### 💼 Other

- Updated dependencies
- Updated core
- Updated sdk

## [0.22.0] - 2026-11-12

### 🚀 Features

- [**breaking**] Adopt Fastify's standard error body with WATCHER_* codes (#312)

error codes and bodies change; see guides/upgrading.md#0220.



### 🐛 Bug Fixes

- *(service)* Read the stability clock before the stats (#306)
- *(service)* Index a moved file that had no points at its new path (#305)
- Address review of the 0.22.0 error contract (#312, #305, #306)

### 💼 Other

- Updated core

## [0.21.1] - 2026-11-07

### 🐛 Bug Fixes

- *(embedding)* Keep a search reserve in the item rate window so indexing cannot starve search (#309)
- *(embedding)* Default rateLimitPerMinute is 4000 items per minute (was 300) (#309)

### 📚 Documentation

- The embedding 429 backoff is capped at max(maxBackoffMs, 65 s); default rate limit slowdown note (#309)

### 💼 Other

- *(vcs)* Default commit message model claude-haiku-5-5; warn once on 404
- *(embedding)* Behaviour change: rateLimitPerMinute counts embedded items per minute; 429s wait out the quota minute
- Embedding rate limit counts items per minute; 429 pause rules and ceiling (#309)
- *(wire)* Approve the commitMessage.model default change as a config-schema departure (#308)
- *(embedding)* End the 429 retry loop inside the loop
- *(config)* The default rate limit leaves the search reserve free (#309)
- *(embedding)* The search-reserve test fails without the reserve; internal retries keep the reserve (#309)
- Updated core

## [0.21.0] - 2026-11-07

### 🚀 Features

- Prompt rules and skill live in watcher-core (#281)
- WATCHER_CATALOG in watcher-core (#281)
- Service catalog handlers for every slice entry (#281)
- Serve the slice routes from the catalog in 'log' mode (#281)
- Validate catalog responses in 'strict' mode (#281)
- Name the missing /vcs/show query parameter (#281)
- *(service)* Parse front matter with yaml (#203)
- *(core)* Schemas for the remaining catalog routes (A1)
- *(core)* Catalog entries for every route (A2)
- *(service)* Serve every route from the catalog (A3)
- *(vcs)* Staging, untracking, squash plumbing, git process layer (0.21.0 B2, B3)
- *(logging)* Rotate log files with pino-roll and log refusals durably (D171)
- *(vcs)* Bounded RootGitLock wait for API routes (D102)
- *(vcs)* VCS-only exclusion through .git/info/exclude (spec B4)
- *(sdk)* [**breaking**] SDK 0.3.0 on jeeves's catalog client (D36, D53, D60, D78)
- *(cli)* CLI on the SDK with a 60 s timeout; vcs and walk commands (#213); reindex --dry-run (#257)
- *(config)* Processing ceilings, embedding.alertUrl and the too_large issue type (B5a, B6; D44, D64)
- *(processor)* Per-document FIFO locks on a lock primitive shared with RootGitLock (B5a; D98, D118)
- *(processor)* Lock every document operation; API routes wait 10 s then 503 Retry-After: 10 (B5a; D98, D118)
- *(vectorStore)* File_path system index built in the background, by-filter payload writes and existing-ID reads; health.collection.systemIndexes (B5a; D74, D154)
- *(processor)* Metadata writes by filter on a ready keyword index, else by existing IDs (claim-state safe) (B5a; D139, D154)
- *(processor)* Stream embeddings one window at a time under a chunk-0 claim, finalised after orphan cleanup (B5a; D87, #255)
- *(processor)* Processing ceilings: stat before extraction, text bytes and chunk count; too_large deletes the document's points (B5a; D44, D64, D76)
- *(embedding)* Embedding health with transition alerts, 5-minute back-off cap, health.embedding and status degraded (B6; D86, D88, D89)
- *(service)* Chunk_index and matched_rules system indexes (D74, D155)
- *(service)* Facet reads on the vector store (exact counts, range bounds, index types)
- ListFacets rules scoping (A8, D117, D123)
- CountFacets (POST /search/facets/counts, A8)
- *(service)* CountFacets uses approximate facet counts (D194)
- *(service)* Inventory with child-set directory index in FileSystemWatcher (C1, D99, D127, D150)
- *(service)* Drop events under each root's .git (C1, D152)
- *(service)* Process-wide walk limiter and UV_THREADPOOL_SIZE 16 (D170)
- *(core,service)* Health.changeSource in D133's whole shape (B5b, D133, D157)
- *(service)* Shared stability ticker for synthetic events (B5b, D128, D142)
- *(service)* Reconciliation against the inventory (B5b, D90, D91, D179)
- *(core,service)* Periodic reconciliation, watch.reconcileIntervalMs (B5b, D111)
- *(service)* /walk served from the inventory (B5b, D83)
- *(service)* WatchConfigChanged compares usePolling, pollIntervalMs, stabilityThresholdMs (B5b, D100)
- *(service)* ParcelSource with per-root subscriptions and recovery (C2, D109, D131, D156, D179)
- *(service)* Parcel batch pipeline, walk-based initial set and directory pairing (C2, C3, D58, D62, D126, D127, D149, D150, D179)
- *(service)* Parcel load refusal at start and reload, changeSource rebuild key, Linux renewal health (C2, C3, D100, D125, D129, D156, D157, D165, D176, D177)
- *(service)* On Windows parcel never unsubscribes; rebuilds and subscription recoveries exit for a service-manager restart (D196)
- *(core)* Watch.indexCheckOnStart (default true) and the health.indexCheck schema (D197)
- *(service)* The watcher's view for the index check: unwatched and walk-failed roots, inventory membership (D197)
- *(service)* The index check at start: one chunk-0 listing, per-root cap, stat-confirmed deletes through the delete-event path (D197)
- *(service)* Run the index check once after the first initial scan and report health.indexCheck on /status (D197)
- *(service)* The index check's 10% cap applies only once more than 20 of a root's documents are missing; 1,000 unchanged (D198)
- *(service)* Delete an indexed file's points when it fails extraction (D201)

### 🐛 Bug Fixes

- Answer HEAD /vcs/show with the not-found 404 when VCS is off (#281)
- *(vcs)* Print non-ASCII paths unescaped in every git call (#252)
- *(vcs)* A timed-out git read is not git saying no (untrack marker recovery, HEAD read)
- *(vcs)* Only a call that takes the index lock removes it after a timeout
- *(vcs)* One staging budget per batch across index.lock retries (D72)
- *(vcs)* A batch that throws keeps its files and the commit chain alive
- *(vcs)* Count paths in git error messages; warn when only the Windows launcher is available
- *(vcs)* Squash keeps non-UTF-8 commits byte for byte
- *(vcs)* Health.vcs.oldestTrippedAt is the first trip, not the last re-arm
- *(api)* Health.vcs is absent when no root has VCS enabled
- *(logger)* A log stream error goes to stderr instead of crashing; flush the log file on stop
- *(vcs)* A failed squash update-ref with the branch unchanged is an error, not 'the branch moved'
- *(vcs)* A batch that throws counts as a breaker failure and is retried at the next throttle
- *(vcs)* A squash whose update-ref fails after moving the branch to the new tip completes and pushes
- *(vcs)* Exclude drops trailing spaces and refuses whole-root globs before the root lookup
- *(openclaw)* Watcher_reindex keeps 0.17.0's default scope (rules)
- Independent review findings on the clients
- *(embedding)* A success clears only pauses requested before it started; a 429 still pauses every caller
- *(api)* Rebuild-metadata writes each entry under the file's document lock from chunk 0 re-read inside it; state stores built in app/stateStores
- *(embedding)* A success never lifts a stored pause; the capped back-off expires
- *(api)* Rebuild-metadata locks through the processor's own document locks (sourceOperations().withLock)
- *(service)* Resolve facet rule schemas per rule; cache key includes named schemas (review #1, #7, #9)
- *(service)* CountFacets budget covers the index-type read; nothing starts past the deadline; split handler tests (review #2, #5, #8, #1)
- *(service)* Re-review nits: accuracy TSDoc wrap and tail-error note, 503 names the budget in use, helper TSDoc
- *(core,service)* Regenerate openapi.json as written; plain docs for the sink methods
- *(service)* Keep each watch root's case
- *(service)* Review fixes for the change-source seam and reconciliation
- *(service)* Re-review fixes for the reconcile schedule, walk guard and root case
- *(service)* Drop a batch of absences when the root itself is gone (rm -rf of a root, D109); initialWalk test never walks a real /a
- *(service)* Review of D196: hard exit deadline, record kept until the start succeeds, later reindex merged, sticky restartsToRebuild after a release, config-watch scopes only; docs: deletes in the gap need prune
- *(service)* A restart during start keeps the deferred reindex; the exit deadline holds the process open (D196 re-review)
- *(service)* A batch that removes paths waits for its root to settle, so a root deleted with its contents unlinks nothing (D109; failing on Linux since 18a4a54)
- *(service)* Restore the root settle before removals (D109): rm -rf of a root reports a file's delete while the root still exists; the spec-correct D109 test shows the unlink on Linux
- *(service)* Index check re-reads the inventory after the stat, reports a rebuild as stale, names filtered files in the cap warning; tests for removed totals and running (review #301)
- *(service)* An index check a watcher rebuild interrupts runs again after the new initial scan; shutdown waits for it at most shutdownTimeoutMs (review #301)
- *(service)* The index check runs over the watcher that reported the scan; a timed-out stop keeps the stores open; stop re-checked after each stat (review #301)
- *(service)* The scan signal always carries the view; tests reach the stop guard; producer stop typed; runIndexCheck races in their own test file (review #301)
- *(service)* Keep an indexed file's points on a system read error (D201 review)
- *(service)* Keep points on Node ERR_ errors; prove it through the real FileResolver (D201 review 2)
- *(service)* A file over 2 GiB is a content failure; Node-error wording in every guide (D201 review 3)

### 🔨 Refactoring

- Delete the legacy slice route handlers (#281)
- One withErrorCode for core handler error results (#281)
- Delete sendResult and build every generic 500 once (#281)
- Review nits on the catalog handlers (#281)
- Take the tracker status types from watcher-core (#281)
- Source renders run live through no-cache alone (#281)
- Wrap the search call in withFilterErrors once (#281)
- *(service)* DRY and file-size pass over the catalog completion
- *(service)* Metadata handler returns core's MetadataResponse
- *(vcs)* One HEAD-ref reader, runGit for the git check, drop duplicate buffer caps, initInfrastructure out of app (P5 SOLID/DRY)
- *(vcs)* Remove hasDirtyTrackedFiles and indexLockExists, unused since squash dropped its preconditions; test headRef
- *(vcs)* SquashHooks are internal, not public API
- *(vcs)* Exclude-file module and untrack beforeWrite hook
- *(vcs)* Exclude nits (threshold constant, remove text, commit message template, VcsManager doc)
- [**breaking**] Verb-first operation names (D77); retire WATCHER_ENDPOINTS (D41)
- *(util)* PostWithRetry with a 10 s timeout per attempt, shared by the reindex callback (B6; D138, D180)
- *(service)* Facet reads as VectorStoreClient.facets (QdrantFacetStore; index.ts under 300 lines)
- *(service)* One rule-scope selection for both facet routes (selectSchemas)
- *(service)* ChangeSource seam with chokidar behind it (C1, D120)
- *(service)* One keyWithin for every at-or-under key check
- *(service)* Pipeline builder, subscription context and one config-reindex runner; split the D196 reload tests (files under 300 lines)
- *(service)* Stop relies on release dropping the Windows handle (D196)
- *(service)* Share the scroll page retry (prune) as vectorStore/scrollRetry for the index check (D197)
- *(service)* SystemHealth.run and applyClassified keep FileSystemWatcher under 300 lines

### 📚 Documentation

- Document the catalog slice (#281)
- Review fixes for auth exemptions, error formats and key order (#281)
- Review fixes for the skill, API reference and plugin README (#281)
- Core README describes the full catalog; walk no longer 500s without a body
- Every error body lists error before code, including the gated 404
- Log rotation in deployment, logging file naming and pruning, size cap per root and GitHub limits, squash encoding note, upgrade notes for 0.21.0 so far
- *(logging)* MaxFiles keeps that many rotated files plus the active one (D184); cite D182/D183 in the API reference
- P5 upgrade and rollback notes per Design 11; vcs.branch rows; 10 MiB
- Cite D185 for the watch.paths[].vcs.maxFileBytes config-schema departure
- Upgrading notes for unpdf 2 (Node 22 EBADENGINE warning) and chokidar held at 5
- *(vcs)* RootBreaker doc comments on the right methods
- VCS-only exclusion (API reference, version-control and upgrading guides, READMEs, plugin tool descriptions)
- Rollback step for .git/info/exclude, absolute vs root-relative globs, core skill
- *(vcs)* Leading-slash glob with root in the upgrade guide, tool and skill text; stronger remove test
- Clients on the catalog (SDK guide, CLI reference, plugin guide, upgrading)
- Processing ceilings, document locks, streamed write, system indexes and embedding health (B5a, B6)
- Fix health doc-comment order and decision citations (D86, D87, D88)
- Custom factories need the new VectorStore members and withLock; back-off clearing
- Facets (countFacets, listFacets rules, chunk_index and matched_rules system indexes)
- *(service)* Exact single-value counts need chunk_index = 0; accuracy threshold wording (review #3, #6)
- *(service)* Export the types public signatures reference (typedoc 0 warnings)
- Change source, inventory and reconciliation (P11: C1, B5b)
- Parcel change source, directory pairing, switching and native binary (C2, C3)
- Windows restart-on-exit requirement under parcel, restart record and health fields (D196)
- The index check at start (D197): configuration, architecture, API reference, upgrading, deployment, skill
- One 0.20.0 -> 0.21.0 upgrade guide with the full rollback (D95, D171, D173, D180), skill troubleshooting, deployment (inotify limits, NSSM restart on exit, long paths reconcile-only per D199); anchors fixed and docs build at zero warnings (R2)
- *(upgrading)* Rollback commands run as written: PowerShell 5.1-safe over-cap listing with UTF-8 git output, .gitignore ends with a newline before patterns move in, Set-Location $root; D198 floor in First start; wider !!float finder (review 5796658844)
- *(upgrading)* Rollback PowerShell takes the root literally and stops on a wrong one (brackets, fresh window), step 3 without Set-Location; !!float finder allows tabs and CRLF (review 5796908702)
- *(upgrading)* Rollback PowerShell clears $root before resolving it, so a mistyped root never falls back to the last one; test comment says which walk came after the changes (review 5797110354)
- RC guide fixes F1-F4, F6, F7 and an accurate over-cap log line (D201)

### 🧪 Testing

- Capture 0.20.0 wire and 0.17.0 plugin-surface baselines for the catalog slice (#281)
- Cover a missing file named only in the error message; give the serialisation test room (#281)
- Assert status sends no key (#281)
- Lock malformed JSON and 415 on catalog routes to the legacy handler (#281)
- Lock catalog error key order and kill the surviving mutants (#281)
- Drop an unneeded cast in the error-reply cache test (#281)
- The client round trip decodes exactly what the handler returned (#281)
- Second-review nits on the fix commits (#281)
- Catalog registration errors surface from ready() (D29) (#281)
- Lint fix for the D29 registration test (#281)
- *(service)* Stabilise integration setup on Windows CI
- *(service)* 0.20.0 wire baseline for the remaining 22 routes (A1, Design 2)
- *(service)* Cover the catalog handlers' remaining branches
- *(service)* Unknown-key wire scenarios for vcs/diff and vcs/check-exclusion
- *(vcs)* Assert a timed-out git call is killed, not left to finish; skill: health.vcs
- *(wire,logger)* Config-schema departure is watch.paths[].vcs.maxFileBytes only; maxFiles bound both ways, pino-roll count explained
- *(vcs,logger)* Cover health.vcs trips, squash git failure and commit log, raw commit parsing, marker discard without an exclude file, default log level
- *(vcs)* Branch-state warning on the configured branch with a leftover orphan branch, and on another branch
- *(vcs)* GitAdd reads glob characters literally
- *(api)* Coordinator fakes provide getRoots (vcsHealthSource)
- *(vcs)* Give the real cherry-pick conflict test 30 s (timed out on the Windows CI runner)
- *(vcs)* Commit and the untrack write-tree name their index lock
- *(vcs)* Exclude untracks exactly 100 files without confirm
- *(vcs)* 20 s timeout for the real-git exclude suites (loaded hosts)
- *(reindex)* Count the chunk-0 finalise of a re-embedded source document
- *(rules)* A document-lock timeout in rule reapply is rethrown after earlier files are updated
- Cover startup wiring and indexFile; build the embedding alert in initInfrastructure
- *(processor)* Each processing ceiling is read per document (reload applies)
- *(locks)* Hold the first run in embedding so the overlap test fails without document locks
- *(api)* Unit tests for deleteSourceDocuments
- *(metadata)* Harness-in-test integration cases get the 30 s hook budget
- *(service)* Integration expectations include the chunk_index and matched_rules system indexes
- *(service)* CountFacets dependencies in the registerCatalog error tests
- *(service)* Rule schemas without inferenceRules; range bound of a point without payload
- *(service)* CountFacets counts 4 fields at a time; bounded runs never time a task under 1 s
- *(service)* FileSystemWatcher with the real chokidar source on a temp directory
- *(service)* Cover the change-source seam, queue actions, walk and reconcile edges
- *(service)* Pin the walk limit at 8, a directory kept by its child, and pendingStability
- *(service)* Build integration collections in hooks and wait for their index builds
- *(service)* Parcel recovery on the real filesystem; paired-move handlers (D62, D109, D126, D129, D131, D176)
- *(service)* Give the wire baseline scenarios 15 s (the prune dry run walks the package's files and passed 5 s under full-suite load)
- *(service)* Fast wire prune scenario and a serial heavy project, instead of a timeout raise
- *(service)* Subscription error reading (codeOf, isWatchLimitError)
- *(service)* D109 recovery test follows the spec: nothing unlinked while the root is gone, reconciliation unlinks only what really went when it is back
- *(service)* P13 verification leftovers: slow 1,000-file copy under parcel and chokidar (D128), VCS with parcel on Linux and the 20,000-file commit (D129, D146, D152), Windows long paths reconcile-only (D153, D199)
- *(service)* The new watcher tests sleep through node:timers/promises (DRY)
- *(service)* The D128 slow copy writes from a child process, 10 files at a time, and checks its gaps stayed under the window (chokidar emitted early when stats queued on the thread pool)
- *(service)* The D129/D146 test initialises its repo before VcsManager starts (Linux CI: not in a git directory)
- *(service)* Slow copy reads each file as its job is enqueued and expects one read of the final content; D129/D146 commits only at flushes and waits for a renew-and-reconcile after the changes (review 5796658844)
- *(service)* D129/D146 waits for a reconcile that started after the changes (review 5796908702)
- *(service)* The 20,000-file commit test gets 600 s (240-260 s on green Windows CI, over 300 s once)
- *(service)* Wire replay resets git only when the repo changed, one test per scenario, and handler records scoped per test (no leakage after a timeout)
- *(service)* Judge the slow-copy test only on files whose premise held (D201)
- *(service)* Fix three desktop-load flakes and run git/Qdrant-bound tests in their own io project

### 🔧 Build & CI

- Release guard for dependents' core range (#277)
- Pin @karmaniverous/jeeves 0.9.0-0 (D42)
- Patch and minor dependency updates
- Require Node >=24.22.2 (D188)
- *(service)* Pin @parcel/watcher 2.6.0 with its loader, selection and CI binary check (C2, D125)

### ◀️ Reverts

- Hold chokidar at major 5 (owner ruling D186)
- Revert "fix(service): a batch that removes paths waits for its root to settle, so a root deleted with its contents unlinks nothing (D109; failing on Linux since 18a4a54)"

This reverts commit b96160f02f7b950f3e57d5bc8d436dde0fd54d37.

### ⚙️ Chores

- Pin @karmaniverous/jeeves 0.8.0-5 (#281)
- Update dependencies (patch and minor) (#281)
- Point service and plugin at watcher-core 0.5.0-0 (#281)
- Pin jeeves 0.8.0-6; drop fastify-type-provider-zod, zod-openapi, openapi-types
- Pin jeeves 0.8.0
- Patch/minor deps, prettier-ignore generated baselines, squash test timeout
- *(schema)* Regenerate config.schema.json for the D184 maxFiles description
- *(service)* Regenerate config.schema.json (processing, embedding.alertUrl)
- *(service)* Facet latency gate script (D104, D155)
- *(service)* Facet gate measures approximate against exact counts (D194)
- *(service)* Facet gate records host CPU and can wait for a quiet host
- *(service)* Drop unused facet type re-exports (knip)
- *(service)* Index-check:cost measures the index check on a throwaway copy of a live collection (D197)
- *(service)* Index-check:cost census in its own module, under 300 lines (review #301)

### 📦 Dependencies

- *(deps)* Pin @karmaniverous/jeeves 0.8.0-1 and add catalog plumbing (#281)
- *(deps)* Re-pin @karmaniverous/jeeves to 0.8.0-4 (#281)
- *(deps)* Mdast-util-to-markdown 2.2.2 (P5 finishing pre-review)
- *(deps)* Chokidar 6 with the backend pinned to 0.20.0's behaviour; service needs Node 22.22
- *(deps)* Unpdf 2
- *(deps)* Pin @karmaniverous/jeeves 0.9.0
- *(deps)* Rollup 4.67.5

### 💼 Other

- Updated core
- *(service)* The D72 staging-timeout test stages data git cannot finish within 1 ms, asserts no commit and commits the re-queued batch (flaky on Linux CI at 56f93de, 75c0df9)
- *(deps)* Fastify ^5 in the service (R3, D42); undici ^7.30.2 under @qdrant/js-client-rest (npm audit)
- Updated core
- Updated core

## [0.20.0] - 2026-10-14

### 🚀 Features

- *(core)* Config schema for payload indexes, API key and sources
- *(core)* Request/response schemas for public API endpoints
- *(service)* Record processing failures as typed issues
- *(service)* Shared embedding rate limiter with Retry-After
- *(service)* API bearer auth, configured payload indexes, integration harness
- *(service)* Source callback client
- *(service)* Notification queue for source documents
- *(service)* POST /documents, POST /documents/delete, source references on render/metadata/reindex
- *(service)* Reindex scopes cover source documents
- *(sdk)* @karmaniverous/jeeves-watcher-sdk 0.1.0
- CLI and OpenClaw plugin send the API bearer key
- Machine-readable error codes on API error responses

### 🐛 Bug Fixes

- *(service)* Resolve file-based schemas against config dir in /config/validate ([#274](https://github.com/karmaniverous/jeeves-watcher/pull/274))
- Harden delete filters, issue records and config schemas
- *(service)* Bound embedding retries, payload index flags and callback size
- *(service)* Harden source processing, reindex routing and shutdown
- *(cli)* Report unreadable or malformed config patches cleanly
- *(service)* Client-input errors are 4xx; reindex prepares once
- One source-point predicate, redacted config apply, never-throwing reindex callback, separator-aware path scopes
- *(service)* A failed Qdrant read is an error, never "not indexed"
- *(service)* Issues reindex tolerates a failed stored-rule lookup
- *(service)* Gemini requests the configured dimensions; init template uses 3072
- *(service)* GET /config/schema derives from the core config schema
- *(service)* Reindex plans group files by each watch root's static glob prefix
- *(service)* Enrich --json accepts only a JSON object
- *(service)* An over-limit Retry-After fails every caller fast until it has fully passed
- *(release)* GitHub release notes and changelog use the new version tag

### 🔨 Refactoring

- *(service)* Resolver layer for file and source documents; prune guard
- *(service)* Split executeReindex by scope
- One HTTP client contract in core; error status comes from the code
- Shared reindex deps, defaults and work policy; admin route schemas; route handlers wrapped
- Core owns defaults, limits and index-type guards; uniform route registrars
- *(service)* One metadata write path, shared rule options, core defaults, one failure recorder
- *(service)* Per-kind document behaviour, one hash, options object for embed-and-upsert
- *(service)* Retried Qdrant writes, queue idle signals, one source-operations path for the notify queue
- *(service)* Split app wiring below 300 lines; config warnings emitted once by loadConfig
- *(service)* Source rules without file access, one render result, test-support wiring from production
- *(service)* One render-result builder, no file reader for source rules, shared test Qdrant helpers
- *(service)* One WatcherProcessor type, adapter for file-only processors, no source guards in the API

### 📚 Documentation

- Source documents, notify API, auth, payload indexes, SDK
- Typedoc covers core, sdk and service; fix docs warnings
- Document review fixes, error bodies and status shape
- *(service)* Verification citations for the review-2 test changes
- *(service)* Configuration reference matches the config schema and runtime
- *(service)* API reference matches the handlers
- *(service)* Architecture and deployment guides match the code
- *(service)* Inference rules, getting started and CLI reference match the code
- *(service)* Source documents and version control guides match the code
- Root README, CONTRIBUTING and package READMEs match the code
- *(core)* StateDir description names values.v8
- *(service)* VERIFICATION shutdown order and stray punctuation
- Neutral example paths and names in guides, skill and tests
- *(service)* Prettier formatting in api-reference

### 🧪 Testing

- Harden integration harness collection hygiene
- Integration lifecycle for source documents
- Neutral example names; remove client wording from tests and docs
- Provision a throwaway Qdrant for local test runs
- Build the PDF extractor fixture with correct xref offsets
- Route-wide auth, shared limiter, reload and deletion proofs
- Harden throwaway Qdrant provisioning and harness guards
- Split oversized suites and add module docs
- VERIFICATION.md covers Decision 18 and the review fixes
- Prove ingest embedding exhaustion, rate-limit defaults, notify concurrency and CLI key source
- Rule handlers, plugin config tools, CLI helpers and edges
- Reindex guards, prune retries, callback errors, source scopes, config-apply trigger, vcs edges
- *(service)* Cover enrichment merge, prepare, rule errors, render stage, maps, failed deletes, file render fallbacks
- *(service)* Cover limiter back-off cap, attempt override and config wiring, payload deletes, shutdown timeouts, queue stop
- *(service)* Cover test Qdrant provisioning: global setup, binary download, binary and Docker start failures, sweep and URL guard
- *(service)* Strengthen processor, source client, embedding, vector store and config tests
- *(service)* Pin startup warnings to the console, reload reindex deps, stop order, PDF warning and load-time warning suppression
- *(service)* Count embeddings, assert issues and AJV details, isolate integration cases, synchronous notify burst
- *(service)* Keep documents-integration within 300 lines
- *(service)* Split the rules engine suite into matching, set and JsonMap suites

### ⚙️ Chores

- Ship LICENSE in every package; core README and license metadata
- Service resolves the SDK from the workspace, not as a dependency
- Tsdoc config for core; real-git reconciliation tests get the suite's 30 s budget

### 📦 Dependencies

- *(deps)* @karmaniverous/jeeves 0.7.0
- *(deps)* Update dependencies

### 💼 Other

- Updated core

## [0.19.1] - 2026-09-30

### 🐛 Bug Fixes

- *(vcs)* Resilient commit pipeline and squash guard (#249)

### 🔨 Refactoring

- *(vcs)* Address #251 review, SOLID/DRY pass and test hardening

### 🧪 Testing

- *(vcs)* Split oversized VcsManager, SquashManager and VCS handler test files
- *(vcs)* Make pathKey test independent of host OS

### 💼 Other

- Updated core

## [0.19.0] - 2026-09-29

### 🚀 Features

- [**breaking**] Move core and service to @karmaniverous/jeeves 0.6.0-4

### 🐛 Bug Fixes

- Migrate vector search to Qdrant query API; drop meaningless void operators
- *(release)* Use --github.preRelease for release-it 21
- Post-e2e fixes for core 0.6 (#238, #239, #240, #241)
- Tests and typecheck read watcher-core from source, not dist
- [244] fix(service): make git network calls non-interactive

Route push and squash force push through execGitNetwork: -c credential.helper= plus GIT_TERMINAL_PROMPT=0, GCM_INTERACTIVE=never, GIT_ASKPASS/SSH_ASKPASS=echo, so system/global credential helpers (Git Credential Manager) can never block. Tests use loopback 127.0.0.1:9 instead of github.com / invalid.example.com.
- [244] fix(service): clear credential helpers only for injected tokens; drop-at-once test remote

Adopt findings from the parked w243 attempt: always -c core.askPass= with empty GIT_ASKPASS/SSH_ASKPASS, GIT_TERMINAL_PROMPT=0, GCM_INTERACTIVE=never; reset credential.helper only when a token is injected so stored credentials still work. gitPushNonInteractive centralises push URL + policy (SquashManager 471 -> 468 lines). Tests use a local TCP server that drops connections (~ms) instead of 127.0.0.1:9 (~2 s on Windows).
- [245] fix(service): keep the access token off the git command line and out of errors

Send the token to git as a URL-scoped http.<remote>.extraHeader (Basic x-access-token) via GIT_CONFIG_COUNT/KEY/VALUE env for that push only, instead of embedding it in the push URL (which Node echoes in exec error messages/cmd, reaching logs and pushErrors / GET /vcs/status). Credential helpers are still cleared when a token is used (#244). Defence in depth: sanitizeGitError redacts raw, URL-encoded and base64 forms from message, stack, cmd, stderr and stdout. Remove buildAuthenticatedPushUrl.

Closes #245

### 🔨 Refactoring

- *(service)* Migrate EnrichmentStore to node:sqlite

### 🧪 Testing

- [243] test(service): warm Fastify cold start in hooks, close apps

The first onRulesChanged test paid Fastify's lazy require of ~250 CJS
modules (ajv-compiler/ajv/fast-json-stringify), light-my-request's lazy
load on first inject(), and the first ajv rule compile inside its 5s test
budget, which timed out on a slower Windows machine during release:pre.

Warm the full register path in beforeAll, close every app in afterEach,
and drop the unneeded 50ms settle sleeps (executeReindex is invoked
synchronously by the handler). Apply the same warm-up and server close to
integration.test.ts.

Closes #243
- *(vcs)* Make git tests hermetic (ignore system credential helpers)

### ⚙️ Chores

- Knip and prettier clean-up
- *(service)* Update @commander-js/extra-typings to 15
- *(build)* Zero build and typedoc warnings
- Update root package-lock in release-it after:bump hooks

### 📦 Dependencies

- *(deps)* Ncu --peer across all packages (keep @karmaniverous/jeeves pinned)
- *(deps)* Audit fix, transitive overrides, hold extra-typings@14, drop @types/js-yaml
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-6
- *(deps)* Remove better-sqlite3
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-7
- *(deps)* Require watcher-core ^0.2.6-0 (no fallback to 0.2.5)
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-8
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-9

### 💼 Other

- Updated core
- Updated core
- Updated jeeves
- Updated core

## [0.18.12] - 2026-09-22

### 🐛 Bug Fixes

- Use named imports for js-yaml (closes #232)

## [0.18.11] - 2026-06-30

### 🐛 Bug Fixes

- Append /** to bare directory watch paths (fixes #224)
- Squashmanager compound defect (#230)
- Call resumeCommits when pauseCommits throws (#230)

### 🔨 Refactoring

- SOLID/DRY pass on VCS subsystem (#230)

### 📚 Documentation

- Sync guides and README with #230 code changes

### 🧪 Testing

- Close coverage gaps for #230 utilities and error paths

### 💼 Other

- Updated core

## [0.18.10] - 2026-06-13

### 🚀 Features

- Add shared endpoint catalog in core package (#196)

### 🐛 Bug Fixes

- Replace VCS commit debounce with throttle (#221)

### 💼 Other

- Updated core

## [0.18.9] - 2026-06-13

### 🐛 Bug Fixes

- *(vcs)* Add stale lock detection, circuit breaker, and re-queue cap (#219)
- *(app)* Thread VCS callbacks through config reload (#218)
- *(vcs)* Apply retention defaults when retention config is omitted (#216)
- *(api)* Prune incomplete-result safety and retry improvements (#182)
- Address PR #220 review — error handling, circuit breaker, case sensitivity, and test determinism
- Address Copilot review — error handling, circuit breaker reset, Windows case sensitivity, test determinism

### ⚡ Performance

- *(api)* Rewrite computePrunePlan with filter-first approach (#187)

### 📚 Documentation

- Update VCS and prune documentation for new features

### 🎨 Styling

- Lint fix

### 💼 Other

- Updated core

## [0.18.8] - 2026-06-12

### 🐛 Bug Fixes

- *(vcs)* Eliminate redundant baseline enumeration (#214)
- *(vcs)* Address review — flush race, JSDoc, LOC decomposition

## [0.18.7] - 2026-06-12

No changes to this package.

## [0.18.6] - 2026-06-12

### 🐛 Bug Fixes

- Use stdin-based git add to avoid ENAMETOOLONG (#211)
- *(vcs)* Handle EPIPE on gitAddViaStdin stdin writes

## [0.18.5] - 2026-06-12

### 🚀 Features

- Declarative VCS git identity config (#209)

### 🐛 Bug Fixes

- Address Copilot review comments on PR #210

### 💼 Other

- Updated core

## [0.18.4] - 2026-06-12

### 🐛 Bug Fixes

- Case-insensitive VCS path matching on Windows + baseline commit for pre-existing files
- Address Copilot review - baseline skips AI, isBaseline persists across batches, null-byte ls-files, injectable platform

## [0.18.3] - 2026-06-11

### 🐛 Bug Fixes

- *(vcs)* Extract static roots from glob watch paths instead of skipping

## [0.18.2] - 2026-06-11

### 💼 Other

- Installed deps

## [0.18.1] - 2026-06-11

### 🧪 Testing

- Increase VCS test timeouts from 15s to 30s
- Increase timeout for VCS tests that create real git repos

## [0.18.0] - 2026-06-11

### 🚀 Features

- *(vcs)* Phase 1 — foundation (config schema, watch.paths, startup checks)
- *(vcs)* Phase 2 — commit pipeline (debounce, batch, git commit)
- *(vcs)* Phase 3 — read API (status, history, show, diff, check-exclusion)
- *(vcs)* Phase 4 — write API (revert, exclude)
- *(vcs)* Phase 5 — AI-generated commit messages
- *(vcs)* Phase 6 — remote push after commit
- *(vcs)* Phase 7 — squash retention on schedule
- *(vcs)* Gateway credential fallback for AI commit messages (D6)

### 🐛 Bug Fixes

- Export VCS types + fix typedoc anchor
- Address Copilot review comments

### 🔨 Refactoring

- *(vcs)* SOLID/DRY pass — extract shared utilities, separate bootstrap from runtime

### 📚 Documentation

- *(vcs)* Phase 9 — skill, README, code comments, TOOLS.md
- *(service)* VCS guide + cross-references in all service guides

### 🧪 Testing

- *(vcs)* Dedicated unit tests for gitExec, vcsBootstrap; cron edge case

### 💼 Other

- Updated core

## [0.17.11] - 2026-05-29

### 🐛 Bug Fixes

- Case-insensitive path matching on Windows (#199)
- Pass offset through hybrid search path (#200)
- Eliminate double collection scroll on live prune (#182)
- Batch embedding calls to respect Gemini 100-doc limit (#186)
- Consume substituteEnvVars from jeeves core (#202)
- Sort imports and revert ajv bump for fastify compat

### 📚 Documentation

- Fix stale prune response and collection bootstrap claims in guides

### 🧪 Testing

- Add offset-zero edge case for hybridSearch (#200)

### 🎨 Styling

- Add missing JSDoc offset param + fix stale test module doc

### ⚙️ Chores

- Update dependencies
- Update dependencies

### 💼 Other

- Updated core

## [0.17.10] - 2026-05-16

### 🐛 Bug Fixes

- Pin jeeves-watcher-core dependency to ^0.1.1

## [0.17.9] - 2026-05-13

### 🚀 Features

- Extract core package with shared schemas, types, defaults, and constants

### ⚙️ Chores

- Add npm publish safety net (.npmignore + gitignore *.local)
- Move changelog generation to after:bump hook
- Update all deps, switch core to rollup build, fix lint errors

## [0.17.8] - 2026-05-03

### 💼 Other

- Updated jeeves core

## [0.17.7] - 2026-04-22

### 💼 Other

- Updated jeeves core

## [0.17.6] - 2026-04-15

### 💼 Other

- Updated jeeves-core

## [0.17.5] - 2026-04-08

No changes to this package.

## [0.17.4] - 2026-04-05

### 💼 Other

- Unhoisted jeeves

## [0.17.3] - 2026-04-05

### 💼 Other

- Hoisted jeeves
- Hoisted knip

## [0.17.2] - 2026-04-05

### ⚙️ Chores

- Housekeeping batch (#184, #179, #176, #180, #178)

## [0.17.1] - 2026-04-05

### ⚙️ Chores

- Update deps for @karmaniverous/jeeves-core v0.5.3

## [0.17.0] - 2026-04-03

### 🚀 Features

- Bump core to ^0.5.1, engine floor >=22, adopt getPackageVersion
- Add fetchSiblings built-in JsonMap helper for contextual embedding

### 🐛 Bug Fixes

- Remove unused JSON_TEXT_FIELDS export (knip)
- Break circular dependencies, clean knip config

### 🔨 Refactoring

- Adopt core createConfigApplyHandler for /config/apply
- Adopt core DEFAULT_PORTS for port constants
- SOLID/DRY pass across codebase

### 📚 Documentation

- Update skill, READMEs, and diagrams for v0.17.0
- Sync all documentation and diagrams with implementation

## [0.16.3] - 2026-03-31

### 🚀 Features

- Integrate core 0.4.6 — init() called before descriptor.run()

## [0.16.2] - 2026-03-30

### 🚀 Features

- Integrate core 0.4.5 - add run callback to descriptor

## [0.16.1] - 2026-03-30

### 🐛 Bug Fixes

- Resolve package root for bundled CLI entry point
- Use package-directory for robust package root resolution

## [0.16.0] - 2026-03-30

### 🚀 Features

- Config path migration to jeeves-watcher/config.json (#149)
- Core 0.4.4 + Zod 4, dep updates, descriptor definition
- [PHASE-3] feat: replace hand-rolled CLI with createServiceCli factory (S1)

- Replace CLI entrypoint with createServiceCli(watcherDescriptor)
- Consolidate 7 custom commands into customCommands.ts
- Wire customCliCommands on the descriptor
- Delete 17 dead CLI files (commands, helpers, wrappers)
- Rewrite CLI tests for new structure
- Resolve all knip findings:
  - Remove unused isQdrantAvailable export
  - Remove unused migrateConfigPath/MigrateConfigResult re-exports
  - Make BinaryFileStoreOptions interface non-exported
- [PHASE-3] feat: adopt core status handler + getBindAddress (S2/S3)

- Replace /status handler with core createStatusHandler factory
  - Watcher-specific health data (collection, reindex, initialScan) moved to getHealth callback
  - Response shape now follows core StatusResponse convention
- Adopt getBindAddress('watcher') for service bind address (S3)
- Keep watcher-specific /config/apply handler (core factory assumes config-init semantics that don't fit the live-config/reindex model)

### 🐛 Bug Fixes

- [#161] fix: catch async rejection in onRulesChanged instead of swallowing it

The buildTemplateEngineAndCustomMapLib promise was fire-and-forget with
`void`, silently discarding rejections. Replace with explicit .catch()
that logs the error so failures are visible and diagnosable.

Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>
- [#159] fix: add try/catch to facets handler for config and schema errors

getConfig() and buildFacetSchema() can throw on malformed inference rule
configs. Wrap both in try/catch to return graceful error responses
instead of crashing the endpoint.

Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>
- [#162] fix: batch embedAndUpsert to prevent OOM on large files

embedAndUpsert previously sent all chunk points in a single upsert call,
causing OOM on large files. Add configurable batch size (default 50) and
loop upserts in batches. Includes tests for batching behavior.

Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>
- Improve Phase 0 fixes - add tests, graceful facets degradation, waitForIdleWorkers
- Guard upsertBatchSize against zero/negative (Gemini review)
- Address Gemini review - log migration errors, remove unused resolveConfigDir

### 🔨 Refactoring

- SOLID/DRY review — extract shared patterns, consolidate constants

### 📚 Documentation

- Sync all documentation with current implementation
- Align guide index structure with jeeves-server pattern

### 🧪 Testing

- Improve coverage for touched code, remove trivial and dead tests

## [0.15.2] - 2026-03-28

### 🐛 Bug Fixes

- Linux CI compatibility — cross-platform path test and skip integration tests without Qdrant
- Use getter for fileSystemWatcher in API handlers (#153)
- EnrichmentStore SQLite recovery on startup (#152)
- Address PR review feedback on #152
- QdrantClient write path leaks undici Agents (#150)
- Pause event queue during prune to prevent ECONNRESET under load
- Ensure queue resumes on all error paths (Gemini review)
- Drain in-flight queue work before prune scroll

### 🔨 Refactoring

- Address PR review feedback on #151
- Address PR review feedback on #150

### ⚡ Performance

- ValuesManager binary serialization and debounced flush (#151)

### 🧪 Testing

- Simplify walk rebuild getter test

## [0.15.1] - 2026-03-25

No changes to this package.

## [0.15.0] - 2026-03-24

### 🚀 Features

- Add full hot-reload with watcher rebuild on config change (#113)

### 🐛 Bug Fixes

- Close EnrichmentStore on shutdown (#145), fix schema path resolution in metadata validation (#116)

### 🔨 Refactoring

- Replace captured config with getter pattern in API handlers (#144, #146)
- Convert remaining captured config refs to getters in status, render, walk, search handlers (SOLID/DRY)

### ⚡ Performance

- Cache compiled rules in configMatch handler, invalidate on config change

### ⚙️ Chores

- Un-export unused types flagged by knip

## [0.14.0] - 2026-03-23

### 🚀 Features

- Extend interfaces for move detection and enrichment store
- Add EnrichmentStore and composable merge utility
- Add ContentHashCache for move detection
- Add MoveCorrelator and wire into FileSystemWatcher
- Implement DocumentProcessor.moveFile for zero-embedding moves

### 🔨 Refactoring

- Wire EnrichmentStore into processor, remove sidecar metadata system

### 🧪 Testing

- Remove trivial tests, add move pipeline integration tests

## [0.13.0] - 2026-03-22

### 🚀 Features

- Upgrade @karmaniverous/jeeves to ^0.3.0

## [0.12.0] - 2026-03-21

### 🚀 Features

- Adopt @karmaniverous/jeeves core v0.2.0 SDK (#138) ([#138](https://github.com/karmaniverous/jeeves-watcher/pull/138))

## [0.11.1] - 2026-03-19

No changes to this package.

## [0.11.0] - 2026-03-18

### 🐛 Bug Fixes

- Add tagPrefix to auto-changelog config for monorepo tags

### 📚 Documentation

- Sync documentation with implementation, replace Mermaid/ASCII with PlantUML diagrams

## [0.10.1] - 2026-03-16

### 🐛 Bug Fixes

- Use chokidar getWatched() for /walk endpoint instead of filesystem traversal

### 🔨 Refactoring

- Use path.join() for getWatchedFiles path construction

## [0.10.0] - 2026-03-15

### 🚀 Features

- *(watcher)* Add initial scan statistics logging
- Add scope validation, rules and path reindex scopes (Fixes 1, 2, 13)
- Version in /status, live scoreThresholds, virtual rule template rebuild, remove dead config keys (Fixes 6, 10, 12)
- Prune reindex scope, blast area plan, dryRun (Fix 14)
- Initial scan visibility + prune scroll resilience (Fixes 15+16)

### 🐛 Bug Fixes

- Wire gitignore filter into reindex path, support standalone .gitignore (Fixes 3, 4)
- Return actionable error details from wrapHandler, fix withCache payload capture (Fixes 7, 9)
- Replace brittle glob parsing in path reindex with full file list + directory filter
- Use package-directory for version resolution in /status
- Rename initialScan.filesProcessed to filesEnqueued for clarity
- [FIX-19] fix: rename CLI config-reindex to reindex, fix stale doc refs, clean watch.ignored
- [FIX-19] fix: consolidate CLI reindex commands, fix scope validation, update dev plan

### 📚 Documentation

- Update all guides for reindex scopes, dryRun, plan, and version ([#118](https://github.com/karmaniverous/jeeves-watcher/pull/118))
- Add initialScan to api-reference and SKILL.md

### 🧪 Testing

- Fix mock dependencies and test assertions for reindex and cache handlers

### ⚙️ Chores

- Fix lint errors in promptInjection, clean up knip config, regenerate schema
- Gitignore generated docs directories
- Remove changelogs (generated at build time)

### 💼 Other

- [FIX-17][FIX-18][FIX-19] feat: API Consolidation (Phase 8)

- Convert POST /config/query to GET /config with unified inference rules
- Rename watcher_query to watcher_config tool
- Rename POST /config-reindex to POST /reindex with array path support
- Update CLI, plugin, and tests to match
- [FIX-20][FIX-21] Phase 9: POST /walk endpoint, watcher_walk tool, auto rules-reindex on rule registration

Fix 20:
- New POST /walk handler: accepts { globs: string[] }, walks watch roots with
  glob intersection, returns { paths, matchedCount, scannedRoots }
- Route registered in api/index.ts
- New watcher_walk OpenClaw tool in watcherTools.ts
- Tests: walk handler (4 tests), plugin tool registration + execution

Fix 21:
- onRulesChanged now extracts match globs from virtual rules
  (match.properties.file.properties.path.glob) and fires executeReindex
  with scope 'rules' and extracted globs array (fire-and-forget)
- Skips reindex when no rules have match globs
- Tests: 3 integration tests via Fastify inject

Docs:
- SKILL.md: added watcher_walk docs, updated API reference table
  (POST /walk, renamed endpoints from Phase 8), renamed watcher_query
  references to watcher_config, noted auto-reindex on rule registration

Quality gates: 492 service tests, 28 plugin tests, zero lint/typecheck/knip errors.
- [REFACTOR] DRY/SOLID pass: extract helpers, consolidate walk functions, separate onRulesChanged
- [TEST] Add missing test coverage: fileScan walk functions, extractMatchGlobs, rules+path reindex, createIsGitignored
- [DOCS] Resolve all docs warnings and root-level knip issues

## [0.9.9] - 2026-03-14

### 🐛 Bug Fixes

- Add nocase to fileScan picomatch calls (#114)

## [0.9.7] - 2026-03-12

### 🐛 Bug Fixes

- Remove HTML escaping from renderDoc markdown output

## [0.9.6] - 2026-03-12

### 🚀 Features

- Support glob/negation patterns in render.frontmatter

## [0.9.5] - 2026-03-10

### 🚀 Features

- Add concurrent file processing for reindex using radash parallel

## [0.9.4] - 2026-03-09

### ⚡ Performance

- *(service)* Use node:https with keep-alive agent for Gemini API

## [0.9.3] - 2026-03-09

### ⚡ Performance

- *(service)* Replace LangChain Gemini wrapper with direct API calls

## [0.9.2] - 2026-03-09

### 🐛 Bug Fixes

- *(service)* Skip live value aggregation for non-enumerated facet uiHint types

## [0.9.0] - 2026-03-08

### 🚀 Features

- *(service)* Add POST /scan handler with cursor-based pagination

### 🐛 Bug Fixes

- *(service)* Clean up scan handler and test lint issues

### 🔨 Refactoring

- *(service)* Extract scrollPage/count helpers, eliminate DRY violations

### 📚 Documentation

- *(service)* Add TypeDoc for scrollPage return type fields
- Add POST /scan and POST /rules/reapply to all documentation

### 🎨 Styling

- Format scrollPage return type

## [0.8.5] - 2026-03-07

### 🐛 Bug Fixes

- *(values)* Decompose array metadata into individual trackable elements
- *(facets)* Reject object-type properties as facets, validate uiHint types
- *(test)* Properly type mock deps in configReindex.test.ts
- *(app)* Pass valuesManager to processor during initialization

### ⚙️ Chores

- Re-encode .gitignore as UTF-8 (was UTF-16 BOM from PowerShell)

### 📦 Dependencies

- *(deps)* Upgrade dependencies (eslint pinned to v9)

## [0.8.4] - 2026-03-07

### 🐛 Bug Fixes

- Update values index before hash check in processFile

### 💼 Other

- Lintfix

## [0.8.2] - 2026-03-07

### 🐛 Bug Fixes

- Pass valuesManager and issuesManager to config-reindex handler

### 💼 Other

- Lintfix

## [0.8.1] - 2026-03-07

### 🐛 Bug Fixes

- Update values index during rules reindex (processRulesUpdate)

## [0.8.0] - 2026-03-07

### 🚀 Features

- Add renderAs field to inference rule schema
- Add renderAs to applyRules and buildMergedMetadata return types
- Add POST /render endpoint with isPathWatched and renderFile
- Add GET /search/facets endpoint with schema-derived facet definitions
- Add Cache-Control no-cache support to withCache, wrap /render endpoint

### 📚 Documentation

- Comprehensive documentation audit fixes
- Add v0.8.0 documentation for renderAs, POST /render, GET /search/facets

### 🧪 Testing

- Add render handler tests and buildMetadata last-match-wins test

### 💼 Other

- Updated diagrams

## [0.7.1] - 2026-03-05

### 🐛 Bug Fixes

- Inject ignored paths and expose watch config in merged document
- Restore strict typings in withCache and fix lint errors

## [0.7.0] - 2026-03-05

### 🚀 Features

- Add renderDoc helper and render block for structured document rendering
- Add api caching and agent bootstrap prompt injection

### 🐛 Bug Fixes

- Use consistent default port 1936 in server.listen() and schema description
- Resolve helper file paths relative to configDir in /config/validate
- Resolve Gemini PR feedback (XSS escaping, js-yaml dump, radash get)

### 🔨 Refactoring

- Review pass — remove dead code, DRY context, harden tests, use radash title
- SOLID/DRY pass — extract buildSyntheticAttributes, shared sleep, deduplicate handlers
- SOLID/DRY pass — deduplicate attributes, handlers, sleep; fix extractor registry

### ⚙️ Chores

- Fix tsdoc warnings (add tsdoc.json, escape > chars in yamlEscape)
- Copy tsdoc.json into package directories

## [0.6.9] - 2026-03-01

### ⚙️ Chores

- Fix all eslint errors (210 → 0) (#76) ([#76](https://github.com/karmaniverous/jeeves-watcher/pull/76))
- Change default port from 3456 to 1936 (#75) ([#75](https://github.com/karmaniverous/jeeves-watcher/pull/75))

## [0.6.8] - 2026-02-28

### 🐛 Bug Fixes

- Read CLI version from package.json instead of hardcoding ([#72](https://github.com/karmaniverous/jeeves-watcher/pull/72))

## [0.6.7] - 2026-02-28

No changes to this package.

## [0.6.6] - 2026-02-28

### 🐛 Bug Fixes

- Use fresh QdrantClient for write ops to avoid stale keep-alive connections

## [0.6.5] - 2026-02-28

### 🚀 Features

- POST /rules/reapply endpoint + plugin auto-reapply after registration (#65) ([#65](https://github.com/karmaniverous/jeeves-watcher/pull/65))

### 🐛 Bug Fixes

- Disable AJV strict mode to suppress schema type warnings (#55) ([#55](https://github.com/karmaniverous/jeeves-watcher/pull/55))

## [0.6.4] - 2026-02-27

### 🐛 Bug Fixes

- Add nocase and dot options to AJV glob keyword

## [0.6.3] - 2026-02-27

### 🐛 Bug Fixes

- Revert unconditional ensureTextIndex from initialization.ts

## [0.6.2] - 2026-02-27

### 🐛 Bug Fixes

- Ensure text index on startup + re-register virtual rules after watcher restart (#60) ([#60](https://github.com/karmaniverous/jeeves-watcher/pull/60))

## [0.6.1] - 2026-02-27

### ⚙️ Chores

- Bump @karmaniverous/jsonmap to 2.1.1

## [0.6.0] - 2026-02-27

### 🚀 Features

- Convert to monorepo with service and openclaw plugin packages
- *(service)* Add filesystem date metadata and line offsets (#46) ([#46](https://github.com/karmaniverous/jeeves-watcher/pull/46))
- *(service)* Handlebars set expressions + date normalization (#47) ([#47](https://github.com/karmaniverous/jeeves-watcher/pull/47))
- *(service)* Add hybrid search with BM25 text index and RRF fusion (#48) ([#48](https://github.com/karmaniverous/jeeves-watcher/pull/48))
- Support external rule file references in inferenceRules config (#50) ([#50](https://github.com/karmaniverous/jeeves-watcher/pull/50))
- Memory slot takeover with virtual rules API (#49) ([#49](https://github.com/karmaniverous/jeeves-watcher/pull/49))

### 🐛 Bug Fixes

- Resolve eslint unbound-method and prettier errors

### 🔨 Refactoring

- Service SOLID/DRY fixes + 54 new tests (#51) ([#51](https://github.com/karmaniverous/jeeves-watcher/pull/51))
- DRY fixes and comprehensive test coverage for openclaw package (#52) ([#52](https://github.com/karmaniverous/jeeves-watcher/pull/52))
- Extract modules to fix 300 LOC violations (#53) ([#53](https://github.com/karmaniverous/jeeves-watcher/pull/53))

### 📚 Documentation

- Add guides index pages for foldable typedoc sections
- Fix template syntax, stale references, and add missing API/tool docs

### ⚙️ Chores

- Convert repo to npm workspaces monorepo
- Fix knip after monorepo split
- Fix docs, READMEs, and rollup config for monorepo
- Make service package ESM-only, remove CJS and IIFE outputs
- Align release-it config for monorepo
- Fix monorepo release-it tags, plugin id, and version sync

### 💼 Other

- Removed docs from release script
