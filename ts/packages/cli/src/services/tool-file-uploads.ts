// The upload pipeline runs in the caller's fiber: the FileSystem read and the
// presigned-URL request are effects of their own, and the core SDK's
// promise-based helpers (the path and URL guards, the body reader, the upload
// transport) are wrapped at each call. The caller resolves the platform
// services and the Composio client and passes the instances in as parameters.
import type * as FileSystem from 'effect/FileSystem';
import type * as Path from 'effect/Path';
import type { ComposioClientShape, ComposioError } from '@composio/client/effect';
import { Data, Effect, Option, Predicate, Schema } from 'effect';
import mime from 'mime';
import { guessToolkitFromToolSlug } from 'src/utils/toolkit-from-tool-slug';
import { isPlainRecord } from 'src/utils/parse-json';
import { idempotent } from 'src/services/composio-request';
import { RUN_STAGED_ARGUMENTS_FILE, RUN_STAGED_FILES_PREFIX } from 'src/constants';
import { NodeOs } from 'src/services/node-os';
import { NodeProcess } from 'src/services/node-process';

type JsonSchema = Record<string, unknown>;
/**
 * Local path -> the name and MIME type to upload it under, for files their caller
 * staged (`composio run` writes each script File to a generated path). Labels
 * only: the path is still read, and checked against the denylist and the
 * {@link LocalFileScope}, as given. A label never makes a path readable.
 */
type StagedFiles = ReadonlyMap<string, { readonly name: string; readonly mimetype?: string }>;

/**
 * Local tool file reads are confined to the working directory and the staging directory
 * created for this execute call by `composio run`.
 */
type LocalFileScope = {
  readonly cwd: string;
  readonly tmpdir: string;
  readonly stagingDirectory?: string;
};

export const localFileScope = (path: Path.Path, manifestPath: string | undefined) =>
  Effect.gen(function* () {
    return {
      cwd: (yield* NodeProcess).cwd,
      tmpdir: (yield* NodeOs).tmpdir,
      stagingDirectory: manifestPath ? path.dirname(manifestPath) : undefined,
    } satisfies LocalFileScope;
  });

// The core helpers below are only reached once an execute actually carries
// a file input, so they are imported on that path rather than at module scope:
// `@composio/core`'s root entry evaluates the whole SDK, which every command
// would otherwise pay for at startup. The module registry memoizes the import.
const loadCoreFileUploadHelpers = Effect.promise(() => import('@composio/core'));
const loadSsrfSafeFetch = Effect.promise(() => import('@composio/core/utils/ssrf-guard'));

export class ToolFileUploadError extends Data.TaggedError('services/ToolFileUploadError')<{
  readonly cause?: unknown;
  readonly message: string;
  readonly reason:
    | 'not-uploadable'
    | 'outside-upload-scope'
    | 'source-fetch'
    | 'source-read'
    | 'unsupported-source'
    | 'upload';
  readonly status?: number;
}> {}

/**
 * Every failure of {@link uploadToolInputFiles}: reading or uploading a file,
 * or the presigned-URL request, as the client's own error.
 */
export type ToolInputUploadError = ToolFileUploadError | ComposioError;

// What a thrown value from the core SDK's helpers, or a platform error of the
// local read, becomes: the file could not be read as a source. An error this
// module raised itself passes through.
const asSourceReadError = (cause: unknown): ToolFileUploadError =>
  cause instanceof ToolFileUploadError
    ? cause
    : new ToolFileUploadError({
        cause,
        message: cause instanceof Error ? cause.message : String(cause),
        reason: 'source-read',
      });

const decodeRunStagedFiles = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Record(
      Schema.String,
      Schema.Struct({ name: Schema.String, mimetype: Schema.optional(Schema.String) })
    )
  )
);

/** Read the per-execute labels without putting the file batch in the environment. */
export const readRunStagedFiles = (
  fs: FileSystem.FileSystem,
  manifestPath: string | undefined
): Effect.Effect<StagedFiles, ToolFileUploadError> =>
  Effect.gen(function* () {
    if (!manifestPath) return new Map();

    const content = yield* fs.readFileString(manifestPath).pipe(Effect.mapError(asSourceReadError));
    const labels = yield* decodeRunStagedFiles(content).pipe(Effect.mapError(asSourceReadError));

    return new Map(Object.entries(labels));
  });

// Releases a body this module does not read, ignoring a cancellation failure.
const discardBody = (response: Response) =>
  Effect.ignore(Effect.tryPromise(() => response.body?.cancel() ?? Promise.resolve()));

const isFileLike = (value: unknown): value is File =>
  typeof File !== 'undefined' && value instanceof File;

const isSchemaRecord = (value: unknown): value is JsonSchema => Predicate.isObject(value);

const getSchemaVariant = (value: unknown): ReadonlyArray<JsonSchema> =>
  Array.isArray(value) ? value.filter(isSchemaRecord) : [];

// `items` is either one schema for every element or a tuple of per-index schemas.
const itemSchemaAt = (items: unknown, index: number): JsonSchema | undefined => {
  const itemSchema = Array.isArray(items) ? items[index] : items;

  return isSchemaRecord(itemSchema) ? itemSchema : undefined;
};

const getSchemaVariants = (schema: JsonSchema | undefined): ReadonlyArray<JsonSchema> => [
  ...getSchemaVariant(schema?.anyOf),
  ...getSchemaVariant(schema?.oneOf),
  ...getSchemaVariant(schema?.allOf),
];

const transformSchema = (schema: JsonSchema): JsonSchema => {
  if (schema.file_uploadable === true) {
    return {
      title: schema.title,
      description: schema.description,
      format: 'path',
      type: 'string',
      file_uploadable: true,
    };
  }

  const transformed: JsonSchema = { ...schema };

  if (isSchemaRecord(schema.properties)) {
    transformed.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([key, value]) => [
        key,
        isSchemaRecord(value) ? transformSchema(value) : value,
      ])
    );
  }

  for (const key of ['anyOf', 'oneOf', 'allOf'] as const) {
    if (Array.isArray(schema[key])) {
      transformed[key] = schema[key].map(value =>
        isSchemaRecord(value) ? transformSchema(value) : value
      );
    }
  }

  if (Array.isArray(schema.items)) {
    transformed.items = schema.items.map(value =>
      isSchemaRecord(value) ? transformSchema(value) : value
    );
  } else if (isSchemaRecord(schema.items)) {
    transformed.items = transformSchema(schema.items);
  }

  return transformed;
};

export const normalizeFileUploadSchema = (schema: JsonSchema): JsonSchema =>
  isSchemaRecord(schema) ? transformSchema(schema) : schema;

export const schemaHasFileUploadable = (schema: JsonSchema | undefined): boolean => {
  if (!schema) return false;

  if (schema.file_uploadable === true) return true;

  if (isSchemaRecord(schema.properties)) {
    for (const property of Object.values(schema.properties)) {
      if (isSchemaRecord(property) && schemaHasFileUploadable(property)) {
        return true;
      }
    }
  }

  for (const variant of getSchemaVariants(schema)) {
    if (schemaHasFileUploadable(variant)) {
      return true;
    }
  }

  if (Array.isArray(schema.items)) {
    return schema.items.some(item => isSchemaRecord(item) && schemaHasFileUploadable(item));
  }

  if (isSchemaRecord(schema.items)) {
    return schemaHasFileUploadable(schema.items);
  }

  return false;
};

// Where a value sits in the tool arguments: object keys and array indices.
export type ArgumentPath = ReadonlyArray<string | number>;

// Whether a branch can describe the value, judged by its `const` properties.
// A supplied property with another value rules the branch out, as does a
// required one the caller left out; an omitted optional one rules nothing out.
const matchesDiscriminants = (schema: JsonSchema, value: unknown): boolean => {
  if (!isSchemaRecord(schema.properties) || !isSchemaRecord(value)) return true;

  const required = Array.isArray(schema.required) ? schema.required : [];

  return Object.entries(schema.properties).every(([key, property]) => {
    if (!isSchemaRecord(property) || !Object.hasOwn(property, 'const')) return true;

    if (!Object.hasOwn(value, key)) return !required.includes(key);

    return value[key] === property.const;
  });
};

// Bind array schemas to the caller's existing items. A schema-only path loses
// the index and would cause --file to replace the array with an object.
export const findFileUploadablePaths = (
  schema: JsonSchema | undefined,
  basePath: ArgumentPath = [],
  value?: unknown
): ReadonlyArray<ArgumentPath> => {
  if (!schema) return [];

  if (schema.file_uploadable === true) {
    return [basePath];
  }

  const directPropertyPaths = isSchemaRecord(schema.properties)
    ? Object.entries(schema.properties).flatMap(([key, property]) =>
        isSchemaRecord(property)
          ? findFileUploadablePaths(
              property,
              [...basePath, key],
              isSchemaRecord(value) ? value[key] : undefined
            )
          : []
      )
    : [];
  const variantPaths = getSchemaVariants(schema)
    .filter(variant => matchesDiscriminants(variant, value))
    .flatMap(variant => findFileUploadablePaths(variant, basePath, value));
  const itemPaths = Array.isArray(value)
    ? value.flatMap((item, index) =>
        findFileUploadablePaths(itemSchemaAt(schema.items, index), [...basePath, index], item)
      )
    : [];
  const seen = new Set<string>();

  return [...directPropertyPaths, ...variantPaths, ...itemPaths].filter(pathParts => {
    const key = JSON.stringify(pathParts);

    if (seen.has(key)) return false;

    seen.add(key);
    return true;
  });
};

// Wording of inputs that take a file on the caller's machine, as the tool
// catalog writes it: "Path to the local file to attach", "Local filesystem path
// to the file to upload", "Path to the file to upload".
const LOCAL_FILE_DESCRIPTION =
  /\blocal(?:ly)?[\s-]+(?:file|path|filesystem|file\s*system|disk)\b|\bpath\b[^.]{0,40}\bfile\b[^.]{0,40}\bupload/i;

const describesLocalFile = (schema: JsonSchema): boolean =>
  [schema.title, schema.description].some(
    text => Predicate.isString(text) && LOCAL_FILE_DESCRIPTION.test(text)
  );

// A path-shaped value: a separator or an extension, and no URL scheme. Keeps a
// bare word such as "claude_code" from matching a file of that name.
const looksLikeFilePath = (path: Path.Path, value: string): boolean =>
  !/^[a-z][a-z0-9+.-]*:\/\//i.test(value) &&
  (value.includes('/') || value.includes('\\') || path.extname(value) !== '');

type LocalPathArgument = {
  readonly argumentPath: ArgumentPath;
  readonly value: string;
};

type UploadSite = {
  readonly argumentPath: ArgumentPath;
  readonly source: string | File;
};

/**
 * The schema and every `anyOf`/`oneOf`/`allOf` branch under it, at any depth:
 * all the schemas that can describe one value. Schemas are parsed JSON, so the
 * walk ends, as `findFileUploadablePaths` does on the same schema.
 */
const schemasForValue = (schema: JsonSchema): ReadonlyArray<JsonSchema> => [
  schema,
  ...getSchemaVariants(schema).flatMap(schemasForValue),
];

const collectUploadSites = (
  value: unknown,
  schema: JsonSchema | undefined,
  argumentPath: ArgumentPath
): ReadonlyArray<UploadSite> => {
  if (schema?.file_uploadable === true) {
    return Predicate.isString(value) || isFileLike(value) ? [{ argumentPath, source: value }] : [];
  }

  const uploadableVariants = getSchemaVariants(schema).filter(schemaHasFileUploadable);

  if (uploadableVariants.length > 0) {
    return uploadableVariants.flatMap(variant => collectUploadSites(value, variant, argumentPath));
  }

  const properties = schema?.properties;

  if (isSchemaRecord(properties) && Predicate.isObject(value)) {
    return Object.entries(value).flatMap(([key, entry]) =>
      collectUploadSites(entry, isSchemaRecord(properties[key]) ? properties[key] : undefined, [
        ...argumentPath,
        key,
      ])
    );
  }

  if (schema?.type === 'array' && Array.isArray(value) && schema.items) {
    return value.flatMap((item, index) =>
      collectUploadSites(item, itemSchemaAt(schema.items, index), [...argumentPath, index])
    );
  }

  return [];
};

/**
 * Every argument `uploadToolInputFiles` uploads, once per location even when
 * several branches mark it uploadable. The upload and the local-file guard
 * both read this one walk, so the guard exempts exactly what is uploaded.
 */
const findUploadSites = (value: unknown, schema: JsonSchema): ReadonlyArray<UploadSite> => {
  const seen = new Set<string>();

  return collectUploadSites(value, schema, []).filter(site => {
    const key = JSON.stringify(site.argumentPath);

    if (seen.has(key)) return false;

    seen.add(key);
    return true;
  });
};

/**
 * A copy of `record` with `value` at `argumentPath`, creating the objects on
 * the way. An index into anything but an existing array changes nothing.
 */
export const setArgumentAt = (
  record: Record<string, unknown>,
  argumentPath: ArgumentPath,
  value: unknown
): Record<string, unknown> => {
  const set = (current: unknown, remaining: ArgumentPath): unknown => {
    const [key, ...rest] = remaining;

    if (key === undefined) return value;

    if (typeof key === 'number') {
      if (!Array.isArray(current)) return current;

      const copy = [...current];

      copy[key] = set(copy[key], rest);
      return copy;
    }

    const copy = isPlainRecord(current) ? { ...current } : {};

    copy[key] = set(copy[key], rest);
    return copy;
  };

  const updated = set(record, argumentPath);

  return isPlainRecord(updated) ? updated : record;
};

const collectLocalPathCandidates = (
  value: unknown,
  schemas: ReadonlyArray<JsonSchema>,
  argumentPath: ArgumentPath
): ReadonlyArray<LocalPathArgument> => {
  const nodes = schemas.flatMap(schemasForValue);

  if (Predicate.isString(value)) {
    return nodes.some(describesLocalFile) ? [{ argumentPath, value }] : [];
  }

  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      collectLocalPathCandidates(
        item,
        nodes.flatMap(node => {
          const itemSchema = itemSchemaAt(node.items, index);

          return itemSchema ? [itemSchema] : [];
        }),
        [...argumentPath, index]
      )
    );
  }

  if (Predicate.isObject(value)) {
    return Object.entries(value).flatMap(([key, entry]) =>
      collectLocalPathCandidates(
        entry,
        nodes.flatMap(node => {
          const property = isSchemaRecord(node.properties) ? node.properties[key] : undefined;

          return isSchemaRecord(property) ? [property] : [];
        }),
        [...argumentPath, key]
      )
    );
  }

  return [];
};

/**
 * The string arguments a schema describes as a local file without marking
 * them `file_uploadable`. Composio runs the tool remotely and only uploads
 * `file_uploadable` inputs, so such an argument reaches the tool as the text of
 * the path, never as the file. Every branch that applies to a value is read
 * for the description, and a value that is uploaded is never returned.
 */
export const findLocalPathArguments = (
  value: unknown,
  schema: JsonSchema | undefined
): ReadonlyArray<LocalPathArgument> => {
  if (!schema) return [];

  const uploaded = new Set(
    findUploadSites(value, schema).map(site => JSON.stringify(site.argumentPath))
  );

  return collectLocalPathCandidates(value, [schema], []).filter(
    candidate => !uploaded.has(JSON.stringify(candidate.argumentPath))
  );
};

/**
 * Fails when an argument the schema describes as a local file names a file
 * that exists on this machine but the input is not `file_uploadable`: the tool
 * would get the path text instead of the file and still report success
 * (issue #4965). A path that does not exist here is left alone, since it may
 * name a file on the remote side.
 */
export const rejectLocalFilesWithoutUpload = (params: {
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly toolSlug: string;
  readonly arguments_: Record<string, unknown>;
  readonly inputSchema: JsonSchema;
}) =>
  Effect.gen(function* () {
    const candidates = findLocalPathArguments(params.arguments_, params.inputSchema).filter(
      candidate => looksLikeFilePath(params.path, candidate.value)
    );
    const localFiles = yield* Effect.filter(candidates, candidate =>
      params.fs.stat(candidate.value).pipe(
        Effect.map(info => info.type === 'File'),
        Effect.orElseSucceed(() => false)
      )
    );

    if (localFiles.length === 0) return;

    const named = localFiles
      .map(({ argumentPath, value }) => `"${argumentPath.join('.')}" (${value})`)
      .join(', ');

    return yield* new ToolFileUploadError({
      reason: 'not-uploadable',
      message:
        `${params.toolSlug} cannot upload local files: ${named} names a file on this machine, ` +
        'but the tool does not mark that input as a file upload, so Composio would receive the ' +
        'path text instead of the file content. Nothing was executed. Use a URL input if the ' +
        'tool has one, or report the tool schema to Composio.',
    });
  });

const readFileFromUrl = (path: Path.Path, url: string) =>
  Effect.gen(function* () {
    const { ssrfSafeFetch } = yield* loadSsrfSafeFetch;
    const response = yield* Effect.tryPromise({
      try: signal => ssrfSafeFetch(url, { signal }),
      catch: asSourceReadError,
    });

    if (!response.ok) {
      yield* discardBody(response);
      return yield* new ToolFileUploadError({
        message: `Failed to fetch file: ${response.statusText}`,
        reason: 'source-fetch',
        status: response.status,
      });
    }

    // Same cap as the core SDK's URL uploads: a remote server must not be able
    // to exhaust memory with an oversized or never-ending body. Copied into a
    // fresh ArrayBuffer-backed view for the same reason as readFileFromDisk.
    const { readResponseBodyWithLimit } = yield* loadCoreFileUploadHelpers;
    const body = yield* Effect.tryPromise({
      try: () => readResponseBodyWithLimit(response),
      catch: asSourceReadError,
    });
    const bytes = new Uint8Array(body);
    const parsedUrl = new URL(url);
    const fileName = path.basename(parsedUrl.pathname) || `file-${Date.now()}`;

    return {
      bytes,
      fileName,
      mimeType: response.headers.get('content-type') || 'application/octet-stream',
    };
  });

// Whether `candidate` lies strictly below `root`, compared by path components
// (so `/work/project-evil` is not inside `/work/project`). Both are canonical.
const isWithinDirectory = (path: Path.Path, root: string, candidate: string): boolean => {
  const relative = path.relative(root, candidate);

  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
};

// Resolve the temporary parent, keeping the staging directory's own name
// literal so a symlink in its place cannot expand the upload scope.
const canonicalStagingRoot = (fs: FileSystem.FileSystem, path: Path.Path, scope: LocalFileScope) =>
  Effect.gen(function* () {
    if (!scope.stagingDirectory) return Option.none<string>();

    const directory = path.resolve(scope.stagingDirectory);
    const name = path.basename(directory);

    if (!name.startsWith(RUN_STAGED_FILES_PREFIX)) return Option.none<string>();

    const roots = yield* Effect.all([
      fs.realPath(scope.tmpdir),
      fs.realPath(path.dirname(directory)),
    ]).pipe(Effect.option);

    if (Option.isNone(roots)) return Option.none<string>();

    const [tmpdir, parent] = roots.value;

    return path.relative(tmpdir, parent) === ''
      ? Option.some(path.join(tmpdir, name))
      : Option.none<string>();
  });

const outsideUploadScopeError = (params: {
  readonly filePath: string;
  readonly cwd: string;
  readonly operation: 'upload' | 'read';
}) =>
  new ToolFileUploadError({
    reason: 'outside-upload-scope',
    message:
      `Refusing to ${params.operation} "${params.filePath}": it is outside the ` +
      (params.operation === 'upload'
        ? `allowed upload directories. The current working directory is ${params.cwd}. The tool was not executed. `
        : `current working directory (${params.cwd}). `) +
      'Copy the file into the current directory, or run the command from a directory that contains ' +
      'it, and pass that path.',
  });

const resolveFilesystemPath = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  cwd: string,
  filePath: string
) =>
  Effect.gen(function* () {
    if (path.sep !== '/') return yield* fs.realPath(path.resolve(cwd, filePath));

    // POSIX walks a symlink before interpreting the next parent segment.
    // The platform realPath implementation normalizes parent segments first.
    const absolutePath = path.isAbsolute(filePath) ? filePath : `${cwd}/${filePath}`;
    const [first = '', ...suffixes] = absolutePath.split(/\/\.\.(?=\/|$)/u);

    let prefix = first;

    for (const suffix of suffixes) {
      const directory = yield* fs.realPath(prefix || '/');
      const info = yield* fs.stat(directory);

      if (info.type !== 'Directory') {
        return yield* new ToolFileUploadError({
          reason: 'source-read',
          message: `Cannot resolve "${filePath}": a parent segment follows a non-directory path.`,
        });
      }

      prefix = `${path.dirname(directory)}${suffix}`;
    }

    return yield* fs.realPath(prefix || '/');
  });

export const resolveScopedLocalFile = (params: {
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly filePath: string;
  readonly scope: LocalFileScope;
  readonly operation: 'upload' | 'read';
  readonly allowStaging: boolean;
}) =>
  Effect.gen(function* () {
    const { fs, path, filePath, scope, operation, allowStaging } = params;
    const { assertSafeFileUploadPath } = yield* loadCoreFileUploadHelpers;

    const assertNotSensitive = (candidate: string) =>
      Effect.try({
        try: () =>
          assertSafeFileUploadPath(candidate, {
            remediation:
              'The Composio CLI always enforces this denylist and has no opt-out. ' +
              'Use a file from the working directory outside sensitive locations.',
          }),
        catch: asSourceReadError,
      });

    // Preserve sensitive names in the written path and check the exact target.
    yield* assertNotSensitive(path.resolve(scope.cwd, filePath));
    const canonicalPath = yield* resolveFilesystemPath(fs, path, scope.cwd, filePath).pipe(
      Effect.mapError(asSourceReadError)
    );
    const cwd = yield* fs.realPath(scope.cwd).pipe(Effect.option);
    const staging = allowStaging
      ? yield* canonicalStagingRoot(fs, path, scope)
      : Option.none<string>();
    const allowedStaging =
      Option.isSome(staging) &&
      (operation === 'read'
        ? path.relative(staging.value, canonicalPath) === RUN_STAGED_ARGUMENTS_FILE
        : isWithinDirectory(path, staging.value, canonicalPath));

    if (
      !allowedStaging &&
      !Option.exists(cwd, root => isWithinDirectory(path, root, canonicalPath))
    ) {
      return yield* outsideUploadScopeError({
        filePath,
        cwd: Option.getOrElse(cwd, () => scope.cwd),
        operation,
      });
    }

    yield* assertNotSensitive(canonicalPath);
    return canonicalPath;
  });

const readFileFromDisk = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  filePath: string,
  stagedFiles: StagedFiles,
  scope: LocalFileScope
) =>
  Effect.gen(function* () {
    const staged = stagedFiles.get(filePath);
    const canonicalPath = yield* resolveScopedLocalFile({
      fs,
      path,
      filePath,
      scope,
      operation: 'upload',
      allowStaging: staged !== undefined,
    });
    const bytes = yield* fs.readFile(canonicalPath).pipe(Effect.mapError(asSourceReadError));
    // A staged file is uploaded under the name and type its caller declared. A
    // local file carries no Content-Type, so otherwise the type is inferred from
    // the name's extension. Tools validate it (Canva's import rejects a .pptx
    // labelled `application/octet-stream`, #4984).
    const stagedName = path.basename(staged?.name ?? '');
    const fileName = stagedName.length > 0 ? stagedName : path.basename(filePath);

    return {
      // Copy into a fresh ArrayBuffer-backed view: `fetch` bodies reject the
      // wider ArrayBufferLike-backed Uint8Array that FileSystem returns.
      bytes: new Uint8Array(bytes),
      fileName,
      mimeType: staged?.mimetype ?? mime.getType(fileName) ?? 'application/octet-stream',
    };
  });

const readUploadSource = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  file: string | File,
  stagedFiles: StagedFiles,
  scope: LocalFileScope
) => {
  if (isFileLike(file)) {
    return Effect.tryPromise({ try: () => file.arrayBuffer(), catch: asSourceReadError }).pipe(
      Effect.map(buffer => ({
        bytes: new Uint8Array(buffer),
        fileName: file.name || `file-${Date.now()}`,
        mimeType: file.type || 'application/octet-stream',
      }))
    );
  }

  if (typeof file === 'string' && /^https?:\/\//i.test(file)) {
    return readFileFromUrl(path, file);
  }

  if (typeof file === 'string') {
    return readFileFromDisk(fs, path, file, stagedFiles, scope);
  }

  return Effect.fail(
    new ToolFileUploadError({
      message: 'Unsupported upload source',
      reason: 'unsupported-source',
    })
  );
};

const uploadFile = (params: {
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly file: string | File;
  readonly toolSlug: string;
  readonly toolkitSlug: string;
  readonly client: ComposioClientShape;
  readonly stagedFiles: StagedFiles;
  readonly uploadScope: LocalFileScope;
}) =>
  Effect.gen(function* () {
    const fileData = yield* readUploadSource(
      params.fs,
      params.path,
      params.file,
      params.stagedFiles,
      params.uploadScope
    );
    // eslint-disable-next-line no-restricted-imports -- MD5 for the presigned-upload checksum is not available in Web Crypto
    const { createHash } = yield* Effect.promise(() => import('node:crypto'));
    const md5 = createHash('md5').update(fileData.bytes).digest('hex');
    // Issuing an upload URL changes nothing until the upload, so a retry is safe.
    const presigned = yield* params.client.files.createPresignedURL(
      {
        filename: fileData.fileName,
        mimetype: fileData.mimeType,
        md5,
        tool_slug: params.toolSlug,
        toolkit_slug: params.toolkitSlug,
      },
      idempotent
    );
    const { ssrfSafeFetch } = yield* loadSsrfSafeFetch;
    const uploadResponse = yield* Effect.tryPromise({
      try: signal =>
        ssrfSafeFetch(presigned.new_presigned_url, {
          method: 'PUT',
          body: fileData.bytes,
          headers: {
            'Content-Type': fileData.mimeType,
            'Content-Length': fileData.bytes.byteLength.toString(),
          },
          signal,
        }),
      catch: asSourceReadError,
    });

    yield* discardBody(uploadResponse);

    if (!uploadResponse.ok) {
      return yield* new ToolFileUploadError({
        message: `Failed to upload file to S3: ${uploadResponse.statusText}`,
        reason: 'upload',
        status: uploadResponse.status,
      });
    }

    return {
      name: fileData.fileName,
      mimetype: fileData.mimeType,
      s3key: presigned.key,
    };
  });

// Uploads every upload site and puts the uploaded file's reference in place of
// its source.
const hydrateFileUploads = (
  arguments_: Record<string, unknown>,
  schema: JsonSchema,
  ctx: Omit<Parameters<typeof uploadFile>[0], 'file'>
): Effect.Effect<Record<string, unknown>, ToolInputUploadError> =>
  Effect.forEach(
    findUploadSites(arguments_, schema),
    site =>
      uploadFile({ ...ctx, file: site.source }).pipe(
        Effect.map(uploaded => [site.argumentPath, uploaded] as const)
      ),
    { concurrency: 'unbounded' }
  ).pipe(
    Effect.map(uploads =>
      uploads.reduce(
        (args, [argumentPath, uploaded]) => setArgumentAt(args, argumentPath, uploaded),
        arguments_
      )
    )
  );

export const uploadToolInputFiles = (params: {
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly toolSlug: string;
  readonly arguments_: Record<string, unknown>;
  readonly inputSchema: JsonSchema;
  readonly client: ComposioClientShape;
  readonly toolkitSlug?: string;
  /** Local path -> name and MIME type its caller staged it under. */
  readonly stagedFiles?: StagedFiles;
  /** The directories a local path may be read from; see {@link LocalFileScope}. */
  readonly uploadScope: LocalFileScope;
}): Effect.Effect<Record<string, unknown>, ToolInputUploadError> =>
  Effect.gen(function* () {
    yield* rejectLocalFilesWithoutUpload(params);

    return yield* hydrateFileUploads(params.arguments_, params.inputSchema, {
      fs: params.fs,
      path: params.path,
      toolSlug: params.toolSlug,
      toolkitSlug: params.toolkitSlug ?? guessToolkitFromToolSlug(params.toolSlug) ?? 'unknown',
      client: params.client,
      stagedFiles: params.stagedFiles ?? new Map(),
      uploadScope: params.uploadScope,
    });
  });
