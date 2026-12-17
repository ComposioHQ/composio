/**
 * An HTTP proxy that answers for GitHub's hosts, for the release checks. A release build always
 * downloads from GitHub, so the checks run it with `HTTPS_PROXY` set to this proxy and
 * `NODE_EXTRA_CA_CERTS` set to the certificate of the local HTTPS server it forwards to.
 * Every other host is refused, which keeps the checks off the network.
 *
 * Only runtime builtins are imported: the Windows check runs this file without `node_modules`.
 */
import { connect, createServer, type AddressInfo } from 'node:net';

/** The names the local HTTPS server's certificate must cover. */
export const GITHUB_HOSTS = ['github.com', 'api.github.com', 'raw.githubusercontent.com'] as const;

const END_OF_HEADERS = '\r\n\r\n';
const CONNECT_REQUEST = /^CONNECT (\S+):443 HTTP/u;

/** Starts the proxy in front of the HTTPS server on `httpsPort`. */
export const startGitHubProxy = (httpsPort: number) => {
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
