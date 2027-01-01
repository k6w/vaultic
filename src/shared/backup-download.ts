import browser from 'webextension-polyfill';

export async function downloadEncryptedBackup(content: string, filename: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  try {
    const id = await browser.downloads.download({ url, filename });
    await new Promise<void>((resolve, reject) => {
      const finish = (state: string) => {
        if (state !== 'complete' && state !== 'interrupted') return;
        cleanup();
        if (state === 'complete') resolve();
        else reject(new Error('Backup download was interrupted.'));
      };
      const changed = (event: browser.Downloads.OnChangedDownloadDeltaType) => {
        if (event.id === id && event.state?.current) finish(event.state.current);
      };
      const timeout = window.setTimeout(() => {
        cleanup();
        reject(new Error('Could not confirm the backup download.'));
      }, 60_000);

      function cleanup() {
        window.clearTimeout(timeout);
        browser.downloads.onChanged.removeListener(changed);
      }

      browser.downloads.onChanged.addListener(changed);
      // A small local download can finish before the listener is attached.
      void browser.downloads.search({ id }).then(([download]) => {
        if (download) finish(download.state);
      }, (error) => {
        cleanup();
        reject(error);
      });
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
