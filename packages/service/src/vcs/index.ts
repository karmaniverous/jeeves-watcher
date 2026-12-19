/**
 * @module vcs
 * VCS (version control system) utilities for git-backed content versioning.
 */

export { type CircuitBreakerSnapshot } from './CommitCircuitBreaker.js';
export { type CommitMessageClient } from './commitMessage/client.js';
export {
  type CommitMessageInput,
  type CommitMessageSource,
} from './commitMessage/source.js';
export {
  CommitMessageGenerator,
  type CommitMessageModel,
  type CommitMessageWriter,
} from './CommitMessageGenerator.js';
export { killsLauncher } from './gitBinary.js';
export { type ResolvedWatchRoot } from './resolveWatchRoot.js';
export { RootGitLock } from './RootGitLock.js';
export {
  type CommitInfo,
  SquashManager,
  type SquashManagerOptions,
  type SquashResult,
} from './SquashManager.js';
export { type PendingReversion, type PushError } from './types.js';
export { validateStateDirOverlap } from './validateStateDirOverlap.js';
export {
  checkGitAvailable,
  configureRepoIdentity,
  ensureGitignore,
  initRepo,
} from './vcsBootstrap.js';
export { VcsCoordinator } from './VcsCoordinator.js';
export {
  type VcsBreakerState,
  VcsManager,
  type VcsManagerOptions,
} from './VcsManager.js';
