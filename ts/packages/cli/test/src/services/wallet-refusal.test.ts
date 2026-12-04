import { describe, expect, it } from 'vitest';
import { Option } from 'effect';
import { walletDashboardUrl } from 'src/services/wallet-refusal';

describe('walletDashboardUrl', () => {
  it('[Given] a workspace name [Then] it is one encoded path segment on the dashboard', () => {
    expect(walletDashboardUrl('https://dash.example/app/', 'A b/c?d', 'add-funds')).toEqual(
      Option.some('https://dash.example/app/A%20b%2Fc%3Fd/~/connect/team/budget?add-funds=true')
    );
  });

  it.each(['not a url', 'ftp://dash.example', 'https://u:p@dash.example', 'https://d.example?x=1'])(
    '[Given] the dashboard URL %s [Then] there is no link',
    webURL => {
      expect(Option.isNone(walletDashboardUrl(webURL, 'Acme', 'billing'))).toBe(true);
    }
  );
});
