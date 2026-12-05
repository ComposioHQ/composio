'use client';

import Script from 'next/script';
import { REO_CLIENT_ID, REO_SCRIPT_URL } from '@/lib/reo-tracking';

type ReoGlobal = {
  init: (options: { clientID: string; enableThirdPartyTracking?: boolean }) => void;
};

declare global {
  interface Window {
    Reo?: ReoGlobal;
  }
}

/**
 * Reo's "Website and Docs" snippet, loaded through next/script instead of an
 * inline script: same deferred reo.js and same `Reo.init` options. Reo tracks
 * pageviews and copies, including `navigator.clipboard.writeText` from the
 * code-block and package-install copy buttons. `onLoad` runs once per page
 * load, so client-side navigation doesn't call `Reo.init` again.
 *
 * `enableThirdPartyTracking: true` is the setting from Reo's setup guide. In
 * reo.js 1.3.0 it also loads a script from cdn.sitelytics.tech and sends a
 * credentialed request to a.usbrowserspeed.com. Set it to `false` to keep Reo
 * first-party only.
 */
export function ReoTracking() {
  return (
    <Script
      id="reo-tracking"
      src={REO_SCRIPT_URL}
      strategy="afterInteractive"
      onLoad={() => window.Reo?.init({ clientID: REO_CLIENT_ID, enableThirdPartyTracking: true })}
    />
  );
}
