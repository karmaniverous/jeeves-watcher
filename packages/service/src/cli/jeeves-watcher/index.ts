/**
 * @module cli/jeeves-watcher
 *
 * jeeves-watcher CLI entrypoint.
 * Parses the program built by `createWatcherCli` (core's createServiceCli
 * with the watcher descriptor and catalog).
 */

// First: libuv reads UV_THREADPOOL_SIZE when its threadpool starts (D170).
import './threadpool';

import { createWatcherCli } from './program';

createWatcherCli().parse();
