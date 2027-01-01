import browser from 'webextension-polyfill';
import { MAIL_API_BASE } from '@shared/constants';
import { sitePermissionPattern } from '@shared/field-suggestions';

const SCRIPT_ID = 'vaultic-approved-sites';
let registration: Promise<void> = Promise.resolve();

function isExactSite(pattern: string): boolean {
  const match = sitePermissionPattern(pattern.slice(0, -2));
  return pattern === match && pattern.startsWith('https://')
    && !pattern.includes('://*') && pattern !== sitePermissionPattern(MAIL_API_BASE);
}

/** Keep the persistent helper limited to HTTPS hosts the user granted explicitly. */
export function syncPageIntegration(newlyGranted: string[] = []): Promise<void> {
  const scripting = browser.scripting;
  if (!scripting?.registerContentScripts) return Promise.resolve();

  const sync = async () => {
    const permissions = await browser.permissions.getAll();
    const matches = (permissions.origins ?? []).filter(isExactSite);
    const scripts = await scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
    if (scripts.length) await scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
    if (!matches.length) return;

    await scripting.registerContentScripts([{
      id: SCRIPT_ID,
      matches,
      js: ['content/index.js'],
      runAt: 'document_idle',
      persistAcrossSessions: true,
    }]);

    // Registration covers future navigations; also initialize the site that's already open.
    const granted = newlyGranted.filter((pattern) => matches.includes(pattern));
    if (granted.length) {
      const tabs = await browser.tabs.query({ url: granted });
      await Promise.allSettled(tabs.flatMap((tab) => tab.id === undefined ? [] : [
        scripting.executeScript({ target: { tabId: tab.id }, files: ['content/index.js'] }),
      ]));
    }
  };

  registration = registration.then(sync).catch((error: unknown) => {
    console.warn('Vaultic could not register its approved-site helper:', error);
  });
  return registration;
}

export function watchPageIntegrationPermissions(): void {
  browser.permissions.onAdded.addListener((permissions) => void syncPageIntegration(permissions.origins));
  browser.permissions.onRemoved.addListener(() => {
    void syncPageIntegration();
    void invalidateFieldPickers();
  });
}

export async function invalidateFieldPickers(): Promise<void> {
  try {
    const tabs = await browser.tabs.query({});
    await Promise.allSettled(tabs.flatMap((tab) => tab.id === undefined ? [] : [
      browser.tabs.sendMessage(tab.id, { type: 'INVALIDATE_FIELD_SUGGESTIONS' }),
    ]));
  } catch {
    // The browser may already be shutting down.
  }
}
