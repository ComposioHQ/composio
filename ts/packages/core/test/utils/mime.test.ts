import { readFileSync } from 'node:fs';
import mime from 'mime';
import { describe, it, expect } from 'vitest';
import * as z from 'zod';
import {
  DEFAULT_MIME_TYPE,
  getExtensionFromMimeType,
  getMimeTypeFromFileName,
  MIME_TYPES_BY_EXTENSION,
} from '../../src/utils/mime';
import { EXTENSION_BY_MIME_TYPE } from '../../src/utils/mimeTables.generated';

// The Python SDK's tests/test_mimetypes.py reads the same files.
const readFixture = (name: string): unknown =>
  JSON.parse(
    readFileSync(new URL(`../../../../../test/fixtures/mime/${name}`, import.meta.url), 'utf8')
  );
const Table = z.record(z.string(), z.string());
const contract = z
  .object({ defaultMimeType: z.string(), extensionByMimeType: Table, mimeTypeByExtension: Table })
  .parse(readFixture('contract.json'));
const cases = z
  .object({
    extensionFromMimeType: z.array(z.object({ mimeType: z.string(), extension: z.string() })),
    mimeTypeFromFileName: z.array(z.object({ fileName: z.string(), mimeType: z.string() })),
  })
  .parse(readFixture('cases.json'));

it('generated MIME tables match test/fixtures/mime/contract.json (rerun generate-mime-tables.mjs)', () => {
  expect({
    defaultMimeType: DEFAULT_MIME_TYPE,
    extensionByMimeType: EXTENSION_BY_MIME_TYPE,
    mimeTypeByExtension: MIME_TYPES_BY_EXTENSION,
  }).toEqual(contract);
});

describe('getExtensionFromMimeType', () => {
  it.each(cases.extensionFromMimeType)(
    'maps $mimeType to $extension',
    ({ mimeType, extension }) => {
      expect(getExtensionFromMimeType(mimeType)).toBe(extension);
    }
  );
});

describe('getMimeTypeFromFileName', () => {
  it.each(cases.mimeTypeFromFileName)('maps $fileName to $mimeType', ({ fileName, mimeType }) => {
    expect(getMimeTypeFromFileName(fileName)).toBe(mimeType);
  });
});

// The CLI's `composio execute` labels local files with the `mime` package, so the
// SDK must send the same type for the same extension.
describe('MIME_TYPES_BY_EXTENSION', () => {
  // Extensions the mime package does not know, kept for parity with the Python SDK.
  const EXTENSIONS_UNKNOWN_TO_MIME = [
    '3gpp2',
    'ass',
    'h5',
    'ksh',
    'loas',
    'mpa',
    'nws',
    'ppa',
    'pwz',
    'py',
    'pyc',
    'tgz',
    'wiz',
    'xlb',
    'xpdl',
  ];
  const known = Object.fromEntries(
    Object.entries(MIME_TYPES_BY_EXTENSION).filter(
      ([extension]) => !EXTENSIONS_UNKNOWN_TO_MIME.includes(extension)
    )
  );

  it('matches the mime package for every extension it knows', () => {
    const fromMimePackage = Object.fromEntries(
      Object.keys(known).map(extension => [extension, mime.getType(`file.${extension}`)])
    );

    expect(fromMimePackage).toEqual(known);
  });

  it('adds only extensions the mime package does not know', () => {
    const fromMimePackage = EXTENSIONS_UNKNOWN_TO_MIME.map(extension =>
      mime.getType(`file.${extension}`)
    );

    expect(fromMimePackage).toEqual(EXTENSIONS_UNKNOWN_TO_MIME.map(() => null));
  });
});
