import browser from 'webextension-polyfill';
import { normalizeOrigin } from './accounts';

export async function activeHttpsOrigin(): Promise<string | null> {
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    return tab?.url ? normalizeOrigin(tab.url) : null;
  } catch {
    return null;
  }
}
