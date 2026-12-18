import { platform } from '#platform';
import { ssrfSafeFetchWhereSupported } from '#ssrf_guard';
import { COMPOSIO_DIR, TEMP_FILES_DIRECTORY_NAME } from '../utils/constants';
import { z } from 'zod';

const existingFileError = z.object({ code: z.literal('EEXIST') });

function getParentDir(filePath: string): string {
  const lastSep = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));

  if (lastSep <= 0) return '';

  return filePath.slice(0, lastSep);
}

import { RemoteFileData, RemoteFileDataSchema } from '../types/ToolRouterSessionFilesMount.types';
import {
  ComposioBlockedInternalUrlError,
  RemoteFileDownloadError,
  ValidationError,
} from '../errors';
import { readResponseBodyWithLimit } from '../utils/readResponseBody';
import { numberedBasename, safeBasename, untrustedBasename } from '../utils/safePath';

/**
 * Represents a file stored in a tool router session's file mount.
 * Provides methods to fetch, save, and work with the file content.
 *
 * @example
 * ```typescript
 * const remoteFile = await session.experimental.files.download('/output/report.pdf');
 * const buffer = await remoteFile.buffer();
 * await remoteFile.save('/tmp/report.pdf');
 * const text = await remoteFile.text();
 * ```
 *
 * @example
 * ```typescript
 * // Create from API response (snake_case)
 * const remoteFile = RemoteFile.parse(apiResponse);
 *
 * // Or create from parsed data (camelCase)
 * const remoteFile = new RemoteFile({
 *   expiresAt: '...',
 *   mountRelativePath: 'report.pdf',
 *   sandboxMountPrefix: '/mnt/files',
 *   downloadUrl: 'https://...',
 * });
 * ```
 */
export class RemoteFile {
  /** ISO 8601 timestamp when the download URL expires */
  readonly expiresAt: string;

  /** Relative path within the mount (e.g. "report.pdf") */
  readonly mountRelativePath: string;

  /** Absolute mount path inside the sandbox (e.g. /mnt/files) */
  readonly sandboxMountPrefix: string;

  /** Presigned URL for downloading the file */
  readonly downloadUrl: string;

  constructor(data: RemoteFileData) {
    this.expiresAt = data.expiresAt;
    this.mountRelativePath = data.mountRelativePath;
    this.sandboxMountPrefix = data.sandboxMountPrefix;
    this.downloadUrl = data.downloadUrl;
  }

  /**
   * Parses an API response (snake_case) and returns a RemoteFile instance.
   * @param data - Raw API response with snake_case keys
   * @returns A RemoteFile instance
   * @throws ValidationError if the response shape is invalid
   */
  static parse(data: unknown): RemoteFile {
    const parsed = RemoteFileDataSchema.safeParse(data);

    if (!parsed.success) {
      throw new ValidationError('Failed to parse remote file response', {
        cause: parsed.error,
      });
    }

    return new RemoteFile(parsed.data);
  }

  /**
   * Filename extracted from the mount path (e.g. "report.pdf" from "output/report.pdf").
   *
   * Deliberately non-throwing: this is a display value, and `downloadBytes()`
   * reads it while constructing `RemoteFileDownloadError`. A validator here
   * would replace a genuine download error with a validation error thrown from
   * inside the error constructor. {@link save} validates instead, at the point
   * the value actually becomes a path.
   *
   * Both `/` and `\` count as separators, as in the Python SDK, so a mount path
   * crafted for a Windows target is reduced the same way on every platform.
   */
  get filename(): string {
    return untrustedBasename(this.mountRelativePath);
  }

  private downloadError(message: string, cause: unknown, response?: Response) {
    return new RemoteFileDownloadError(message, {
      statusCode: response?.status,
      statusText: response?.statusText,
      downloadUrl: this.downloadUrl,
      mountRelativePath: this.mountRelativePath,
      filename: this.filename,
      cause,
    });
  }

  private async downloadBytes(): Promise<{ content: Uint8Array; contentType: string }> {
    let response: Response;

    try {
      response = await ssrfSafeFetchWhereSupported(this.downloadUrl);
    } catch (error) {
      if (error instanceof ComposioBlockedInternalUrlError) {
        throw error;
      }

      throw this.downloadError('Failed to download file', error);
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw this.downloadError(
        `Failed to download file: ${response.status} ${response.statusText}`,
        new Error(`HTTP ${response.status}: ${response.statusText}`),
        response
      );
    }

    try {
      const content = response.body
        ? await readResponseBodyWithLimit(response)
        : new Uint8Array(await response.arrayBuffer());

      return {
        content,
        contentType: response.headers?.get?.('content-type') ?? '',
      };
    } catch (error) {
      await response.body?.cancel().catch(() => undefined);
      throw this.downloadError('Failed to read downloaded file', error, response);
    }
  }

  /**
   * Fetches the file content as a buffer.
   * @returns The file content as a Uint8Array
   * @throws RemoteFileDownloadError if the fetch fails
   */
  async buffer(): Promise<Uint8Array> {
    return (await this.downloadBytes()).content;
  }

  /**
   * Fetches the file content as UTF-8 text.
   * @returns The file content as a string
   * @throws Error if the fetch fails
   */
  async text(): Promise<string> {
    const buf = await this.buffer();

    return new TextDecoder().decode(buf);
  }

  /**
   * Fetches the file content as a Blob.
   * @returns The file content as a Blob
   * @throws RemoteFileDownloadError if the fetch fails
   */
  async blob(): Promise<Blob> {
    const { content, contentType } = await this.downloadBytes();

    return new Blob([content as BlobPart], { type: contentType });
  }

  /**
   * Downloads and saves the file to the local filesystem.
   * Requires a Node.js runtime with file system support (not available in Cloudflare Workers/Edge).
   *
   * @param path - Local path to save the file. An explicit path does not require a home directory.
   * If omitted, saves to the Composio temp directory using the filename from the mount path.
   * An existing default destination gets a copy number before its extension.
   * @returns The absolute path where the file was saved
   * @throws Error if file system is not supported or the save fails
   * @throws ValidationError if `path` is omitted and the mount path yields no usable filename
   */
  async save(path?: string): Promise<string> {
    if (!platform.supportsFileSystem) {
      throw new Error(
        'File system operations are not supported in this runtime (e.g. Cloudflare Workers). ' +
          'Use buffer(), text(), or blob() to work with the file content in memory, or run in Node.js.'
      );
    }

    // An explicit `path` is the caller's own, so it needs no home directory.
    if (path != null) {
      const content = await this.buffer();
      const dir = getParentDir(path);

      if (dir && !platform.existsSync(dir)) {
        platform.mkdirSync(dir);
      }

      platform.writeFileSync(path, content);
      return path;
    }

    const homeDir = platform.homedir();

    if (!homeDir) {
      throw new Error('Cannot determine save location: home directory is not available');
    }

    // The default path is built from `mountRelativePath`, a server-controlled
    // response field, so it is validated first (SEC-316, mirroring the Python
    // SDK): a value such as `""`, `"."` or `"foo/.."` would otherwise make
    // `savePath` its own directory or the parent, and fail with a raw `EISDIR`
    // only after `mkdirSync` had run.
    const defaultDir = platform.joinPath(homeDir, COMPOSIO_DIR, TEMP_FILES_DIRECTORY_NAME);
    const defaultName = safeBasename(this.mountRelativePath, 'mount path');
    const savePath = platform.joinPath(defaultDir, defaultName);
    const content = await this.buffer();

    if (!platform.existsSync(defaultDir)) {
      platform.mkdirSync(defaultDir);
    }

    // Server names can equal a digest-tagged name literally. Reserve a new
    // destination atomically so either save order keeps both downloads.
    for (let copy = 0; ; copy++) {
      const destination =
        copy === 0 ? savePath : platform.joinPath(defaultDir, numberedBasename(defaultName, copy));

      try {
        platform.writeFileExclusiveSync(destination, content);
        return destination;
      } catch (error) {
        if (!existingFileError.safeParse(error).success) throw error;
      }
    }
  }
}
