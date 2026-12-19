/**
 * @module vectorStore/collectionScroller.test
 * Scrolling another collection: its own Qdrant client (URL, key, no compatibility check), scrolls the named collection with the filter, page size, cursor and projection. Mocks the Qdrant client.
 */

import { QdrantClient } from '@qdrant/js-client-rest';
import { describe, expect, it, vi } from 'vitest';

import { collectionScroller } from './collectionScroller';

const { scroll } = vi.hoisted(() => ({ scroll: vi.fn() }));

vi.mock('@qdrant/js-client-rest', () => ({
  QdrantClient: vi.fn(function () {
    return { scroll };
  }),
}));

describe('collectionScroller', () => {
  it('scrolls the named collection on a client of its own', async () => {
    scroll.mockResolvedValue({
      points: [{ id: 7, payload: { source: 'crm://1' } }],
      next_page_offset: 'n',
    });
    const scroller = collectionScroller(
      { url: 'http://q:6333', apiKey: 'k' },
      'old',
    );
    expect(QdrantClient).toHaveBeenCalledWith({
      url: 'http://q:6333',
      apiKey: 'k',
      checkCompatibility: false,
    });
    const filter = { must: [] };
    const page = await scroller.scrollPage(filter, 5, 'c', ['source']);
    expect(scroll).toHaveBeenCalledExactlyOnceWith('old', {
      limit: 5,
      with_payload: ['source'],
      with_vector: false,
      filter,
      offset: 'c',
    });
    expect(page.points).toEqual([{ id: '7', payload: { source: 'crm://1' } }]);
  });

  it('sends no key when none is configured', () => {
    collectionScroller({ url: 'http://q:6333' }, 'old');
    expect(QdrantClient).toHaveBeenLastCalledWith({
      url: 'http://q:6333',
      checkCompatibility: false,
    });
  });
});
