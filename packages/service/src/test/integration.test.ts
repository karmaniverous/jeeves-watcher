import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';

import { pointId } from '../pointId';
import type { DocumentProcessor } from '../processor';
import type { VectorStoreClient } from '../vectorStore';
import { qdrantAvailable } from './harness/qdrant';
import { getWatchDir } from './helpers';
import { useLegacyIntegration } from './legacyIntegration';

describe.skipIf(!qdrantAvailable())(
  'Integration tests (requires Qdrant)',
  () => {
    const fixture = useLegacyIntegration();
    const { embeddingProvider } = fixture;
    let vectorStore: VectorStoreClient;
    let processor: DocumentProcessor;

    beforeAll(() => {
      ({ vectorStore, processor } = fixture);
    });

    describe('File update', () => {
      it(
        'should skip re-embedding when content is unchanged',
        {
          meta: {
            harm: 'money',
            catches: 'Every restart embeds all files again.',
          },
        },
        async () => {
          const filePath = join(getWatchDir(), 'same.txt');
          await writeFile(filePath, 'Same content.', 'utf8');
          await processor.processFile(filePath);

          const id = pointId(filePath, 0);
          const payload1 = await vectorStore.getPayload(id);
          const embed = vi.spyOn(embeddingProvider, 'embed');
          onTestFinished(() => {
            embed.mockRestore();
          });

          // Process again — should skip (content hash matches)
          await processor.processFile(filePath);

          expect(embed).not.toHaveBeenCalled();
          const payload2 = await vectorStore.getPayload(id);
          expect(payload2).toEqual(payload1);
        },
      );
    });
  },
);
