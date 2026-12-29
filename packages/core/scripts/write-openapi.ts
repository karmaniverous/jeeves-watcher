/**
 * @module scripts/write-openapi
 * Writes watcher-core's `openapi.json` from `WATCHER_CATALOG`. The build and release-it (after each version bump) run it, as does `npm run openapi`; commit the result.
 */

import { writeOpenApiDocument } from '@karmaniverous/jeeves/openapi';

import { WATCHER_CATALOG } from '../src/catalog';
import { OPENAPI_FILE, openApiInfo } from './openapiInfo';

writeOpenApiDocument(WATCHER_CATALOG, openApiInfo(), OPENAPI_FILE);
console.log(`Wrote ${OPENAPI_FILE}`);
