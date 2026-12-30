/**
 * A local stand-in for GitHub that serves one CLI release, for the release checks. A release build
 * always downloads from GitHub, so the checks run it with `HTTPS_PROXY` set to the stand-in's proxy
 * and `NODE_EXTRA_CA_CERTS` set to the certificate of the HTTPS server behind it. The proxy refuses
 * every other host, which keeps the checks off the network.
 *
 * Only runtime builtins are imported: the Windows check runs this file without `node_modules`.
 */
import { connect, createServer, type AddressInfo } from 'node:net';

/** The names the stand-in's certificate must cover. */
export const GITHUB_HOSTS = ['github.com', 'api.github.com', 'raw.githubusercontent.com'] as const;

const END_OF_HEADERS = '\r\n\r\n';
const CONNECT_REQUEST = /^CONNECT (\S+):443 HTTP/u;

/** Starts a proxy that leads GitHub's hosts to the HTTPS server on `httpsPort`. */
const startProxy = (httpsPort: number) => {
  const server = createServer(client => {
    client.on('error', () => client.destroy());

    let received = '';

    const readRequest = (chunk: Buffer) => {
      received += chunk.toString('latin1');
      const end = received.indexOf(END_OF_HEADERS);

      if (end === -1) return;

      client.off('data', readRequest);
      client.pause();
      const host = CONNECT_REQUEST.exec(received)?.[1];

      if (!GITHUB_HOSTS.some(name => name === host)) {
        client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
        return;
      }

      const upstream = connect(httpsPort, '127.0.0.1', () => {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        upstream.write(received.slice(end + END_OF_HEADERS.length), 'latin1');
        client.pipe(upstream).pipe(client);
      });

      upstream.on('error', () => client.destroy());
      client.on('close', () => upstream.destroy());
    };

    client.on('data', readRequest);
  });

  return new Promise<{ readonly url: string; readonly close: () => void }>((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      // SAFETY: a server listening on a TCP port has an `AddressInfo`, not a pipe name or null.
      const { port } = server.address() as AddressInfo;

      resolve({ url: `http://127.0.0.1:${port}`, close: () => server.close() });
    });
  });
};

/**
 * Serves the release `tag` with `assets` and a matching `checksums.txt` at GitHub's addresses,
 * and each of `files` at its path on any of them. `downloads` collects the names of the assets
 * that were requested, and `requests` every path.
 */
export const startGitHub = async (options: {
  readonly tag: string;
  readonly assets: ReadonlyMap<string, Uint8Array>;
  readonly files?: ReadonlyMap<string, Uint8Array>;
  readonly cert: string;
  readonly key: string;
}) => {
  const { tag, cert, key } = options;
  const checksums = Array.from(
    options.assets,
    ([name, bytes]) => `${new Bun.CryptoHasher('sha256').update(bytes).digest('hex')}  ${name}\n`
  );
  const assets = new Map([
    ...options.assets,
    ['checksums.txt', new TextEncoder().encode(checksums.join(''))],
  ]);
  const releasesPath = '/repos/ComposioHQ/composio/releases';
  const downloadPath = `/ComposioHQ/composio/releases/download/${encodeURIComponent(tag)}/`;
  const release = {
    tag_name: tag,
    name: tag,
    prerelease: tag.includes('-'),
    draft: false,
    assets: Array.from(assets, ([name, bytes]) => ({
      name,
      browser_download_url: `https://github.com${downloadPath}${name}`,
      size: bytes.byteLength,
    })),
  };
  const downloads = new Set<string>();
  const requests = new Set<string>();
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    tls: { cert, key },
    fetch(request) {
      const { pathname } = new URL(request.url);

      requests.add(pathname);

      const file = options.files?.get(pathname);

      if (file) return new Response(new Uint8Array(file));

      if (pathname === releasesPath) return Response.json([release]);

      if (pathname === `${releasesPath}/tags/${encodeURIComponent(tag)}`) {
        return Response.json(release);
      }

      const name = pathname.startsWith(downloadPath) ? pathname.slice(downloadPath.length) : '';
      const asset = assets.get(name);

      if (asset) {
        downloads.add(name);
        return new Response(new Uint8Array(asset));
      }

      console.error(`stand-in GitHub: no route for ${request.method} ${pathname}`);
      return new Response('Not Found', { status: 404 });
    },
  });
  const proxy = await startProxy(Number(server.url.port));

  return {
    proxyUrl: proxy.url,
    downloads,
    requests,
    close: () => {
      proxy.close();
      return server.stop(true);
    },
  };
};
