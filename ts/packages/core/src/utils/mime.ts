import {
  DEFAULT_MIME_TYPE,
  EXTENSION_BY_MIME_TYPE,
  MIME_TYPES_BY_EXTENSION,
} from './mimeTables.generated';

/**
 * Maps MIME types to file extensions.
 * Used when deriving filenames from content-type headers (e.g. for URLs without path segments).
 */
export function getExtensionFromMimeType(mimeType: string): string {
  const cleanMimeType = mimeType.split(';')[0].toLowerCase().trim();

  // An own property only: `constructor` or `__proto__` must not reach Object.prototype.
  if (Object.hasOwn(EXTENSION_BY_MIME_TYPE, cleanMimeType)) {
    return EXTENSION_BY_MIME_TYPE[cleanMimeType];
  }

  const parts = cleanMimeType.split('/');
  if (parts.length === 2) {
    const subtype = parts[1].toLowerCase();

    if (subtype.includes('+')) {
      const plusParts = subtype.split('+');
      const prefix = plusParts[0];
      const suffix = plusParts[plusParts.length - 1];

      const knownPrefixes = ['svg', 'atom', 'rss'];
      if (knownPrefixes.includes(prefix)) {
        return prefix;
      }

      const structuredSuffixes = ['json', 'xml', 'yaml', 'zip', 'gzip'];
      if (structuredSuffixes.includes(suffix)) {
        return suffix;
      }

      return suffix;
    }

    return subtype || 'txt';
  }

  return 'bin';
}

// A local file has no Content-Type of its own, so its MIME type is inferred from
// its name's extension, as the Python SDK does (`composio.utils.mimetypes.guess`).
// Tools validate the `mimetype` of an uploaded file (Canva's design import rejects
// `application/octet-stream`, issue #4984), so the generic type is a last resort.
// Both tables and the default live in test/fixtures/mime/contract.json, shared
// with the Python SDK; mimeTables.generated.ts is written from it.
export { DEFAULT_MIME_TYPE, MIME_TYPES_BY_EXTENSION };

/**
 * The MIME type of a file, from its name's extension; `application/octet-stream`
 * when the extension is missing or unknown. Accepts a bare name or a path.
 *
 * @example getMimeTypeFromFileName('/tmp/deck.pptx') // 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
 */
export const getMimeTypeFromFileName = (fileName: string): string => {
  const baseName = fileName.split(/[\\/]/).pop() ?? '';
  const dot = baseName.lastIndexOf('.');
  // A leading dot is a hidden file's name (`.env`), not an extension.
  if (dot <= 0) return DEFAULT_MIME_TYPE;
  const extension = baseName.slice(dot + 1).toLowerCase();
  // An own property only: `report.constructor` must not reach Object.prototype.
  return Object.hasOwn(MIME_TYPES_BY_EXTENSION, extension)
    ? MIME_TYPES_BY_EXTENSION[extension]
    : DEFAULT_MIME_TYPE;
};
