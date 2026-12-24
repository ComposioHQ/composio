import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RemoteFile } from '../../src/models/RemoteFile';
import {
  ComposioBlockedInternalUrlError,
  RemoteFileDownloadError,
  ValidationError,
} from '../../src/errors';

// `downloadUrl` comes from an API response, so downloads run through the SSRF
// guard, which resolves the host before connecting. Resolve as public by
// default; the guard's own tests cover the blocking behavior.
vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(),
}));

// eslint-disable-next-line no-restricted-imports
import { lookup } from 'node:dns/promises';

const mockLookup = vi.mocked(lookup);

describe('RemoteFile', () => {
  const validCamelCaseData = {
    expiresAt: '2025-12-31T23:59:59.000Z',
    mountRelativePath: 'output/report.pdf',
    sandboxMountPrefix: '/mnt/files',
    downloadUrl: 'https://s3.example.com/presigned-url',
  };
  const validSnakeCaseData = {
    expires_at: '2025-12-31T23:59:59.000Z',
    mount_relative_path: 'output/report.pdf',
    sandbox_mount_prefix: '/mnt/files',
    download_url: 'https://s3.example.com/presigned-url',
  };

  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    mockLookup.mockReset();
    mockLookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as never);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe('constructor', () => {
    it('should create instance with valid camelCase data', () => {
      const file = new RemoteFile(validCamelCaseData);

      expect(file.expiresAt).toBe(validCamelCaseData.expiresAt);
      expect(file.mountRelativePath).toBe(validCamelCaseData.mountRelativePath);
      expect(file.sandboxMountPrefix).toBe(validCamelCaseData.sandboxMountPrefix);
      expect(file.downloadUrl).toBe(validCamelCaseData.downloadUrl);
    });
  });

  describe('parse', () => {
    it('should parse snake_case API response and return RemoteFile', () => {
      const file = RemoteFile.parse(validSnakeCaseData);

      expect(file).toBeInstanceOf(RemoteFile);
      expect(file.expiresAt).toBe(validSnakeCaseData.expires_at);
      expect(file.mountRelativePath).toBe(validSnakeCaseData.mount_relative_path);
      expect(file.downloadUrl).toBe(validSnakeCaseData.download_url);
    });

    it('should throw ValidationError for invalid data', () => {
      expect(() => RemoteFile.parse({})).toThrow(ValidationError);
      expect(() => RemoteFile.parse({ expires_at: 'x' })).toThrow(ValidationError);
      expect(() => RemoteFile.parse(null)).toThrow(ValidationError);
    });
  });

  describe('filename', () => {
    it('should return basename of mount path', () => {
      const file = new RemoteFile(validCamelCaseData);

      expect(file.filename).toBe('report.pdf');
    });

    it('should handle nested path', () => {
      const file = new RemoteFile({
        ...validCamelCaseData,
        mountRelativePath: 'output/subdir/data.json',
      });

      expect(file.filename).toBe('data.json');
    });
  });

  describe('buffer', () => {
    it('should fetch and return file content as Uint8Array', async () => {
      const content = new Uint8Array([1, 2, 3]);

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(content.buffer),
      });

      const file = new RemoteFile(validCamelCaseData);
      const result = await file.buffer();

      // `redirect: 'manual'` is the guard following redirects itself so it can
      // re-validate each hop, rather than letting fetch follow them unchecked;
      // the `dispatcher` alongside it pins the connection to the address the
      // guard validated.
      expect(globalThis.fetch).toHaveBeenCalledWith(
        validCamelCaseData.downloadUrl,
        expect.objectContaining({ redirect: 'manual' })
      );
      expect(result).toBeInstanceOf(Uint8Array);
      expect(result).toEqual(content);
    });

    it('should throw RemoteFileDownloadError when fetch fails', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        statusText: 'Not Found',
      });

      const file = new RemoteFile(validCamelCaseData);

      await expect(file.buffer()).rejects.toThrow(RemoteFileDownloadError);
      await expect(file.buffer()).rejects.toMatchObject({
        name: 'RemoteFileDownloadError',
        message: expect.stringContaining('404'),
      });
    });

    it('should map a mid-stream transport failure and retain its cause', async () => {
      const cause = new TypeError('peer reset mid-stream');

      let pulls = 0;
      globalThis.fetch = vi.fn().mockResolvedValue(
        new Response(
          new ReadableStream({
            pull(controller) {
              if (pulls++ === 0) {
                controller.enqueue(new Uint8Array([1, 2, 3]));
              } else {
                controller.error(cause);
              }
            },
          })
        )
      );

      const file = new RemoteFile(validCamelCaseData);

      await expect(file.buffer()).rejects.toMatchObject({
        name: 'RemoteFileDownloadError',
        cause,
      });
    });

    it('should map a transport failure before response headers arrive', async () => {
      const cause = new TypeError('connection refused');

      globalThis.fetch = vi.fn().mockRejectedValue(cause);

      const file = new RemoteFile(validCamelCaseData);

      await expect(file.buffer()).rejects.toMatchObject({
        name: 'RemoteFileDownloadError',
        cause,
      });
    });

    it('should reject a declared body larger than the shared download limit', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(
        new Response('ignored', {
          headers: { 'content-length': String(101 * 1024 * 1024) },
        })
      );

      const file = new RemoteFile(validCamelCaseData);

      await expect(file.buffer()).rejects.toMatchObject({
        name: 'RemoteFileDownloadError',
        cause: expect.objectContaining({
          message: expect.stringContaining('exceeds maximum allowed size'),
        }),
      });
    });
  });

  describe('text', () => {
    it('should fetch and return file content as UTF-8 string', async () => {
      const content = 'Hello, World!';

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(new TextEncoder().encode(content).buffer),
      });

      const file = new RemoteFile(validCamelCaseData);
      const result = await file.text();

      expect(result).toBe(content);
    });
  });

  describe('blob', () => {
    it('should fetch and return file content as Blob', async () => {
      const blob = new Blob(['data'], { type: 'text/plain' });

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers({ 'content-type': blob.type }),
        body: blob.stream(),
      });

      const file = new RemoteFile(validCamelCaseData);
      const result = await file.blob();

      expect(result.type).toBe(blob.type);
      expect(await result.text()).toBe(await blob.text());
    });

    it('should throw RemoteFileDownloadError when fetch fails', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        statusText: 'Forbidden',
      });

      const file = new RemoteFile(validCamelCaseData);

      await expect(file.blob()).rejects.toThrow(RemoteFileDownloadError);
    });
  });

  describe('SSRF guard', () => {
    // `downloadUrl` is set from an API response. Under the SDK's trust boundary
    // that is untrusted input, so a response naming an internal address must
    // not be fetched — the bytes go straight back to the caller, typically into
    // an LLM context.
    it.each([
      ['loopback', 'http://127.0.0.1/secret', '127.0.0.1'],
      ['cloud metadata', 'http://169.254.169.254/latest/meta-data/', '169.254.169.254'],
    ])('should block a %s downloadUrl before fetching', async (_label, downloadUrl, address) => {
      mockLookup.mockResolvedValue([{ address, family: 4 }] as never);
      globalThis.fetch = vi.fn();

      const file = new RemoteFile({ ...validCamelCaseData, downloadUrl });

      await expect(file.buffer()).rejects.toBeInstanceOf(ComposioBlockedInternalUrlError);
      await expect(file.blob()).rejects.toBeInstanceOf(ComposioBlockedInternalUrlError);
      await expect(file.text()).rejects.toBeInstanceOf(ComposioBlockedInternalUrlError);
      expect(globalThis.fetch).not.toHaveBeenCalled();
    });

    it('should block a downloadUrl that redirects into private space', async () => {
      mockLookup
        .mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }] as never)
        .mockResolvedValueOnce([{ address: '169.254.169.254', family: 4 }] as never);
      globalThis.fetch = vi.fn().mockResolvedValue(
        new Response(null, {
          status: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
        })
      );

      const file = new RemoteFile(validCamelCaseData);

      await expect(file.buffer()).rejects.toBeInstanceOf(ComposioBlockedInternalUrlError);
      // The first hop was fetched; the redirect target never was.
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('save', () => {
    it('should save file to specified path when platform supports file system', async () => {
      const content = new Uint8Array([1, 2, 3]);

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(content.buffer),
      });

      const file = new RemoteFile(validCamelCaseData);
      const { platform } = await import('../../src/platform/node');
      const { join } = await import('node:path');
      const { tmpdir } = await import('node:os');
      const savePath = join(tmpdir(), `composio-remote-file-test-${Date.now()}.pdf`);
      const result = await file.save(savePath);

      expect(result).toBe(savePath);
      expect(platform.existsSync(savePath)).toBe(true);
      const written = platform.readFileSync(savePath) as Uint8Array;

      expect(new Uint8Array(written)).toEqual(content);
    });

    it('should save to an explicit path without resolving a home directory', async () => {
      const { platform } = await import('../../src/platform/node');
      const { mkdtempSync, readFileSync, rmSync, rmdirSync } = await import('node:fs');
      const { join } = await import('node:path');
      const { tmpdir } = await import('node:os');
      const directory = mkdtempSync(join(tmpdir(), 'composio-remote-file-explicit-'));
      const savePath = join(directory, 'report.pdf');
      const content = new Uint8Array([1, 2, 3]);
      const homedir = vi.spyOn(platform, 'homedir').mockReturnValue(null);

      globalThis.fetch = vi.fn().mockResolvedValue(new Response(content));

      try {
        await expect(new RemoteFile(validCamelCaseData).save(savePath)).resolves.toBe(savePath);
        expect(new Uint8Array(readFileSync(savePath))).toEqual(content);
        expect(homedir).not.toHaveBeenCalled();
      } finally {
        vi.restoreAllMocks();
        rmSync(savePath, { force: true });
        rmdirSync(directory);
      }
    });

    it('should reject a default save without a home directory before downloading or writing', async () => {
      const { platform } = await import('../../src/platform/node');

      vi.spyOn(platform, 'homedir').mockReturnValue(null);
      const mkdir = vi.spyOn(platform, 'mkdirSync');
      const write = vi.spyOn(platform, 'writeFileSync');
      const writeExclusive = vi.spyOn(platform, 'writeFileExclusiveSync');
      const fetch = vi.fn();

      globalThis.fetch = fetch;

      try {
        await expect(new RemoteFile(validCamelCaseData).save()).rejects.toThrow(
          'Cannot determine save location: home directory is not available'
        );
        expect(fetch).not.toHaveBeenCalled();
        expect(mkdir).not.toHaveBeenCalled();
        expect(write).not.toHaveBeenCalled();
        expect(writeExclusive).not.toHaveBeenCalled();
      } finally {
        vi.restoreAllMocks();
      }
    });

    describe('default location', () => {
      // `save()` without a path derives the filename from `mountRelativePath`,
      // a server-controlled response field. These cover the SEC-316 guard the
      // Python SDK already applies; see `src/utils/safePath.ts`.
      const content = new Uint8Array([1, 2, 3]);

      let homeDir: string;
      let composioDir: string;

      beforeEach(async () => {
        const { mkdtempSync } = await import('node:fs');
        const { join } = await import('node:path');
        const { tmpdir } = await import('node:os');
        const { platform } = await import('../../src/platform/node');

        homeDir = mkdtempSync(join(tmpdir(), 'composio-remote-file-home-'));
        composioDir = join(homeDir, '.composio');
        vi.spyOn(platform, 'homedir').mockReturnValue(homeDir);

        globalThis.fetch = vi.fn().mockResolvedValue({
          ok: true,
          arrayBuffer: () => Promise.resolve(content.buffer),
        });
      });

      afterEach(async () => {
        vi.restoreAllMocks();
        const { rmSync } = await import('node:fs');

        rmSync(homeDir, { recursive: true, force: true });
      });

      it.each([
        ['out/report.pdf', 'report.pdf'],
        ['C:report.txt', 'report.txt'],
        ['\ufeffreport.txt', '\ufeffreport.txt'],
        ['\u0085report.txt\u0085', 'report.txt'],
        ['out/report_2026-09-29T10:30:00.csv', 'report_2026-09-29T10_30_00-d7211bb25cb815fe.csv'],
        ['What is this?.png', 'What is this_-9c68adf2da8b6e8d.png'],
        ['report.\u00a0', 'report-11aada8ba3168adf'],
        ['NUL.txt', '_NUL-d0848f78ce05ded6.txt'],
        [`${'請'.repeat(70)}.pdf`, `${'請'.repeat(35)}-a7cbc40614b84819.pdf`],
      ])(
        'should save %j under the default directory as %j',
        async (mountRelativePath, expectedName) => {
          const { platform } = await import('../../src/platform/node');
          const { join } = await import('node:path');
          const file = new RemoteFile({ ...validCamelCaseData, mountRelativePath });
          const result = await file.save();

          expect(result).toBe(join(composioDir, 'files', expectedName));
          expect(new Uint8Array(platform.readFileSync(result) as Uint8Array)).toEqual(content);
        }
      );

      it('should not let files whose names normalize alike overwrite each other', async () => {
        const { platform } = await import('../../src/platform/node');
        const bodies = [new Uint8Array([1]), new Uint8Array([2]), new Uint8Array([3])];

        globalThis.fetch = vi
          .fn()
          .mockResolvedValueOnce({ ok: true, arrayBuffer: () => Promise.resolve(bodies[0].buffer) })
          .mockResolvedValueOnce({ ok: true, arrayBuffer: () => Promise.resolve(bodies[1].buffer) })
          .mockResolvedValueOnce({
            ok: true,
            arrayBuffer: () => Promise.resolve(bodies[2].buffer),
          });

        const paths = [];

        for (const mountRelativePath of ['report?.png', 'report*.png', 'report_.png']) {
          paths.push(await new RemoteFile({ ...validCamelCaseData, mountRelativePath }).save());
        }

        expect(new Set(paths).size).toBe(3);
        expect(
          paths.map(path => new Uint8Array(platform.readFileSync(path) as Uint8Array))
        ).toEqual(bodies);
      });

      it.each([
        ['report?.png', 'report_-05fcb95aa5b918e9.png'],
        ['report_-05fcb95aa5b918e9.png', 'report?.png'],
      ])('should keep both downloads when %j and %j map to one name', async (first, second) => {
        const { platform } = await import('../../src/platform/node');
        const bodies = [new Uint8Array([1]), new Uint8Array([2])];

        globalThis.fetch = vi
          .fn()
          .mockResolvedValueOnce({ ok: true, arrayBuffer: () => Promise.resolve(bodies[0].buffer) })
          .mockResolvedValueOnce({
            ok: true,
            arrayBuffer: () => Promise.resolve(bodies[1].buffer),
          });

        const paths = [];

        for (const mountRelativePath of [first, second]) {
          paths.push(await new RemoteFile({ ...validCamelCaseData, mountRelativePath }).save());
        }

        expect(new Set(paths).size).toBe(2);
        expect(paths.map(path => new Uint8Array(platform.readFileSync(path)))).toEqual(bodies);
      });

      it('should preserve concurrent default saves within the filename byte limit', async () => {
        const { platform } = await import('../../src/platform/node');
        const bodies = [new Uint8Array([1]), new Uint8Array([2]), new Uint8Array([3])];

        let nextBody = 0;
        globalThis.fetch = vi.fn().mockImplementation(() => {
          const body = bodies[nextBody++];

          return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(body.buffer) });
        });
        const files = bodies.map(
          () =>
            new RemoteFile({
              ...validCamelCaseData,
              mountRelativePath: `${'請'.repeat(41)}.pdf`,
            })
        );
        const paths = await Promise.all(files.map(file => file.save()));

        expect(new Set(paths).size).toBe(3);
        expect(paths.map(path => new Uint8Array(platform.readFileSync(path)))).toEqual(bodies);

        for (const path of paths) {
          const name = path.slice(path.lastIndexOf('/') + 1);

          expect(new TextEncoder().encode(name).length).toBeLessThanOrEqual(128);
          expect(name.endsWith('.pdf')).toBe(true);
        }
      });

      // Each of these would make the save path equal its own directory (or the
      // parent), which previously surfaced as an unhandled `EISDIR` from
      // `writeFileSync` after the directory had already been created.
      it.each(['', '.', 'sub/.', 'foo/..', '..', '\u00a0.\u00a0', '\u2007..\u2007'])(
        'should reject mountRelativePath %j before downloading',
        async mountRelativePath => {
          const { platform } = await import('../../src/platform/node');
          const file = new RemoteFile({ ...validCamelCaseData, mountRelativePath });
          const fetchMock = vi.fn().mockRejectedValue(new Error('Download unavailable'));

          globalThis.fetch = fetchMock;

          await expect(file.save()).rejects.toThrow(ValidationError);
          await expect(file.save()).rejects.toThrow(/leaves no usable basename/);
          expect(fetchMock).not.toHaveBeenCalled();
          expect(platform.existsSync(composioDir)).toBe(false);
        }
      );

      it('should still honor an explicit path when the mount path is unusable', async () => {
        const { platform } = await import('../../src/platform/node');
        const { join } = await import('node:path');
        const file = new RemoteFile({ ...validCamelCaseData, mountRelativePath: '..' });
        const savePath = join(homeDir, 'explicit.pdf');

        await expect(file.save(savePath)).resolves.toBe(savePath);
        expect(platform.existsSync(savePath)).toBe(true);
      });
    });
  });
});
