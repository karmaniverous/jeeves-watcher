/**
 * @module processor/buildMetadata
 * Builds merged metadata from file content, inference rules, and enrichment store. I/O: reads files, extracts text, queries SQLite enrichment. `readFileAttributes` is the one way a file's rule attributes are read (indexing and the `config/validate` preview, #330).
 */

import type { Stats } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname } from 'node:path';

import type { EnrichmentStoreInterface } from '../enrichment';
import { type ExtractedText, extractText } from '../extractors';
import type { CompiledRule, RuleApplicationError } from '../rules';
import { applyRules, buildAttributes } from '../rules';
import type { ApplyRulesOptions } from '../rules/apply';
import type { DocumentDates } from './processingPipeline';
import { withEnrichment } from './resolvers/ruleOptions';

/**
 * The result of building merged metadata for a file.
 */
interface MergedMetadata {
  /** Metadata inferred from rules. */
  inferred: Record<string, unknown>;
  /** Combined metadata (composable merge). */
  metadata: Record<string, unknown>;
  /** File attributes used for rule matching. */
  attributes: ReturnType<typeof buildAttributes>;
  /** Extracted text and structured data. */
  extracted: ExtractedText;
  /** Rendered template content, or null if no template matched. */
  renderedContent: string | null;
  /** Names of rules that matched. */
  matchedRules: string[];
  /** Fields each matched rule records in the values index. */
  ruleFields: Record<string, string[]>;
  /** The renderAs value from the highest-priority matched rule, or null. */
  renderAs: string | null;
  /** Interpolation failures of matched rules (recorded as an issue). */
  ruleErrors: RuleApplicationError[];
  /** Creation and modification times from the same `stat` (unix seconds). */
  dates: DocumentDates;
}

/**
 * Options for building merged metadata.
 */
interface BuildMergedMetadataOptions {
  /** The file to process. */
  filePath: string;
  /** The compiled inference rules. */
  compiledRules: CompiledRule[];
  /** Options passed to `applyRules` (see `applyRuleOptions`). */
  ruleOptions?: ApplyRulesOptions;
  /** Optional enrichment store for persisted metadata. */
  enrichmentStore?: EnrichmentStoreInterface;
}

/** A file's content and the attributes rules match it on. */
interface FileAttributes {
  /** Extracted text and structured data. */
  extracted: ExtractedText;
  /** File attributes used for rule matching. */
  attributes: ReturnType<typeof buildAttributes>;
}

/**
 * Read a file the way indexing does: extract its text, front matter and JSON,
 * then build the attributes rules match and template on.
 *
 * @param filePath - The file.
 * @param stats - Its `stat`.
 * @returns The extracted content and the attributes.
 * @throws When extraction fails.
 */
export async function readFileAttributes(
  filePath: string,
  stats: Stats,
): Promise<FileAttributes> {
  const extracted = await extractText(filePath, extname(filePath));
  const attributes = buildAttributes(
    filePath,
    stats,
    extracted.frontmatter,
    extracted.json,
  );
  return { extracted, attributes };
}

/**
 * Build merged metadata for a file by applying inference rules and merging with enrichment metadata.
 *
 * @param options - Build options.
 * @returns The merged metadata and intermediate data.
 */
export async function buildMergedMetadata(
  options: BuildMergedMetadataOptions,
): Promise<MergedMetadata> {
  const { filePath, compiledRules, ruleOptions, enrichmentStore } = options;
  const stats = await stat(filePath);

  // 1. Extract text and structured data; build attributes
  const { extracted, attributes } = await readFileAttributes(filePath, stats);

  // 2. Apply rules
  const {
    metadata: inferred,
    renderedContent,
    matchedRules,
    ruleFields,
    renderAs,
    errors: ruleErrors,
  } = await applyRules(compiledRules, attributes, ruleOptions);

  // 3. Merge enrichment metadata from the store (composable merge)
  const metadata = withEnrichment(enrichmentStore, filePath, inferred);

  return {
    inferred,
    metadata,
    attributes,
    extracted,
    renderedContent,
    matchedRules,
    ruleFields,
    renderAs,
    ruleErrors,
    dates: {
      createdAt: Math.floor(stats.birthtimeMs / 1000),
      modifiedAt: Math.floor(stats.mtimeMs / 1000),
    },
  };
}
