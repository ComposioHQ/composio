import {
  embeddingContentHash,
  embeddingText,
  KB_EMBEDDING_DIMENSIONS,
  KB_EMBEDDING_MODEL,
  KB_EMBEDDING_PROVIDER,
} from './embeddings';
import { createHash } from 'node:crypto';
import type { AlgoliaDocsRecord } from '@/lib/search-index';
import {
  KNOWLEDGE_SOURCE_LABELS,
  type KnowledgeSourceType,
  type ProductAreaSlug,
} from './types';

export interface KnowledgeSemanticRecord {
  objectID: string;
  sourceType: Extract<KnowledgeSourceType, 'docs' | 'kb'>;
  sourceLabel: string;
  pageID: string;
  title: string;
  section: string | null;
  description: string;
  content: string;
  canonicalUrl: string;
  breadcrumbs: string[];
  productAreas: ProductAreaSlug[];
  toolkitSlugs: string[];
  keywords: string[];
  slug: string;
  toolNames: string[];
  toolSlugs: string[];
  pageRank: number;
  sectionRank: number;
  lastVerifiedAt: string | null;
  contentHash: string;
  visibility: 'public';
}

/** @deprecated Use KnowledgeSemanticRecord. */
export type KbSemanticRecord = KnowledgeSemanticRecord;

export interface KnowledgeSemanticArtifact {
  formatVersion: 2;
  provider: typeof KB_EMBEDDING_PROVIDER;
  model: typeof KB_EMBEDDING_MODEL;
  dimensions: number;
  source: {
    docsContentHash: string;
  };
  builtAt: string;
  records: KnowledgeSemanticRecord[];
  vectorsBase64: string;
}

/** @deprecated Use KnowledgeSemanticArtifact. */
export type KbSemanticArtifact = KnowledgeSemanticArtifact;

/** The artifact rows a deployment can search, with their vectors decoded once. */
export interface SemanticIndex {
  dimensions: number;
  records: KnowledgeSemanticRecord[];
  vectors: Float32Array;
  /** Artifact rows dropped because their page changed or no longer exists. */
  staleRecordCount: number;
  /** The records this index can find. */
  coveredObjectIDs: ReadonlySet<string>;
  /** Corpus records with no current vector: changed pages and pages not embedded yet. */
  uncoveredRecordCount: number;
}

export interface RankedSemanticCandidate {
  record: KnowledgeSemanticRecord;
  rank: number;
  similarity: number;
}

export function semanticRecordFromSearchRecord(record: AlgoliaDocsRecord): KnowledgeSemanticRecord {
  if (record.source_type !== 'kb' && record.source_type !== 'docs') {
    throw new Error(`Only public docs and KB records can be embedded: ${record.objectID}`);
  }
  return {
    objectID: record.objectID,
    sourceType: record.source_type,
    sourceLabel: KNOWLEDGE_SOURCE_LABELS[record.source_type],
    pageID: record.page_id,
    title: record.title,
    section: record.section ?? null,
    description: record.description ?? '',
    content: record.content,
    canonicalUrl: record.canonical_url,
    breadcrumbs: record.breadcrumbs ?? [],
    productAreas: record.product_areas,
    toolkitSlugs: record.toolkit_slugs,
    keywords: record.keywords ?? [],
    slug: record.slug ?? '',
    toolNames: record.tool_names ?? [],
    toolSlugs: record.tool_slugs ?? [],
    pageRank: record.page_rank,
    sectionRank: record.section_rank,
    lastVerifiedAt: record.last_verified_at,
    contentHash: embeddingContentHash(record),
    visibility: 'public',
  };
}

export function docsContentHashFromRecords(records: readonly KnowledgeSemanticRecord[]): string {
  const content = records
    .filter(record => record.sourceType === 'docs')
    .sort((left, right) => left.objectID.localeCompare(right.objectID))
    .map(record => `${record.objectID}\u0000${record.contentHash}`)
    .join('\n');
  return createHash('sha256').update(content).digest('hex');
}

export function encodeVectors(vectors: number[][]): string {
  const dimensions = vectors[0]?.length ?? 0;
  if (dimensions === 0 || vectors.some(vector => vector.length !== dimensions)) {
    throw new Error('Semantic vectors must have one consistent non-zero dimension');
  }
  const values = new Float32Array(vectors.length * dimensions);
  let offset = 0;
  for (const vector of vectors) {
    for (const value of vector) {
      if (!Number.isFinite(value)) throw new Error('Semantic vector contains a non-finite value');
      values[offset++] = value;
    }
  }
  return Buffer.from(values.buffer, values.byteOffset, values.byteLength).toString('base64');
}

export function decodeVectors(
  vectorsBase64: string,
  recordCount: number,
  dimensions: number,
): Float32Array {
  const bytes = Buffer.from(vectorsBase64, 'base64');
  const expectedBytes = recordCount * dimensions * Float32Array.BYTES_PER_ELEMENT;
  if (bytes.byteLength !== expectedBytes) {
    throw new Error(`Semantic vector byte length mismatch: expected ${expectedBytes}, got ${bytes.byteLength}`);
  }
  const values = new Float32Array(recordCount * dimensions);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let index = 0; index < values.length; index += 1) {
    values[index] = view.getFloat32(index * Float32Array.BYTES_PER_ELEMENT, true);
  }
  return values;
}

/** A valid artifact that needs to be rebuilt for the current corpus. */
export class SemanticArtifactStaleError extends Error {}

export function validateSemanticArtifact(
  artifact: KnowledgeSemanticArtifact,
  expected: {
    dimensions?: number;
    docsContentHash?: string;
    contentHashes?: ReadonlyMap<string, string>;
  },
): KnowledgeSemanticArtifact {
  if (artifact.formatVersion !== 2) throw new Error('Semantic artifact format mismatch');
  if (artifact.provider !== KB_EMBEDDING_PROVIDER) throw new Error('Semantic artifact provider mismatch');
  if (artifact.model !== KB_EMBEDDING_MODEL) throw new Error('Semantic artifact model mismatch');
  if (artifact.dimensions !== (expected.dimensions ?? KB_EMBEDDING_DIMENSIONS)) {
    throw new Error('Semantic artifact dimension mismatch');
  }
  if (artifact.records.length === 0) throw new Error('Semantic artifact has no records');

  const seen = new Set<string>();
  for (const record of artifact.records) {
    if (record.sourceType !== 'docs' && record.sourceType !== 'kb') {
      throw new Error(`Semantic record ${record.objectID} has an invalid source type`);
    }
    if (record.visibility !== 'public') throw new Error(`Semantic record ${record.objectID} is not public`);
    if (!record.objectID || seen.has(record.objectID)) {
      throw new Error(`Semantic artifact has duplicate object ID: ${record.objectID}`);
    }
    seen.add(record.objectID);
  }

  const vectors = decodeVectors(artifact.vectorsBase64, artifact.records.length, artifact.dimensions);
  for (let row = 0; row < artifact.records.length; row += 1) {
    let squaredNorm = 0;
    const start = row * artifact.dimensions;
    for (let column = 0; column < artifact.dimensions; column += 1) {
      const value = vectors[start + column];
      if (!Number.isFinite(value)) throw new Error('Semantic artifact contains a non-finite vector');
      squaredNorm += value * value;
    }
    if (Math.abs(Math.sqrt(squaredNorm) - 1) > 0.002) {
      throw new Error(`Semantic vector for ${artifact.records[row]?.objectID} is not normalized`);
    }
  }
  // Check integrity first so advisory freshness checks cannot hide corrupt artifacts.
  if (expected.docsContentHash && artifact.source.docsContentHash !== expected.docsContentHash) {
    throw new SemanticArtifactStaleError('Semantic artifact docs content hash mismatch');
  }
  if (expected.contentHashes) {
    for (const record of artifact.records) {
      if (expected.contentHashes.get(record.objectID) !== record.contentHash) {
        throw new SemanticArtifactStaleError(`Semantic artifact content hash mismatch for ${record.objectID}`);
      }
    }
    if (expected.contentHashes.size !== artifact.records.length) {
      throw new SemanticArtifactStaleError('Semantic artifact content hash record count mismatch');
    }
  }
  return artifact;
}

/**
 * Keeps the artifact rows whose content hash still matches the deployed corpus. A docs or KB
 * change that lands before the artifact is rebuilt leaves only the changed pages to keyword
 * search, instead of turning semantic search off for every page. Corrupt artifacts still throw.
 */
export function semanticIndexForCorpus(
  artifact: KnowledgeSemanticArtifact,
  contentHashes: ReadonlyMap<string, string>,
  expected: { dimensions?: number } = {},
): SemanticIndex {
  validateSemanticArtifact(artifact, expected);
  const { dimensions } = artifact;
  const allVectors = decodeVectors(artifact.vectorsBase64, artifact.records.length, dimensions);
  const rows = artifact.records.flatMap((record, row) =>
    contentHashes.get(record.objectID) === record.contentHash ? [row] : []);
  if (rows.length === 0) {
    throw new SemanticArtifactStaleError('No semantic artifact record matches the current corpus');
  }
  const vectors = new Float32Array(rows.length * dimensions);
  rows.forEach((row, index) => {
    vectors.set(allVectors.subarray(row * dimensions, (row + 1) * dimensions), index * dimensions);
  });
  const records = rows.map(row => artifact.records[row]!);
  return {
    dimensions,
    records,
    vectors,
    staleRecordCount: artifact.records.length - rows.length,
    coveredObjectIDs: new Set(records.map(record => record.objectID)),
    uncoveredRecordCount: contentHashes.size - rows.length,
  };
}

function normalizeQueryVector(queryVector: number[], dimensions: number): number[] {
  if (queryVector.length !== dimensions) throw new Error('Semantic query vector dimension mismatch');
  if (queryVector.some(value => !Number.isFinite(value))) {
    throw new Error('Semantic query vector contains a non-finite value');
  }
  const norm = Math.sqrt(queryVector.reduce((total, value) => total + value * value, 0));
  if (norm === 0) throw new Error('Semantic query vector has zero norm');
  return queryVector.map(value => value / norm);
}

export function rankSemanticCandidates(
  artifact: KnowledgeSemanticArtifact,
  queryVector: number[],
  limit: number,
  options?: { minimumSimilarity?: number },
): RankedSemanticCandidate[] {
  return rankSemanticIndex({
    dimensions: artifact.dimensions,
    records: artifact.records,
    vectors: decodeVectors(artifact.vectorsBase64, artifact.records.length, artifact.dimensions),
  }, queryVector, limit, options);
}

export function rankSemanticIndex(
  index: Pick<SemanticIndex, 'dimensions' | 'records' | 'vectors'>,
  queryVector: number[],
  limit: number,
  options?: { minimumSimilarity?: number },
): RankedSemanticCandidate[] {
  const { dimensions, vectors } = index;
  const query = normalizeQueryVector(queryVector, dimensions);
  const scored = index.records.map((record, row) => {
    let similarity = 0;
    const start = row * dimensions;
    for (let column = 0; column < dimensions; column += 1) {
      similarity += query[column]! * vectors[start + column]!;
    }
    return { record, similarity };
  });
  scored.sort((left, right) =>
    right.similarity - left.similarity || left.record.objectID.localeCompare(right.record.objectID),
  );
  const minimumSimilarity = options?.minimumSimilarity ?? Number.NEGATIVE_INFINITY;
  return scored
    .filter(candidate => candidate.similarity >= minimumSimilarity)
    .slice(0, Math.max(0, limit)).map((candidate, index) => ({
    ...candidate,
    rank: index + 1,
  }));
}

export async function buildSemanticArtifact(input: {
  records: AlgoliaDocsRecord[];
  docsContentHash?: string;
  builtAt: string;
  previousArtifact?: KnowledgeSemanticArtifact;
  embed: (texts: string[]) => Promise<number[][]>;
}): Promise<KnowledgeSemanticArtifact> {
  const records = [...input.records]
    .sort((left, right) => left.objectID.localeCompare(right.objectID));
  const metadata = records.map(semanticRecordFromSearchRecord);
  const docsContentHash = input.docsContentHash ?? docsContentHashFromRecords(metadata);
  const previousVectors = input.previousArtifact &&
    input.previousArtifact.provider === KB_EMBEDDING_PROVIDER &&
    input.previousArtifact.model === KB_EMBEDDING_MODEL &&
    input.previousArtifact.dimensions === KB_EMBEDDING_DIMENSIONS
    ? decodeVectors(
        input.previousArtifact.vectorsBase64,
        input.previousArtifact.records.length,
        input.previousArtifact.dimensions,
      )
    : null;
  const previousRows = new Map(
    input.previousArtifact?.records.map((record, index) => [record.objectID, { record, index }]) ?? [],
  );

  const vectors = new Array<number[] | undefined>(records.length);
  const missingRows: number[] = [];
  for (let index = 0; index < metadata.length; index += 1) {
    const current = metadata[index]!;
    const previous = previousRows.get(current.objectID);
    if (previous && previousVectors && previous.record.contentHash === current.contentHash) {
      const start = previous.index * KB_EMBEDDING_DIMENSIONS;
      vectors[index] = Array.from(
        previousVectors.subarray(start, start + KB_EMBEDDING_DIMENSIONS),
      );
    } else {
      missingRows.push(index);
    }
  }

  if (missingRows.length > 0) {
    const embedded = await input.embed(missingRows.map(index => embeddingText(records[index]!)));
    if (embedded.length !== missingRows.length) {
      throw new Error('Embedding builder result count mismatch');
    }
    for (let index = 0; index < missingRows.length; index += 1) {
      const vector = embedded[index];
      if (!vector || vector.length !== KB_EMBEDDING_DIMENSIONS) {
        throw new Error('Embedding builder dimension mismatch');
      }
      vectors[missingRows[index]!] = vector;
    }
  }

  if (vectors.some(vector => vector === undefined)) {
    throw new Error('Embedding builder left a record without a vector');
  }
  const artifact: KnowledgeSemanticArtifact = {
    formatVersion: 2,
    provider: KB_EMBEDDING_PROVIDER,
    model: KB_EMBEDDING_MODEL,
    dimensions: KB_EMBEDDING_DIMENSIONS,
    source: { docsContentHash },
    builtAt: input.builtAt,
    records: metadata,
    vectorsBase64: encodeVectors(vectors as number[][]),
  };
  return validateSemanticArtifact(artifact, {
    docsContentHash,
    contentHashes: new Map(metadata.map(record => [record.objectID, record.contentHash])),
  });
}
