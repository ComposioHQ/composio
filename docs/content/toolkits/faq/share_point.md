## How do I set up custom OAuth credentials for SharePoint?

Use your own Microsoft Entra ID app registration when you want the Microsoft consent screen to show your app's name and you want to control which SharePoint permissions it requests. This applies to the **SharePoint** toolkit, which calls the SharePoint REST API; the separate **SharePoint Graph** toolkit uses Microsoft Graph permissions instead.

### Create the Microsoft Entra app

1. Sign in to the [Azure portal](https://portal.azure.com/), open **App registrations**, and click **New registration**.
2. Enter a **Name**. Under **Supported account types**, choose an organizational option: **Accounts in this organizational directory only** (single tenant) or **Accounts in any organizational directory** (multitenant). Allowing personal accounts doesn't give them access to an organizational SharePoint site.
3. Under **Redirect URI**, select the **Web** platform, enter `https://backend.composio.dev/api/v1/auth-apps/add`, and click **Register**.
4. On the app's **Overview** page, copy the **Application (client) ID**.

   ![Entra app Overview page with the client, object and tenant IDs censored](/images/toolkits/shared/XrRJcE8kllnTRDHzOTTTl8s9oxc.webp)

5. Open **Certificates & secrets** and click **New client secret**. Add a description, choose an expiry that fits your rotation policy (for example, 180 days), and click **Add**. Rotate the secret before it expires.

   ![Add a client secret panel with a description and the 180-day expiry](/images/toolkits/shared/eZiGGdUoPbOHKz4sCPqGdS04k.webp)

6. Copy the secret **Value** right away. Use the **Value**, not the **Secret ID**. Azure shows the full value only once; if you lose it, create a new secret.

   ![Client secrets list with the Value and Secret ID columns censored](/images/toolkits/shared/hiQJlSSKAljLV6UM2Wu8e5sUCzU.webp)

7. Open **API permissions**, click **Add a permission**, select **SharePoint** (not Microsoft Graph), and choose **Delegated permissions**. Add the permissions your tools need, for example `AllSites.Read` for read-only access, and click **Add permissions**. You'll list the same permissions in Composio (see **Scopes** below). Some operations also need the signed-in user to hold a site or tenant role.

   ![API permissions page with the Add a permission button](/images/toolkits/share_point/add-a-permission.webp)

   ![Request API permissions panel with SharePoint under Microsoft APIs](/images/toolkits/share_point/sharepoint-api.webp)

   ![SharePoint delegated permissions with AllSites.Read selected](/images/toolkits/share_point/allsites-read-permission.webp)

   ![Configured SharePoint AllSites.Read delegated permission details](/images/toolkits/share_point/allsites-read-details.webp)

8. Keep **Allow public client flows** disabled on the **Authentication** page. This is a confidential Web client.
9. If you added `AllSites.FullControl`, or your tenant restricts user consent, have a tenant admin click **Grant admin consent for** your tenant on the **API permissions** page. Adding a permission to the app registration doesn't grant consent by itself.

The redirect URI you register must exactly match the `oauth_redirect_uri` field in your Composio auth config (default `https://backend.composio.dev/api/v1/auth-apps/add`).

### Create the auth config in Composio

1. In the Composio dashboard, go to **Auth Configs**, click **Create**, and select **SharePoint**. Enter a config name and click **Next**.

   ![Composio Auth Configs page with the Create button](/images/toolkits/share_point/composio-auth-configs.webp)

   ![Create Auth Config search showing SharePoint and SharePoint Graph as separate toolkits](/images/toolkits/share_point/composio-toolkit-picker.webp)

   ![Auth config name field with the Next button](/images/toolkits/share_point/composio-config-name.webp)

2. Select **OAuth 2.0** and **Your Own Credentials**. Paste the Application (client) ID into **Client id** and the secret value into **Client secret**. Leave **Redirect URI** as shown.

   ![Composio auth config form with OAuth 2.0 and Your Own Credentials selected](/images/toolkits/share_point/composio-own-credentials.webp)

3. Under **Scopes**, remove the prefilled `https://{{subdomain}}.sharepoint.com/.default` scope and keep `offline_access`. Add a specific scope for each SharePoint permission you added in Azure, for example `https://{{subdomain}}.sharepoint.com/AllSites.Read` (see **Scopes** below). Click **Create Auth Config**.

   ![Prefilled Scopes field in the Composio auth config, showing the .default scope to remove and the offline_access scope to keep](/images/toolkits/share_point/composio-scopes.webp)

4. Open the auth config and click **Connect Account**. Enter the **Tenant Name** (`subdomain`) and, optionally, the **SharePoint Subsite** (`generic_id`), then click **Connect Account**. Sign in with a work or school account that can access the site, check that the consent prompt shows your app's name, and click **Accept**. Leave **Consent on behalf of your organization** unchecked unless you're an admin granting tenant-wide consent. An **unverified** label is expected for a custom app without a verified publisher.

   ![SharePoint auth config page with the Connect Account button](/images/toolkits/share_point/composio-connect-account.webp)

   ![Composio connection form with a censored Tenant Name and an empty SharePoint Subsite field](/images/toolkits/share_point/tenant-and-subsite-fields.webp)

   ![Microsoft Pick an account page with the accounts censored](/images/toolkits/shared/1dBnBBEYr17c671yWVLvqnS4k.webp)

   ![Composio page confirming the SharePoint connection](/images/toolkits/share_point/connection-success.webp)

5. Back on the auth config's **Connected Accounts** tab, confirm the account shows **Active**. The **Enabled** label at the top of the page describes the auth config, not the account.

   ![Connected Accounts tab with the SharePoint account showing Active](/images/toolkits/share_point/connected-account-active.webp)

For the general flow, see [custom auth configs](/docs/auth-configuration/custom-auth-configs).

### Scopes

List the specific scopes your tools need instead of `.default`, and keep `offline_access` so Composio can refresh the connection:

- **Read sites, lists, and files:** `https://{{subdomain}}.sharepoint.com/AllSites.Read`
- **Create, edit, and delete items:** `https://{{subdomain}}.sharepoint.com/AllSites.Write`
- **Manage lists and fields:** `https://{{subdomain}}.sharepoint.com/AllSites.Manage`
- **Change permissions and site settings:** `https://{{subdomain}}.sharepoint.com/AllSites.FullControl`

Enter `{{subdomain}}` exactly as shown. Composio replaces it with the **Tenant Name** entered when connecting. Each scope must also be added as a delegated SharePoint permission on the app registration. `AllSites.FullControl` always needs admin consent.

New auth configs are prefilled with `.default`. Microsoft shows a consent prompt for `.default` only when the user hasn't granted your app any SharePoint permission yet. If they have, Microsoft reuses the earlier grant, so permissions you add later are missing. The account still shows **Active**, but tools that need the new permissions fail with a 403. Don't combine `.default` with specific scopes, because Microsoft rejects the request. See Microsoft's [.default scope](https://learn.microsoft.com/en-us/entra/identity-platform/scopes-oidc#the-default-scope) reference.

### Change scopes on an existing auth config

These steps apply to OAuth 2.0 auth configs only. For app-only access (`S2S_OAUTH2`), keep `.default`.

1. In Azure, add any new delegated SharePoint permissions to the app registration, and grant admin consent if they need it.
2. In Composio, update **Scopes** on the auth config. Replace `.default` if it's still there, and keep `offline_access`.
3. Have every affected user reconnect their SharePoint account and accept the new permissions. Existing connections keep their old scopes until then.

### Connection fields

- **Tenant Name** (`subdomain`, required): the part before `.sharepoint.com` in your site URL, such as `contoso` in `contoso.sharepoint.com`. Enter only the name, not a full URL or a tenant GUID.
- **SharePoint Subsite** (`generic_id`): leave it empty for the root site. A bare name such as `marketing` resolves to `/sites/marketing`. For nested subsites or other managed paths, enter the full path, such as `/sites/marketing/archive` or `/teams/engineering`.
- The connection's tenant field (`issuer`) defaults to `common`. To restrict sign-in to one tenant, set it to your **Directory (tenant) ID** from the app's **Overview** page or a verified tenant domain.

### App-only access (certificate)

SharePoint also supports an app-only auth mode (`S2S_OAUTH2`) that uses a certificate instead of a client secret. Upload the certificate under **Certificates & secrets** on the app registration, then enter the tenant ID (`generic_id`, a GUID from **Microsoft Entra ID** > **Overview**), the **Client id**, the RSA private key in PEM format (`private_key`), and the certificate's base64url-encoded SHA-256 thumbprint (`cert_thumbprint`). Connections take the same **Tenant Name** and optional site path. Keep the `.default` scope for this mode, because Microsoft requires it for app-only access.

## Why does my SharePoint `/teams/...` site resolve as `/sites/...`?

If a user's SharePoint site URL is under `/teams/<site>` instead of `/sites/<site>`, do not tell them to pass only `<site>` in the SharePoint Subsite field. A bare subsite value is interpreted as `/sites/<site>` by the toolkit.

Re-initiate or reconnect the SharePoint account and set SharePoint Subsite to the full server-relative path, for example `/teams/<site>`. For per-call overrides, pass `site_name: "/teams/<site>"`.
