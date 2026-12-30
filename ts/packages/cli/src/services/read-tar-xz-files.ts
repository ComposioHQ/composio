import { XzReadableStream } from 'xz-decompress';

// Limit the decoded archive before handing it to Bun. Current Unix builds and
// companion files fit comfortably within this limit, including bytecode builds.
const MAX_TAR_BYTES = 256 * 1024 * 1024;

// Release archives contain only ASCII paths relative to their platform directory.
const SAFE_PATH_SEGMENT = /^[\w.-]+$/u;

export const readTarXzFiles = async (compressed: Uint8Array, root: string) => {
  const input = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(compressed);
      controller.close();
    },
  });

  let bytes = 0;
  const tar = new XzReadableStream(input).pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        bytes += chunk.byteLength;

        if (bytes > MAX_TAR_BYTES) {
          controller.error(new Error('Decompressed release archive exceeds 256 MiB'));
          return;
        }

        controller.enqueue(chunk);
      },
    })
  );
  // files() reads file contents without unpacking directory entries, links or
  // mode bits. The caller writes only regular files under the staging directory.
  const archive = new Bun.Archive(await new Response(tar).arrayBuffer());
  const files = await archive.files();

  for (const name of files.keys()) {
    const parts = name.split('/');

    if (
      parts.length < 2 ||
      parts[0] !== root ||
      parts.some(part => !SAFE_PATH_SEGMENT.test(part) || part === '.' || part === '..')
    ) {
      throw new Error(`Invalid release archive path: ${name}`);
    }
  }

  return files;
};
