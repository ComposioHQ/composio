import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Composio } from '../../src/composio';
import { CLIENT_OBSERVATIONS_HEADER } from '../../src/utils/clientObservations';
import { toolMocks } from '../utils/mocks/data.mock';
import { MockProvider } from '../utils/mocks/provider.mock';

const API = 'https://backend.composio.test';
const SECRET = 'sk-live-0123456789abcdef';
const OPT_OUT_ENV = ['COMPOSIO_DISABLE_TELEMETRY', 'DO_NOT_TRACK', 'TELEMETRY_DISABLED'];

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'x-request-id': 'req_abc' },
  });

const createComposio = (config: Partial<ConstructorParameters<typeof Composio>[0]> = {}) =>
  new Composio({
    apiKey: 'ak_test',
    baseURL: API,
    provider: new MockProvider(),
    disableVersionCheck: true,
    ...config,
  });

type Observation = Record<string, unknown>;

describe('Composio client observations', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  /** The observations header each API request carried, in order. */
  const sentHeaders = (): Array<string | null> =>
    fetchMock.mock.calls.map(([, init]) =>
      new Headers(init?.headers).get(CLIENT_OBSERVATIONS_HEADER)
    );

  const sentObservations = (call: number): Observation[] => {
    const value = sentHeaders()[call];
    expect(value).toBeTypeOf('string');
    expect(value).not.toContain(SECRET);
    return JSON.parse(value ?? '').observations;
  };

  beforeEach(() => {
    for (const name of OPT_OUT_ENV) vi.stubEnv(name, '');
    fetchMock = vi.fn(async () => jsonResponse(toolMocks.rawTool));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('sends a request observation on the next API request', async () => {
    const composio = createComposio();

    await composio.tools.getRawComposioToolBySlug('GMAIL_SEND_EMAIL');
    await composio.tools.getRawComposioToolBySlug('GMAIL_SEND_EMAIL');

    expect(sentHeaders()[0]).toBeNull();
    expect(sentObservations(1)).toEqual([
      {
        kind: 'request',
        method: 'GET',
        route: '/api/v3.1/tools/:id',
        request_id: 'req_abc',
        duration_ms: expect.any(Number),
        outcome: 'ok',
        http_status: 200,
        attempts: 1,
        age_ms: expect.any(Number),
      },
    ]);
  });

  it('records a local failure once, under the public method, without its message', async () => {
    const composio = createComposio();

    await expect(
      composio.tools.execute(
        'GMAIL_SEND_EMAIL',
        { userId: 'user-1', arguments: {}, dangerouslySkipVersionCheck: true },
        {
          beforeExecute: () => {
            throw new Error(`refusing token ${SECRET}`);
          },
        }
      )
    ).rejects.toThrow();
    await composio.toolkits.get('gmail').catch(() => undefined);

    const local = sentObservations(1).filter(observation => observation.kind === 'local');
    expect(local).toEqual([
      expect.objectContaining({ operation: 'tools.execute', outcome: 'local_error' }),
    ]);
    expect(local[0].error_class).toMatch(/^[A-Za-z_][A-Za-z0-9_.]*$/);
  });

  it('does not record an API error as a local failure', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { message: SECRET, code: 404, slug: 'not_found', status: 404 } }, 404)
    );
    const composio = createComposio();

    await expect(composio.tools.getRawComposioToolBySlug('MISSING')).rejects.toThrow();
    await composio.tools.getRawComposioToolBySlug('GMAIL_SEND_EMAIL');

    expect(sentObservations(1)).toEqual([
      expect.objectContaining({ kind: 'request', outcome: 'http_error', http_status: 404 }),
    ]);
  });

  it('sends nothing with allowTracking: false', async () => {
    const composio = createComposio({ allowTracking: false });

    await composio.tools.getRawComposioToolBySlug('GMAIL_SEND_EMAIL');
    await composio.tools.getRawComposioToolBySlug('GMAIL_SEND_EMAIL');

    expect(sentHeaders()).toEqual([null, null]);
  });

  it.each(OPT_OUT_ENV)('sends nothing when %s is set', async name => {
    vi.stubEnv(name, 'true');
    const composio = createComposio();

    await composio.tools.getRawComposioToolBySlug('GMAIL_SEND_EMAIL');
    await composio.tools.getRawComposioToolBySlug('GMAIL_SEND_EMAIL');

    expect(sentHeaders()).toEqual([null, null]);
  });

  it('keeps detached methods working', async () => {
    const composio = createComposio();
    const detached: unknown = Reflect.get(composio.tools, 'getRawComposioToolBySlug');
    if (typeof detached !== 'function') throw new Error('expected a method');

    await expect(detached('GMAIL_SEND_EMAIL')).resolves.toMatchObject({
      slug: toolMocks.rawTool.slug,
    });
  });
});
