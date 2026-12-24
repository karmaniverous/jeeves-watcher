# Changelog

All notable changes to this project will be documented in this file.

## [0.7.0] - 2026-12-24

### 📚 Documentation

- Correct what the review found, here and in the guides

### 🎨 Styling

- Fix what the shared lint rules find

### 🔧 Build & CI

- Take the tooling and its configs from repo-tools
- Stop a release that doesn't list the packages it imports

### 📦 Dependencies

- *(deps)* Move every package to jeeves 0.18.0
- *(deps)* Take repo-tools 0.4.1
- *(deps)* Take repo-tools 0.4.2
- *(deps)* Take @karmaniverous/jeeves-watcher-core 0.9.0

## [0.6.0] - 2026-12-20

### 🚀 Features

- [**breaking**] A refused exclusion is a 428, with userConfirmed and dryRun (0.24.0 P3, #320)

POST /vcs/exclude over the threshold without



### 🔨 Refactoring

- Share the exclude untrack request and the departure strip; keep files under 300 lines

### 🧪 Testing

- Pin the SDK refusal's class; docs: a dry run settles an interrupted untrack first

### ⚙️ Chores

- Update dependencies to their latest minor and patch versions

### 💼 Other

- Updated core

## [0.5.0] - 2026-12-14

### 📦 Dependencies

- *(deps)* Depend on @karmaniverous/jeeves ^0.17.0

### 💼 Other

- Updated core

## [0.4.3] - 2026-12-07

### 📦 Dependencies

- *(deps)* Update dependencies; depend on @karmaniverous/jeeves ^0.13.0

### 💼 Other

- Updated core

## [0.4.2] - 2026-11-23

### 📚 Documentation

- Facets guide, links into it, skill hint table and the four tools (D206)
- Text filter without an index, pick the fields to count, when the warnings fire, watcher_render for source documents

### 💼 Other

- Updated dependencies
- Updated core
- Updated dependencies
- Updated core

## [0.4.1] - 2026-11-12

### 💼 Other

- Updated dependencies
- Updated core

## [0.4.0] - 2026-11-12

### 🚀 Features

- [**breaking**] Adopt Fastify's standard error body with WATCHER_* codes (#312)

error codes and bodies change; see guides/upgrading.md#0220.



### 💼 Other

- Updated core

## [0.3.1] - 2026-11-07

### 💼 Other

- Updated core

## [0.3.0] - 2026-11-07

### 🚀 Features

- *(core)* Catalog entries for every route (A2)
- *(sdk)* [**breaking**] SDK 0.3.0 on jeeves's catalog client (D36, D53, D60, D78)

### 🐛 Bug Fixes

- Independent review findings on the clients

### 🔨 Refactoring

- [**breaking**] Verb-first operation names (D77); retire WATCHER_ENDPOINTS (D41)
- Finishing passes on the clients

### 📚 Documentation

- VCS-only exclusion (API reference, version-control and upgrading guides, READMEs, plugin tool descriptions)
- Clients on the catalog (SDK guide, CLI reference, plugin guide, upgrading)
- Facets (countFacets, listFacets rules, chunk_index and matched_rules system indexes)

### 🔧 Build & CI

- Release guard for dependents' core range (#277)
- Patch and minor dependency updates
- Require Node >=24.22.2 (D188)
- *(sdk)* Mark @karmaniverous/jeeves external (no unresolved-dependency warning)

### ⚙️ Chores

- Update dependencies (patch and minor) (#281)
- Patch/minor deps, prettier-ignore generated baselines, squash test timeout

### 📦 Dependencies

- *(deps)* Rollup 4.67.5

### 💼 Other

- Updated core
- Updated core
- Updated core

## [0.2.0] - 2026-10-14

### 🚀 Features

- *(sdk)* @karmaniverous/jeeves-watcher-sdk 0.1.0
- Machine-readable error codes on API error responses

### 🐛 Bug Fixes

- Harden delete filters, issue records and config schemas
- *(sdk)* Reject a baseUrl carrying a query string or fragment
- *(release)* GitHub release notes and changelog use the new version tag

### 🔨 Refactoring

- One HTTP client contract in core; error status comes from the code
- Core owns defaults, limits and index-type guards; uniform route registrars

### 📚 Documentation

- Source documents, notify API, auth, payload indexes, SDK
- Typedoc covers core, sdk and service; fix docs warnings
- Document review fixes, error bodies and status shape
- Root README, CONTRIBUTING and package READMEs match the code
- Neutral example paths and names in guides, skill and tests

### 🧪 Testing

- Integration lifecycle for source documents
- Neutral example names; remove client wording from tests and docs
- Route-wide auth, shared limiter, reload and deletion proofs
- Rule handlers, plugin config tools, CLI helpers and edges

### ⚙️ Chores

- Ship LICENSE in every package; core README and license metadata

### 📦 Dependencies

- *(deps)* Update dependencies

### 💼 Other

- Updated core
