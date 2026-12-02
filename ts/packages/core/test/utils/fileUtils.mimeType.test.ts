import { afterEach, describe, expect, it, vi } from 'vitest';
import * as os from 'node:os';
import * as path from 'node:path';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import ComposioClient from '@composio/client';
import { DEFAULT_MIME_TYPE, getMimeTypeFromFileName } from '../../src/utils/mime';
import { downloadFileFromS3, getFileDataAfterUploadingToS3 } from '../../src/utils/fileUtils.node';

const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

describe('getMimeTypeFromFileName', () => {
  it.each([
    ['deck.pptx', PPTX],
    ['/tmp/dir/Report.PDF', 'application/pdf'],
    [
      'C:\\Users\\me\\sheet.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ],
    ['notes.md', 'text/markdown'],
    ['photo.jpeg', 'image/jpeg'],
    ['archive.tar.gz', 'application/gzip'],
  ])('maps %s to %s', (fileName, mimeType) => {
    expect(getMimeTypeFromFileName(fileName)).toBe(mimeType);
  });

  it.each([
    'README',
    '.env',
    'dir.d/file',
    'blob.unknownext',
    '',
    // Object.prototype members are not extensions.
    'report.constructor',
    'report.__proto__',
    'report.toString',
    'report.hasOwnProperty',
  ])('falls back to octet-stream for %j', fileName => {
    expect(getMimeTypeFromFileName(fileName)).toBe(DEFAULT_MIME_TYPE);
  });
});

describe('getFileDataAfterUploadingToS3 — local path MIME type (issue #4984)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('labels a local .pptx with its PPTX MIME type in the presign request, the PUT, and the result', async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'composio-mime-'));
    const file = path.join(root, 'deck.pptx');
    writeFileSync(file, 'PK fake pptx');
    const createPresignedURL = vi.fn().mockResolvedValue({
      key: 's3key-deck',
      type: 'new',
      new_presigned_url: 'https://1.1.1.1/put',
    });
    const client = { files: { createPresignedURL } } as unknown as ComposioClient;
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    try {
      const result = await getFileDataAfterUploadingToS3(file, {
        toolSlug: 'CANVA_CREATE_DESIGN_IMPORT_JOB',
        toolkitSlug: 'canva',
        client,
      });

      expect(createPresignedURL).toHaveBeenCalledWith(
        expect.objectContaining({ mimetype: PPTX }),
        expect.anything()
      );
      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(new Headers(init.headers).get('content-type')).toBe(PPTX);
      expect(result).toMatchObject({ mimetype: PPTX, s3key: 's3key-deck' });
      expect(result.name).toMatch(/\.pptx$/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('generated file names use the exported MIME-to-extension map (issue #5656)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['application/octet-stream', 'bin'],
    ['binary', 'bin'],
    ['', 'bin'],
    ['image/png', 'png'],
  ])('downloadFileFromS3 names a %j tool output with .%s', async (mimeType, extension) => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'composio-download-'));
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), { status: 200 }))
    );

    try {
      const result = await downloadFileFromS3({
        toolSlug: 'EXAMPLE_TOOL',
        s3Url: 'https://1.1.1.1/out',
        mimeType,
        fileDownloadDir: root,
      });

      expect(result.name).toMatch(new RegExp(`^EXAMPLE_TOOL_.*\\.${extension}$`));
      expect(result.filePath).toBe(path.join(root, result.name));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('names an extensionless URL upload served as application/octet-stream with .bin', async () => {
    const createPresignedURL = vi.fn().mockResolvedValue({
      key: 's3key-blob',
      type: 'new',
      new_presigned_url: 'https://1.1.1.1/put',
    });
    const client = { files: { createPresignedURL } } as unknown as ComposioClient;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (_url: string, init?: RequestInit) =>
        init?.method === 'PUT'
          ? new Response(null, { status: 200 })
          : new Response(new Uint8Array([1, 2, 3]), {
              status: 200,
              headers: { 'content-type': 'application/octet-stream' },
            })
      )
    );

    const result = await getFileDataAfterUploadingToS3('https://1.1.1.1/download', {
      toolSlug: 'EXAMPLE_TOOL',
      toolkitSlug: 'example',
      client,
    });

    expect(result.name).toMatch(/\.bin$/);
    expect(createPresignedURL).toHaveBeenCalledWith(
      expect.objectContaining({ filename: result.name }),
      expect.anything()
    );
  });
});
