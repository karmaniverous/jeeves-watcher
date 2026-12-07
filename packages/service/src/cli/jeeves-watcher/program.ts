/**
 * @module cli/jeeves-watcher/program
 * Builds the jeeves-watcher CLI: core's `createServiceCli` with the watcher descriptor and catalog, so core's `status`, `config` and `config apply` send the bearer key the same way as the watcher's own commands.
 *
 * @remarks
 * With `catalog`, core routes the three standard commands through the
 * catalog client: `config` and `config apply` take `--api-key`, falling back
 * to `JEEVES_WATCHER_API_KEY` (core `API_KEY_ENV_VAR`); `status` (no auth)
 * takes no key. After a 401 they print the watcher's own key hint
 * ({@link unauthorizedHint}). No I/O until the program is parsed.
 */

import type { Command } from '@commander-js/extra-typings';
import { createServiceCli } from '@karmaniverous/jeeves';
import {
  API_KEY_ENV_VAR,
  WATCHER_CATALOG,
} from '@karmaniverous/jeeves-watcher-core';

import { watcherDescriptor } from '../../descriptor';
import { unauthorizedHint } from './cliClient';

/**
 * Create the jeeves-watcher CLI program (core commands plus the watcher's
 * custom commands).
 *
 * @returns The unparsed Commander program.
 */
export function createWatcherCli(): Command {
  return createServiceCli(watcherDescriptor, {
    catalog: WATCHER_CATALOG,
    apiKey: {
      envVar: API_KEY_ENV_VAR,
      hint: (status, { keySent }) =>
        status === 401 ? unauthorizedHint(keySent) : undefined,
    },
  });
}
