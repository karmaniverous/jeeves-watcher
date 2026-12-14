import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mock dependencies
vi.mock('../extractors', () => ({
  extractText: vi.fn().mockResolvedValue({
    text: 'hello world',
    frontmatter: {},
    json: null,
  }),
}));

vi.mock('../rules', () => ({
  buildAttributes: vi.fn().mockReturnValue({
    filePath: '/test/file.md',
    ext: '.md',
    basename: 'file.md',
    dirname: '/test',
  }),
  applyRules: vi.fn().mockResolvedValue({
    metadata: { category: 'doc' },
    renderedContent: null,
    matchedRules: ['rule-1'],
    renderAs: null,
    errors: [],
  }),
}));

import type { EnrichmentStoreInterface } from '../enrichment';
import { extractText } from '../extractors';
import { applyRules } from '../rules';
import { buildMergedMetadata } from './buildMetadata';

function createMockEnrichmentStore(
  data: Record<string, unknown> | null = null,
): EnrichmentStoreInterface {
  return {
    get: vi.fn().mockReturnValue(data),
    set: vi.fn(),
    delete: vi.fn(),
    move: vi.fn(),
    list: vi.fn().mockReturnValue([]),
    close: vi.fn(),
  };
}

describe('buildMergedMetadata', () => {
  let tmpDir: string;
  let testFile: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    tmpDir = await mkdtemp(join(tmpdir(), 'jw-bm-'));
    testFile = join(tmpDir, 'file.md');
    await writeFile(testFile, '# Hello\nworld');
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('returns inferred metadata from rules', async () => {
    const result = await buildMergedMetadata({
      filePath: testFile,
      compiledRules: [],
    });

    expect(result.inferred).toEqual({ category: 'doc' });
    expect(result.matchedRules).toEqual(['rule-1']);
  });

  it('merges enrichment over inferred metadata', async () => {
    const enrichmentStore = createMockEnrichmentStore({
      category: 'override',
      extra: 'yes',
    });

    const result = await buildMergedMetadata({
      filePath: testFile,
      compiledRules: [],
      enrichmentStore,
    });

    expect(result.metadata).toEqual({
      category: 'override',
      extra: 'yes',
    });
    expect(result.inferred).toEqual({ category: 'doc' });
  });

  it('handles null enrichment gracefully', async () => {
    const enrichmentStore = createMockEnrichmentStore(null);

    const result = await buildMergedMetadata({
      filePath: testFile,
      compiledRules: [],
      enrichmentStore,
    });

    expect(result.metadata).toEqual({ category: 'doc' });
    expect(result.metadata).not.toBe(result.inferred);
  });

  it('passes options through to applyRules', async () => {
    const ruleOptions = { configDir: '/cfg' };

    await buildMergedMetadata({
      filePath: testFile,
      compiledRules: [],
      ruleOptions,
    });

    expect(applyRules).toHaveBeenCalledWith([], expect.anything(), ruleOptions);
  });

  it('returns renderAs: null when no rule declares renderAs', async () => {
    const result = await buildMergedMetadata({
      filePath: testFile,
      compiledRules: [],
    });

    expect(result.renderAs).toBeNull();
  });

  it('returns renderAs from applyRules when set', async () => {
    vi.mocked(applyRules).mockResolvedValueOnce({
      metadata: { category: 'doc' },
      renderedContent: null,
      matchedRules: ['rule-md'],
      ruleFields: { 'rule-md': ['category'] },
      renderAs: 'md',
      errors: [],
    });

    const result = await buildMergedMetadata({
      filePath: testFile,
      compiledRules: [],
    });

    expect(result.renderAs).toBe('md');
  });

  it('propagates last-match-wins renderAs from applyRules', async () => {
    vi.mocked(applyRules).mockResolvedValueOnce({
      metadata: { category: 'doc' },
      renderedContent: null,
      matchedRules: ['rule-md', 'rule-html'],
      ruleFields: { 'rule-md': ['category'], 'rule-html': [] },
      renderAs: 'html',
      errors: [],
    });

    const result = await buildMergedMetadata({
      filePath: testFile,
      compiledRules: [],
    });

    expect(result.renderAs).toBe('html');
  });

  it('returns applyRules errors as ruleErrors', async () => {
    const errors = [
      { rule: 'rule-1', stage: 'template' as const, message: 'boom' },
    ];
    vi.mocked(applyRules).mockResolvedValueOnce({
      metadata: { category: 'doc' },
      renderedContent: null,
      matchedRules: ['rule-1'],
      ruleFields: { 'rule-1': ['category'] },
      renderAs: null,
      errors,
    });

    const result = await buildMergedMetadata({
      filePath: testFile,
      compiledRules: [],
    });

    expect(result.ruleErrors).toEqual(errors);
  });

  it('includes extracted text in result', async () => {
    const result = await buildMergedMetadata({
      filePath: testFile,
      compiledRules: [],
    });

    expect(result.extracted).toEqual({
      text: 'hello world',
      frontmatter: {},
      json: null,
    });
    expect(extractText).toHaveBeenCalled();
  });
});
