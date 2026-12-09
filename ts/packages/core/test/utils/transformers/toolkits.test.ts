import { describe, it, expect } from 'vitest';
import { transformToolkitRetrieveResponse } from '../../../src/utils/transformers/toolkits';

type RawRetrieveResponse = Parameters<typeof transformToolkitRetrieveResponse>[0];

/**
 * The API describes every auth form field with an `is_secret` flag ("Clients use
 * it to decide whether to mask the input"), a `legacy_template_name`, and every
 * auth method with an `auth_hint_url`. All three are snake_case on the wire, so a
 * pass-through leaves them under keys the zod schema does not know and validation
 * strips them.
 *
 * Every one of the four field groups is populated here, because the transformer
 * maps each of them separately.
 */
const rawToolkit = {
  name: 'Shopify',
  slug: 'shopify',
  meta: {
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-02T00:00:00Z',
    tools_count: 12,
    triggers_count: 3,
  },
  is_local_toolkit: false,
  composio_managed_auth_schemes: ['OAUTH2'],
  auth_config_details: [
    {
      name: 'API Key',
      mode: 'API_KEY',
      auth_hint_url: 'https://shopify.dev/api-keys',
      required_scopes: ['offline_access'],
      is_connection_revoke_supported: false,
      fields: {
        auth_config_creation: {
          required: [
            {
              name: 'client_secret',
              displayName: 'Client Secret',
              description: 'The app client secret',
              type: 'string',
              required: true,
              is_secret: true,
              legacy_template_name: 'clientSecret',
            },
          ],
          optional: [
            {
              name: 'scopes',
              displayName: 'Scopes',
              description: 'Comma separated scopes',
              type: 'string',
              required: false,
              is_secret: false,
              default: null,
              legacy_template_name: 'oauthScopes',
            },
          ],
        },
        connected_account_initiation: {
          required: [
            {
              name: 'api_key',
              displayName: 'API Key',
              description: 'Your Shopify API key',
              type: 'string',
              required: true,
              is_secret: true,
              legacy_template_name: 'apiKey',
              user_visible: true,
            },
          ],
          optional: [
            {
              name: 'shop_domain',
              displayName: 'Shop Domain',
              description: 'your-store.myshopify.com',
              type: 'string',
              required: false,
              is_secret: false,
              default: 'example.myshopify.com',
              user_visible: false,
            },
          ],
        },
      },
    },
  ],
} as unknown as RawRetrieveResponse;

/** Same shape, but the API omits every optional key. */
const rawToolkitWithoutOptionalKeys = {
  ...rawToolkit,
  auth_config_details: [
    {
      name: 'Bearer',
      mode: 'BEARER_TOKEN',
      fields: {
        auth_config_creation: { required: [], optional: [] },
        connected_account_initiation: {
          required: [
            {
              name: 'token',
              displayName: 'Token',
              description: 'A bearer token',
              type: 'string',
              required: true,
            },
          ],
          optional: [],
        },
      },
    },
  ],
} as unknown as RawRetrieveResponse;

const initiationRequired = (raw: RawRetrieveResponse) =>
  transformToolkitRetrieveResponse(raw).authConfigDetails?.[0].fields.connectedAccountInitiation
    .required[0];

describe('transformToolkitRetrieveResponse', () => {
  it('preserves is_secret as isSecret in all four auth field groups', () => {
    const fields = transformToolkitRetrieveResponse(rawToolkit).authConfigDetails?.[0].fields;

    expect(fields?.authConfigCreation.required[0].isSecret).toBe(true);
    expect(fields?.authConfigCreation.optional[0].isSecret).toBe(false);
    expect(fields?.connectedAccountInitiation.required[0].isSecret).toBe(true);
    expect(fields?.connectedAccountInitiation.optional[0].isSecret).toBe(false);
  });

  it('preserves legacy_template_name as legacyTemplateName', () => {
    const fields = transformToolkitRetrieveResponse(rawToolkit).authConfigDetails?.[0].fields;

    expect(fields?.authConfigCreation.required[0].legacyTemplateName).toBe('clientSecret');
    expect(fields?.authConfigCreation.optional[0].legacyTemplateName).toBe('oauthScopes');
    expect(fields?.connectedAccountInitiation.required[0].legacyTemplateName).toBe('apiKey');
  });

  it('maps a whole field without losing or inventing keys', () => {
    expect(initiationRequired(rawToolkit)).toEqual({
      name: 'api_key',
      displayName: 'API Key',
      description: 'Your Shopify API key',
      type: 'string',
      required: true,
      isSecret: true,
      legacyTemplateName: 'apiKey',
      userVisible: true,
    });
  });

  it('keeps a null default and a false flag rather than dropping them', () => {
    const field =
      transformToolkitRetrieveResponse(rawToolkit).authConfigDetails?.[0].fields.authConfigCreation
        .optional[0];

    expect(field?.default).toBeNull();
    expect(field?.isSecret).toBe(false);
  });

  it('maps user_visible to userVisible, keeping false', () => {
    const fields = transformToolkitRetrieveResponse(rawToolkit).authConfigDetails?.[0].fields;

    expect(fields?.connectedAccountInitiation.required[0].userVisible).toBe(true);
    expect(fields?.connectedAccountInitiation.optional[0].userVisible).toBe(false);
  });

  it('maps required_scopes to requiredScopes', () => {
    const details = transformToolkitRetrieveResponse(rawToolkit).authConfigDetails?.[0];

    expect(details?.requiredScopes).toEqual(['offline_access']);
  });

  it.each([{ allScopes: null }, { allScopes: [] }, { allScopes: ['read', 'write'] }])(
    'preserves the scope catalog $allScopes',
    ({ allScopes }) => {
      const toolkit = {
        ...rawToolkit,
        auth_config_details: rawToolkit.auth_config_details?.map(detail => ({
          ...detail,
          all_scopes: allScopes,
        })),
      };
      expect(transformToolkitRetrieveResponse(toolkit).authConfigDetails?.[0].allScopes).toEqual(
        allScopes
      );
    }
  );

  it('maps connection revocation support and preserves an omitted value', () => {
    expect(
      transformToolkitRetrieveResponse(rawToolkit).authConfigDetails?.[0]
        .isConnectionRevokeSupported
    ).toBe(false);
    expect(
      transformToolkitRetrieveResponse(rawToolkitWithoutOptionalKeys).authConfigDetails?.[0]
        .isConnectionRevokeSupported
    ).toBeUndefined();
  });

  it('omits a malformed connection-revocation flag from the API', () => {
    const malformedToolkit = {
      ...rawToolkit,
      auth_config_details: rawToolkit.auth_config_details?.map(detail => ({
        ...detail,
        is_connection_revoke_supported: 'true',
      })),
    } as unknown as RawRetrieveResponse;

    expect(
      transformToolkitRetrieveResponse(malformedToolkit).authConfigDetails?.[0]
        .isConnectionRevokeSupported
    ).toBeUndefined();
  });

  it('maps auth_hint_url to authHintUrl', () => {
    const details = transformToolkitRetrieveResponse(rawToolkit).authConfigDetails?.[0];

    expect(details?.authHintUrl).toBe('https://shopify.dev/api-keys');
  });

  it('maps every Composio-managed app with its id, default flag and scopes', () => {
    const withManagedApps = {
      ...rawToolkit,
      composio_managed_auth: [
        {
          managed_app_id: 'ma_default0001',
          is_default: true,
          mode: 'OAUTH2',
          scopes: { available: ['channels:read'] },
          user_scopes: { available: ['search:read'] },
        },
        {
          managed_app_id: 'ma_second00001',
          is_default: false,
          mode: 'OAUTH2',
          scopes: { available: ['channels:read'] },
        },
      ],
    } as RawRetrieveResponse;

    const apps = transformToolkitRetrieveResponse(withManagedApps).composioManagedAuth;

    expect(apps).toEqual([
      {
        managedAppId: 'ma_default0001',
        isDefault: true,
        mode: 'OAUTH2',
        scopes: { available: ['channels:read'] },
        userScopes: { available: ['search:read'] },
      },
      {
        managedAppId: 'ma_second00001',
        isDefault: false,
        mode: 'OAUTH2',
        scopes: { available: ['channels:read'] },
      },
    ]);
    expect(apps?.[1]).not.toHaveProperty('userScopes');
  });

  it('maps meta.app_url to meta.appUrl', () => {
    const withAppUrl = {
      ...rawToolkit,
      meta: { ...rawToolkit.meta, app_url: 'https://shopify.com' },
    } as RawRetrieveResponse;

    expect(transformToolkitRetrieveResponse(withAppUrl).meta.appUrl).toBe('https://shopify.com');
  });

  it('omits meta.appUrl when the API sends app_url as null or leaves it out', () => {
    const withNullAppUrl = {
      ...rawToolkit,
      meta: { ...rawToolkit.meta, app_url: null },
    } as RawRetrieveResponse;

    expect(transformToolkitRetrieveResponse(withNullAppUrl).meta).not.toHaveProperty('appUrl');
    expect(transformToolkitRetrieveResponse(rawToolkit).meta).not.toHaveProperty('appUrl');
  });

  /**
   * `toEqual` treats a missing property and one holding `undefined` as equal, so
   * these assertions use `toHaveProperty`. Creating the key unconditionally would
   * override a caller's fallback in `{ default: 'fallback', ...field }`.
   */
  it('omits optional keys entirely when the API does not send them', () => {
    const field = initiationRequired(rawToolkitWithoutOptionalKeys);

    expect(field).not.toHaveProperty('default');
    expect(field).not.toHaveProperty('isSecret');
    expect(field).not.toHaveProperty('legacyTemplateName');
    expect(field).not.toHaveProperty('userVisible');
    const details = transformToolkitRetrieveResponse(rawToolkitWithoutOptionalKeys)
      .authConfigDetails?.[0];
    expect(details).not.toHaveProperty('authHintUrl');
    expect(details).not.toHaveProperty('requiredScopes');
    expect(details).not.toHaveProperty('allScopes');
  });

  /**
   * The generated client declares both groups, but responses that omit one do
   * occur: this repo's own docs pipeline defaults them (`docs/lib/toolkit-api.ts`).
   * A missing group used to reach zod and fail validation; mapping it eagerly
   * would throw a TypeError before validation instead.
   */
  describe('when the API omits a field group', () => {
    const withDetail = (detail: unknown) =>
      ({ ...rawToolkit, auth_config_details: [detail] }) as unknown as RawRetrieveResponse;

    const populatedInitiation = {
      required: [
        {
          name: 'api_key',
          displayName: 'API Key',
          description: 'Your API key',
          type: 'string',
          required: true,
          is_secret: true,
        },
      ],
      optional: [],
    };

    it('returns empty lists for a missing auth_config_creation and keeps the other group', () => {
      const detail = {
        name: 'API Key',
        mode: 'API_KEY',
        fields: { connected_account_initiation: populatedInitiation },
      };

      const fields = transformToolkitRetrieveResponse(withDetail(detail)).authConfigDetails?.[0]
        .fields;

      expect(fields?.authConfigCreation).toEqual({ required: [], optional: [] });
      expect(fields?.connectedAccountInitiation.required[0]).toEqual({
        name: 'api_key',
        displayName: 'API Key',
        description: 'Your API key',
        type: 'string',
        required: true,
        isSecret: true,
      });
    });

    it('returns empty lists for a missing connected_account_initiation and keeps the other group', () => {
      const detail = {
        name: 'API Key',
        mode: 'API_KEY',
        fields: { auth_config_creation: populatedInitiation },
      };

      const fields = transformToolkitRetrieveResponse(withDetail(detail)).authConfigDetails?.[0]
        .fields;

      expect(fields?.connectedAccountInitiation).toEqual({ required: [], optional: [] });
      expect(fields?.authConfigCreation.required).toHaveLength(1);
    });

    it('fills in a list the group itself is missing', () => {
      const detail = {
        name: 'API Key',
        mode: 'API_KEY',
        fields: {
          auth_config_creation: { required: [], optional: [] },
          connected_account_initiation: { optional: populatedInitiation.required },
        },
      };

      const group = transformToolkitRetrieveResponse(withDetail(detail)).authConfigDetails?.[0]
        .fields.connectedAccountInitiation;

      expect(group?.required).toEqual([]);
      expect(group?.optional).toHaveLength(1);
    });

    it('treats a null group like a missing one', () => {
      const detail = {
        name: 'API Key',
        mode: 'API_KEY',
        fields: { auth_config_creation: null, connected_account_initiation: populatedInitiation },
      };

      expect(() => transformToolkitRetrieveResponse(withDetail(detail))).not.toThrow();
      expect(
        transformToolkitRetrieveResponse(withDetail(detail)).authConfigDetails?.[0].fields
          .authConfigCreation
      ).toEqual({ required: [], optional: [] });
    });
  });

  it('lets a caller fallback survive spreading a field with no default', () => {
    const field = initiationRequired(rawToolkitWithoutOptionalKeys);

    expect({ default: 'caller fallback', ...field }.default).toBe('caller fallback');
  });
});
