import { useEffect, useState } from 'react';
import browser from 'webextension-polyfill';
import { sitePermissionPattern } from '@shared/field-suggestions';
import { Button } from '@shared/ui';

export default function SiteAccessButton({ origin }: { origin: string }) {
  const pattern = sitePermissionPattern(origin);
  const [granted, setGranted] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      if (!pattern) return;
      const allowed = await browser.permissions.contains({ origins: [pattern] }).catch(() => false);
      if (active) {
        setGranted(allowed);
        setLoaded(true);
      }
    };
    void refresh();
    browser.permissions.onAdded.addListener(refresh);
    browser.permissions.onRemoved.addListener(refresh);
    return () => {
      active = false;
      browser.permissions.onAdded.removeListener(refresh);
      browser.permissions.onRemoved.removeListener(refresh);
    };
  }, [pattern]);

  if (!pattern || !loaded) return null;
  if (granted) return <span className="shrink-0 text-xs text-text-muted">In-page enabled</span>;

  return (
    <div className="shrink-0">
      <Button
        size="sm"
        variant="secondary"
        aria-label={'Allow in-page suggestions on ' + origin}
        onClick={() => {
          setError(false);
          void browser.permissions.request({ origins: [pattern] }).then(
            (allowed) => { setGranted(allowed); setError(!allowed); },
            () => setError(true)
          );
        }}
      >
        Allow on site
      </Button>
      {error && <span role="status" className="block text-xs text-text-muted">Access wasn’t granted</span>}
    </div>
  );
}
