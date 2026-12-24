# Changelog

All notable changes to this project will be documented in this file.

## [0.23.0] - 2026-12-24

### 📚 Documentation

- Comment every property, and correct four wrong descriptions
- Correct what the review found, here and in the guides

### 🧪 Testing

- Keep the longer waits from passing for the wrong reason

### 🎨 Styling

- Fix what the shared lint rules find

### 🔧 Build & CI

- Take the tooling and its configs from repo-tools
- Stop a release that doesn't list the packages it imports

### 📦 Dependencies

- *(deps)* Move every package to jeeves 0.18.0
- *(deps)* Take repo-tools 0.4.1
- *(deps)* Take repo-tools 0.4.2
- *(deps)* Take @karmaniverous/jeeves-watcher-core 0.9.0, @karmaniverous/jeeves-watcher-sdk 0.7.0

## [0.22.0] - 2026-12-20

### 🚀 Features

- [**breaking**] A refused exclusion is a 428, with userConfirmed and dryRun (0.24.0 P3, #320)

POST /vcs/exclude over the threshold without



### 🔨 Refactoring

- Share the exclude untrack request and the departure strip; keep files under 300 lines

### ⚙️ Chores

- Update dependencies to their latest minor and patch versions

### 💼 Other

- Updated core
- Updated sdk

## [0.21.0] - 2026-12-14

### 📚 Documentation

- The plugin builds on jeeves 0.17

### 🧪 Testing

- *(openclaw)* Assert the caret jeeves range in the manifest test

### 📦 Dependencies

- *(deps)* Update dependencies; depend on @karmaniverous/jeeves ^0.13.0
- *(deps)* Depend on @karmaniverous/jeeves ^0.17.0

### 💼 Other

- Updated core
- Updated sdk
- Updated core
- Updated sdk

## [0.20.1] - 2026-11-23

### 💼 Other

- Updated dependencies
- Updated core
- Updated sdk

## [0.20.0] - 2026-11-13

### 🚀 Features

- *(openclaw)* Deferred tools for listFacets, countFacets, render and matchConfig (D206)

### 🐛 Bug Fixes

- *(openclaw)* Count_facets says when a 503 needs a smaller call; render takes exactly one of path or source; 18 domain tools in comments

### 📚 Documentation

- *(openclaw)* Architecture diagram says 18 domain tools

### 🧪 Testing

- *(openclaw)* Dist smoke expects the four D206 tools after the 0.17.0 set

### 💼 Other

- Updated dependencies
- Updated core

## [0.19.1] - 2026-11-12

### 🚀 Features

- *(openclaw)* Call every HTTP tool through the SDK (D205)

### 🐛 Bug Fixes

- *(openclaw)* Report a non-2xx body verbatim, as 0.19.0 did
- *(openclaw)* Carry domain selection aliases into the SDK call

### 📚 Documentation

- Correct the 0.22.1 plugin differences, jeeves 0.11, the status timeout

### 🧪 Testing

- *(openclaw)* Pin a 3xx reply and a blank JEEVES_WATCHER_URL on the SDK path
- *(openclaw)* Pin a query-string apiUrl as a listed difference
- *(openclaw)* Treat a missing or stale watcher-core or SDK build as a stale dist
- *(openclaw)* Re-review nits: alias test asserts the call, distSmoke build-config staleness, README status timeout
- *(openclaw)* Tsconfig in distSmoke staleness; document the build-config inputs
- *(openclaw)* Name the tsconfigs in the distSmoke config comment

### 💼 Other

- Updated dependencies
- Updated core
- Updated sdk

## [0.19.0] - 2026-11-12

### 🚀 Features

- [**breaking**] Adopt Fastify's standard error body with WATCHER_* codes (#312)

error codes and bodies change; see guides/upgrading.md#0220.



### 🐛 Bug Fixes

- Address review of the 0.22.0 error contract (#312, #305, #306)

### 💼 Other

- Updated core

## [0.18.1] - 2026-11-07

### 💼 Other

- Updated core

## [0.18.0] - 2026-11-07

### 🚀 Features

- Prompt rules and skill live in watcher-core (#281)
- Build the catalog plugin tools with core's toolset (#281)
- *(openclaw)* [**breaking**] Every tool built from the catalog (D38, D137)

### 🐛 Bug Fixes

- *(openclaw)* Watcher_reindex keeps 0.17.0's default scope (rules)
- Independent review findings on the clients
- *(service)* Keep an indexed file's points on a system read error (D201 review)

### 🔨 Refactoring

- One registerCatalogTool for the plugin's catalog-built tools (#281)
- *(vcs)* Exclude nits (threshold constant, remove text, commit message template, VcsManager doc)
- [**breaking**] Verb-first operation names (D77); retire WATCHER_ENDPOINTS (D41)
- Finishing passes on the clients

### 📚 Documentation

- Document the catalog slice (#281)
- Review fixes for auth exemptions, error formats and key order (#281)
- Review fixes for the skill, API reference and plugin README (#281)
- VCS-only exclusion (API reference, version-control and upgrading guides, READMEs, plugin tool descriptions)
- Rollback step for .git/info/exclude, absolute vs root-relative globs, core skill
- *(vcs)* Leading-slash glob with root in the upgrade guide, tool and skill text; stronger remove test
- Clients on the catalog (SDK guide, CLI reference, plugin guide, upgrading)
- Change source, inventory and reconciliation (P11: C1, B5b)
- No 0.17.0 tool name or WATCHER_ENDPOINTS outside the upgrading guide and the tool-name tests (Design 14)
- RC guide fixes F1-F4, F6, F7 and an accurate over-cap log line (D201)

### 🧪 Testing

- Capture 0.20.0 wire and 0.17.0 plugin-surface baselines for the catalog slice (#281)
- Assert status sends no key (#281)
- Watcher_reindex forwards path and dryRun only when set (#281)
- Second-review nits on the fix commits (#281)
- *(openclaw)* Skip the dist smoke tests on a stale build (D201)

### 🔧 Build & CI

- Release guard for dependents' core range (#277)
- Pin @karmaniverous/jeeves 0.9.0-0 (D42)
- Patch and minor dependency updates
- Require Node >=24.22.2 (D188)

### ⚙️ Chores

- Pin @karmaniverous/jeeves 0.8.0-5 (#281)
- Update dependencies (patch and minor) (#281)
- Point service and plugin at watcher-core 0.5.0-0 (#281)
- Pin jeeves 0.8.0-6; drop fastify-type-provider-zod, zod-openapi, openapi-types
- Pin jeeves 0.8.0
- Patch/minor deps, prettier-ignore generated baselines, squash test timeout

### 📦 Dependencies

- *(deps)* Pin @karmaniverous/jeeves 0.8.0-1 and add catalog plumbing (#281)
- *(deps)* Re-pin @karmaniverous/jeeves to 0.8.0-4 (#281)
- *(deps)* Pin @karmaniverous/jeeves 0.9.0
- *(deps)* Rollup 4.67.5

### 💼 Other

- Updated core
- Updated core
- Updated core

## [0.17.0] - 2026-10-14

### 🚀 Features

- CLI and OpenClaw plugin send the API bearer key

### 🐛 Bug Fixes

- *(cli)* Report unreadable or malformed config patches cleanly
- *(openclaw)* Prompt context states score thresholds have no defaults
- *(release)* GitHub release notes and changelog use the new version tag

### 🔨 Refactoring

- One HTTP client contract in core; error status comes from the code
- Shared reindex deps, defaults and work policy; admin route schemas; route handlers wrapped

### 📚 Documentation

- Typedoc covers core, sdk and service; fix docs warnings
- Document review fixes, error bodies and status shape
- *(openclaw)* Skill, README and integration guide match the tools; watcher_issues description
- Neutral example paths and names in guides, skill and tests

### 🧪 Testing

- Rule handlers, plugin config tools, CLI helpers and edges

### ⚙️ Chores

- Ship LICENSE in every package; core README and license metadata

### 📦 Dependencies

- *(deps)* @karmaniverous/jeeves 0.7.0
- *(deps)* Update dependencies

### 💼 Other

- Updated core

## [0.16.1] - 2026-09-30

### 💼 Other

- Updated core

## [0.16.0] - 2026-09-29

### 🚀 Features

- *(openclaw)* [**breaking**] Standard OpenClaw plugin on jeeves core 0.6.0 with lazy configRoot

the npx install/uninstall CLI is gone (use jeeves install or
openclaw plugins install); configRoot has no default and must be set in plugin
config or JEEVES_CONFIG_ROOT; the plugin no longer writes TOOLS.md.


- *(openclaw)* Pass lazy apiUrl to createPluginToolset; pin core 0.6.0-4
- [247] feat(openclaw): make watcher_search and watcher_scan direct tools under OpenClaw Tool Search

Register watcher_search and watcher_scan with catalogMode 'direct-only' so OpenClaw 2026.9 Tool Search keeps them model-visible instead of hiding them in the tool_search catalog. guardTool is now generic and preserves descriptor properties. Decompose watcherTools (432 lines) into apiTool/vcsTools modules to honor the 300-line limit.

Closes #247

### 🐛 Bug Fixes

- *(openclaw)* Gate only tools that read configRoot
- *(openclaw)* Gate watcher_service install only
- *(release)* Use --github.preRelease for release-it 21
- Post-e2e fixes for core 0.6 (#238, #239, #240, #241)
- Tests and typecheck read watcher-core from source, not dist
- [248] fix: tell models to call watcher_search/watcher_scan directly, not via tool_call

Stopgap for openclaw/openclaw#161022. Closes #248.

### 📚 Documentation

- *(openclaw)* Update plugin architecture diagram

### 🎨 Styling

- *(openclaw)* Prettier-format openclaw.plugin.json

### ⚙️ Chores

- Knip and prettier clean-up
- *(build)* Zero build and typedoc warnings
- *(release)* Prettier-format openclaw.plugin.json after bump
- Update root package-lock in release-it after:bump hooks

### 📦 Dependencies

- *(deps)* Ncu --peer across all packages (keep @karmaniverous/jeeves pinned)
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-6
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-7
- *(deps)* Require watcher-core ^0.2.6-0 (no fallback to 0.2.5)
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-8
- *(deps)* Pin @karmaniverous/jeeves 0.6.0-9

### 💼 Other

- Updated core
- Updated core
- Updated jeeves
- Updated core

## [0.15.6] - 2026-06-30

### 💼 Other

- Updated core

## [0.15.5] - 2026-06-13

### 🚀 Features

- Add shared endpoint catalog in core package (#196)

### 💼 Other

- Updated core

## [0.15.4] - 2026-06-13

### 📚 Documentation

- Update VCS and prune documentation for new features

### 💼 Other

- Updated core

## [0.15.3] - 2026-06-12

No changes to this package.

## [0.15.2] - 2026-06-12

### 💼 Other

- Updated core

## [0.15.1] - 2026-06-11

### 💼 Other

- Installed deps

## [0.15.0] - 2026-06-11

### 🚀 Features

- *(vcs)* Phase 8 — plugin tools (7 VCS tools)

### 🐛 Bug Fixes

- *(openclaw)* Externalize @karmaniverous/jeeves in rollup config
- Export VCS types + fix typedoc anchor
- Address Copilot review comments

### 📚 Documentation

- *(vcs)* Phase 9 — skill, README, code comments, TOOLS.md
- *(openclaw)* Sync README and integration guide with VCS tools

### 💼 Other

- Updated core

## [0.14.11] - 2026-05-29

### 🐛 Bug Fixes

- *(openclaw)* Add contracts.tools manifest (#192)

### 📚 Documentation

- Sync README and guides with 0.18.0 changes
- Fix stale prune response and collection bootstrap claims in guides

### ⚙️ Chores

- Update dependencies
- Update dependencies

### 💼 Other

- Updated core

## [0.14.10] - 2026-05-16

### 🐛 Bug Fixes

- Pin jeeves-watcher-core dependency to ^0.1.1

## [0.14.9] - 2026-05-13

### 🚀 Features

- Extract core package with shared schemas, types, defaults, and constants

### ⚙️ Chores

- Add npm publish safety net (.npmignore + gitignore *.local)
- Move changelog generation to after:bump hook
- Update all deps, switch core to rollup build, fix lint errors

## [0.14.8] - 2026-05-03

### 💼 Other

- Updated jeeves core

## [0.14.7] - 2026-04-22

### 💼 Other

- Updated jeeves core

## [0.14.6] - 2026-04-15

### 💼 Other

- Updated jeeves-core

## [0.14.5] - 2026-04-08

No changes to this package.

## [0.14.4] - 2026-04-05

### 💼 Other

- Unhoisted jeeves

## [0.14.3] - 2026-04-05

### 💼 Other

- Hoisted jeeves
- Hoisted knip

## [0.14.2] - 2026-04-05

### ⚙️ Chores

- Housekeeping batch (#184, #179, #176, #180, #178)

## [0.14.1] - 2026-04-05

### ⚙️ Chores

- Update deps for @karmaniverous/jeeves-core v0.5.3

## [0.14.0] - 2026-04-03

### 🚀 Features

- Bump core to ^0.5.1, engine floor >=22, adopt getPackageVersion
- Wire gatewayUrl into ComponentWriter for cleanup escalation

### 🐛 Bug Fixes

- Break circular dependencies, clean knip config

### 🔨 Refactoring

- Adopt createPluginToolset, ship watcher_service tool
- Adopt core DEFAULT_PORTS for port constants

### 📚 Documentation

- Update skill, READMEs, and diagrams for v0.17.0
- Sync all documentation and diagrams with implementation

## [0.13.2] - 2026-03-31

### 🚀 Features

- Integrate core 0.4.6 — init() called before descriptor.run()

## [0.13.1] - 2026-03-30

### 🚀 Features

- Integrate core 0.4.5 - add run callback to descriptor

## [0.13.0] - 2026-03-30

### 🚀 Features

- Core 0.4.4 + Zod 4, dep updates, descriptor definition
- [PHASE-4] feat: plugin refactor — core CLI factory, simplified menu, new status shape

O2: Remove ACTION REQUIRED blocks from generateWatcherMenu
  - Core ComponentWriter handles unreachable state independently
  - Function now throws on failure (createAsyncContentCache retains last good value)
O3: Replace hand-rolled plugin CLI with createPluginCli factory
O4: Update status parsing for core StatusResponse convention
  - Read health.collection.pointCount instead of collection.pointCount
- Remove unused DEFAULT_QDRANT_URL constant

### 🔨 Refactoring

- SOLID/DRY review — extract shared patterns, consolidate constants

### 📚 Documentation

- Sync all documentation with current implementation
- Align guide index structure with jeeves-server pattern

## [0.12.1] - 2026-03-25

No changes to this package.

## [0.12.0] - 2026-03-24

### 📚 Documentation

- Update watcher_config_apply skill text to reflect hot-reload capability

## [0.11.0] - 2026-03-23

### 📚 Documentation

- Sync README, SKILL.md with v0.14.0 implementation (move detection, enrichment store)

## [0.10.0] - 2026-03-22

### 🚀 Features

- Upgrade @karmaniverous/jeeves to ^0.3.0

## [0.9.0] - 2026-03-21

### 🚀 Features

- Adopt @karmaniverous/jeeves core v0.2.0 SDK (#138) ([#138](https://github.com/karmaniverous/jeeves-watcher/pull/138))

## [0.8.1] - 2026-03-19

### 🚀 Features

- *(openclaw)* Update to @karmaniverous/jeeves@0.1.6, add servicePackage/pluginPackage

### 🐛 Bug Fixes

- *(openclaw)* Bundle @karmaniverous/jeeves into plugin output
- *(openclaw)* Update @karmaniverous/jeeves to 0.1.3 (content path fix)
- *(openclaw)* Copy core content/ at build time, simplify rollup externals
- *(openclaw)* Include content/ in CLI installer copy list
- *(openclaw)* Add 10s timeout to menu generation fetch calls
- *(openclaw)* Update @karmaniverous/jeeves to 0.1.5 (workspace path priority fix)

### 🔨 Refactoring

- *(openclaw)* Use core resolveWorkspacePath from @karmaniverous/jeeves@0.1.4

## [0.8.0] - 2026-03-18

### 🚀 Features

- *(openclaw)* Adopt @karmaniverous/jeeves core components

### 🐛 Bug Fixes

- Add tagPrefix to auto-changelog config for monorepo tags
- *(openclaw)* Derive plugin version from package.json instead of hardcoding

### 🔨 Refactoring

- *(openclaw)* Upgrade to @karmaniverous/jeeves v0.1.1, use createAsyncContentCache, static imports, real integration tests
- *(openclaw)* Resolve SOLID/DRY violations

### 📚 Documentation

- Add embedding cost behavioral gate to plugin SKILL.md
- Sync documentation with implementation, replace Mermaid/ASCII with PlantUML diagrams

### 🧪 Testing

- *(openclaw)* Add watcherComponent unit tests, document ServiceCommands in spec
- *(openclaw)* Remove trivial typeof tests, add getApiUrl/getConfigRoot coverage

### ⚙️ Chores

- *(openclaw)* Update dev dependencies

## [0.7.0] - 2026-03-15

### 🚀 Features

- Add scope validation, rules and path reindex scopes (Fixes 1, 2, 13)
- Version in /status, live scoreThresholds, virtual rule template rebuild, remove dead config keys (Fixes 6, 10, 12)
- Prune reindex scope, blast area plan, dryRun (Fix 14)

### 🐛 Bug Fixes

- [FIX-19] fix: rename CLI config-reindex to reindex, fix stale doc refs, clean watch.ignored

### 📚 Documentation

- Add score threshold guidance to SKILL.md, reference skill from TOOLS.md injection
- Update all guides for reindex scopes, dryRun, plan, and version ([#118](https://github.com/karmaniverous/jeeves-watcher/pull/118))
- Add initialScan to api-reference and SKILL.md
- Update READMEs with renamed endpoints, tools, and new /walk endpoint

### ⚙️ Chores

- Fix lint errors in promptInjection, clean up knip config, regenerate schema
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
- [DOCS] Resolve all docs warnings and root-level knip issues

## [0.6.2] - 2026-03-12

No changes to this package.

## [0.6.1] - 2026-03-10

### 📚 Documentation

- Document reindex.concurrency in published and dev skills

## [0.6.0] - 2026-03-08

### 🚀 Features

- Add proactive bootstrap diagnostics to prompt injection
- Add renderAs field to inference rule schema
- Add renderAs to applyRules and buildMergedMetadata return types
- *(plugin)* Add watcher_scan tool and update prompt injection

### 🔨 Refactoring

- *(service)* Extract scrollPage/count helpers, eliminate DRY violations

### 📚 Documentation

- *(skill)* Add watcher_scan tool section and query planning guidance
- Add POST /scan and POST /rules/reapply to all documentation

### 📦 Dependencies

- *(deps)* Upgrade dependencies (eslint pinned to v9)

## [0.5.7] - 2026-03-05

### 🚀 Features

- *(openclaw)* Strengthen escalation rule with search-first guidance

### 📚 Documentation

- Comprehensive documentation audit fixes

## [0.5.6] - 2026-03-05

### 🚀 Features

- *(openclaw)* Clean up TOOLS.md watcher section on uninstall

## [0.5.5] - 2026-03-05

### 🚀 Features

- *(openclaw)* Replace agent:bootstrap hook with disk-based TOOLS.md writer

### 🐛 Bug Fixes

- *(openclaw)* Resolve lint and type errors in toolsWriter

## [0.5.4] - 2026-03-05

### 🐛 Bug Fixes

- Prevent watcher menu duplication in TOOLS.md injection

## [0.5.3] - 2026-03-05

### 🐛 Bug Fixes

- *(openclaw)* Use correct registerHook name for prompt injection (#82) ([#82](https://github.com/karmaniverous/jeeves-watcher/pull/82))
- *(openclaw)* Add required name option to registerHook call
- *(openclaw)* Rename hook registration to match plugin name
- *(openclaw)* Align registerHook opts type with OpenClawPluginHookOptions

### 🎨 Styling

- Fix
- Fix

## [0.5.1] - 2026-03-05

### 🐛 Bug Fixes

- Inject ignored paths and expose watch config in merged document

### 💼 Other

- Lintfix

## [0.5.0] - 2026-03-05

### 🚀 Features

- Add api caching and agent bootstrap prompt injection
- Make plugin cache TTL configurable and fix API port fallback mismatch

### 📚 Documentation

- *(skill)* Clarify date normalization convention via toUnix helper
- *(skill)* Add render/template authoring guidance and transformer definitions
- *(skill)* Remove redundant Orientation Pattern and Quick Start step

### ⚙️ Chores

- Copy tsdoc.json into package directories

## [0.4.2] - 2026-03-01

### 🐛 Bug Fixes

- Complete Qdrant systemd setup and add WorkingDirectory to watcher service

### ⚙️ Chores

- Remove memory-core Gemini migration from bootstrap

## [0.4.1] - 2026-03-01

### 🚀 Features

- *(openclaw)* Add complete bootstrap sequence to skill (#78) ([#78](https://github.com/karmaniverous/jeeves-watcher/pull/78))

## [0.4.0] - 2026-03-01

### 🚀 Features

- *(openclaw)* [**breaking**] Remove memory slot takeover, simplify to pure extension

### 🐛 Bug Fixes

- *(openclaw)* Correct embedding alignment config path in skill
- *(openclaw)* Remove deployment-specific content from skill
- *(openclaw)* Add deployment-discovery guidance to skill, prevent assumption of specific domains

## [0.3.13] - 2026-03-01

### 🚀 Features

- *(openclaw)* Add memory → archive escalation pattern to skill

### ⚙️ Chores

- Change default port from 3456 to 1936 (#75) ([#75](https://github.com/karmaniverous/jeeves-watcher/pull/75))

## [0.3.11] - 2026-02-28

### 🚀 Features

- *(openclaw)* Disable memory-core when installing with --memory

### 💼 Other

- Lintfix

## [0.3.10] - 2026-02-28

### 🚀 Features

- *(openclaw)* Brand memory tool responses with provider field

### 🐛 Bug Fixes

- *(openclaw)* Skill proactive check matches positive case only

## [0.3.9] - 2026-02-28

### 📚 Documentation

- *(openclaw)* Add bootstrap, install modes, and proactive posture to skill

## [0.3.8] - 2026-02-28

### 🚀 Features

- *(openclaw)* Decouple plugin from watcher config vocabulary
- *(openclaw)* --memory flag for install CLI

### 💼 Other

- Lintfix

## [0.3.7] - 2026-02-28

### 🐛 Bug Fixes

- Use domains (plural array) in virtual rules and search filter (#66) ([#66](https://github.com/karmaniverous/jeeves-watcher/pull/66))

## [0.3.6] - 2026-02-28

### 🚀 Features

- POST /rules/reapply endpoint + plugin auto-reapply after registration (#65) ([#65](https://github.com/karmaniverous/jeeves-watcher/pull/65))

## [0.3.5] - 2026-02-27

### 🐛 Bug Fixes

- Use glob instead of pattern for virtual rule matching (case-insensitive on Windows)

## [0.3.4] - 2026-02-27

### 🐛 Bug Fixes

- NormalizePath preserves drive letter case to match service path normalization

## [0.3.3] - 2026-02-27

### 🐛 Bug Fixes

- Ensure text index on startup + re-register virtual rules after watcher restart (#60) ([#60](https://github.com/karmaniverous/jeeves-watcher/pull/60))

## [0.3.2] - 2026-02-27

### 🐛 Bug Fixes

- Plugin config lookup uses correct entry key (jeeves-watcher-openclaw) (#59) ([#59](https://github.com/karmaniverous/jeeves-watcher/pull/59))

## [0.3.1] - 2026-02-27

### 🐛 Bug Fixes

- Plugin installer now claims memory slot in OpenClaw config
- Update test fixture to include slots for idempotency check (#58) ([#58](https://github.com/karmaniverous/jeeves-watcher/pull/58))

## [0.3.0] - 2026-02-27

### 🚀 Features

- Memory slot takeover with virtual rules API (#49) ([#49](https://github.com/karmaniverous/jeeves-watcher/pull/49))

### 🔨 Refactoring

- DRY fixes and comprehensive test coverage for openclaw package (#52) ([#52](https://github.com/karmaniverous/jeeves-watcher/pull/52))

### 📚 Documentation

- Fix template syntax, stale references, and add missing API/tool docs

## [0.2.0] - 2026-02-27

### 🐛 Bug Fixes

- *(openclaw)* Use error.cause for precise connection error detection
- *(openclaw)* Skill review feedback (#45) ([#45](https://github.com/karmaniverous/jeeves-watcher/pull/45))

### ⚙️ Chores

- *(openclaw)* Merge skills, simplify build, improve error messaging

## [0.1.2] - 2026-02-25

### 🚀 Features

- Add install/uninstall CLI to bypass OpenClaw spawn EINVAL bug on Windows

### 🐛 Bug Fixes

- Resolve lint errors in openclaw CLI and add rollup externals
- Remove plugins.allow management from CLI, only manage entries and tools.allow
- Conditionally manage plugins.allow only when already populated
- Apply same conditional logic to tools.allow as plugins.allow

### 📚 Documentation

- Document self-installer CLI and Windows spawn EINVAL workaround

## [0.1.1] - 2026-02-25

### 🚀 Features

- Convert to monorepo with service and openclaw plugin packages

### 📚 Documentation

- Add guides index pages for foldable typedoc sections

### ⚙️ Chores

- Fix docs, READMEs, and rollup config for monorepo
- Align release-it config for monorepo
- Fix monorepo release-it tags, plugin id, and version sync

### 💼 Other

- Added env local template
- Package version 0
