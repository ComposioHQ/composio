/** Re-export the canonical cross-SDK JSON Schema corpus loader. */
export {
  acceptedFor,
  assertCorpusInvariants,
  loadObjectCases,
  loadStrictCases,
  loadProjectionCases,
  loadRejectionCases,
  loadDefaultModeCases,
  type DefaultModeCase,
  type SemanticCase,
  type CorpusCase,
  type CorpusInstance,
  type CorpusLanguage,
  type StrictCase,
} from '../../../core/test/fixtures/json-schema-conversion/corpus';
