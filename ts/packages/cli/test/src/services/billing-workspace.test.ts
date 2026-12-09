import { describe, expect, it } from 'bun:test';
import { billingDashboardUrl } from 'src/services/billing-workspace';

describe('billingDashboardUrl', () => {
  it('[Given] a workspace name [Then] it is one encoded path segment on the dashboard', () => {
    expect(billingDashboardUrl('https://dash.example/app/', 'A b/c?d', 'addFunds')).toEqual(
      'https://dash.example/app/A%20b%2Fc%3Fd/~/connect/team/budget?add-funds=true'
    );
  });

  it.each(['not a url', 'ftp://dash.example', 'https://u:p@dash.example', 'https://d.example?x=1'])(
    '[Given] the dashboard URL %s [Then] there is no link',
    webURL => {
      expect(billingDashboardUrl(webURL, 'Acme', 'billing')).toBeUndefined();
    }
  );
});
