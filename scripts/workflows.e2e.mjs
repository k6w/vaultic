import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOTP } from 'otpauth';

const root = fileURLToPath(new URL('../', import.meta.url));
const extensionPath = resolve(root, 'dist/chrome');
const scratch = await mkdtemp(join(root, 'dist', 'workflow-test-'));
const password = 'Vaultic test fixture only! 2027';
const githubSecret = 'JBSWY3DPEHPK3PXP';
const otherSecret = 'MFRGGZDFMZTWQ2LK';

let context;
try {
  context = await chromium.launchPersistentContext(join(scratch, 'profile'), {
    channel: 'chromium',
    headless: true,
    downloadsPath: join(scratch, 'downloads'),
    acceptDownloads: true,
    colorScheme: 'dark',
    viewport: { width: 850, height: 760 },
    reducedMotion: 'reduce',
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  context.setDefaultTimeout(15_000);
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const { host } = new URL(worker.url());
  const base = `chrome-extension://${host}`;
  const errors = [];
  context.on('page', (page) => page.on('pageerror', (error) => errors.push(error.message)));

  // This fixture replaces only the mail provider's transport. Extension storage,
  // message handling, account creation and rendering still run normally.
  await worker.evaluate(() => {
    const originalFetch = globalThis.fetch;
    const items = [
      { id: 'preview', subject: 'Your verification code is 053 811', intro: 'Use it to sign in.' },
      { id: 'body', subject: 'Your sign-in code', intro: 'Finish signing in below.' },
      { id: 'invoice', subject: 'Invoice 690610', intro: 'Receipt 865723' },
    ].map((item) => ({
      ...item, accountId: 'fixture-inbox', msgid: item.id, seen: false, isDeleted: false,
      from: { name: 'Example Service', address: 'signin@example.test' },
      to: [{ name: '', address: 'workflows@inbox.example.test' }],
      createdAt: new Date().toISOString(), hasAttachments: false,
    }));
    globalThis.fetch = async (input, options) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.origin !== 'https://api.mail.tm') return originalFetch(input, options);
      const collection = (rows) => Response.json({ 'hydra:member': rows, 'hydra:totalItems': rows.length });
      if (url.pathname === '/domains') return collection([{ id: 'fixture-domain', domain: 'inbox.example.test', isActive: true }]);
      if (url.pathname === '/accounts') return Response.json({ id: 'fixture-inbox', address: JSON.parse(options.body).address });
      if (url.pathname === '/token') return Response.json({ token: 'fixture-token' });
      if (url.pathname === '/messages') return collection(items);
      if (url.pathname === '/messages/body') {
        return Response.json({
          ...items[1], text: '', html: ['<div>Your sign-in code is <strong>349810</strong>.</div>'], attachments: [],
        });
      }
      return new Response(null, { status: 404 });
    };
  });

  const manager = await context.newPage();
  const tab = (name) => manager.getByRole('navigation', { name: 'Vaultic sections' }).getByRole('button', { name, exact: true });
  const action = (issuer) => manager.getByRole('button', { name: `Actions for ${issuer}`, exact: true });
  const vault = () => manager.evaluate(async () => (await chrome.runtime.sendMessage({ type: 'GET_VAULT' })).vault);

  await manager.goto(`${base}/sidepanel/index.html`);
  await manager.getByLabel('Master password', { exact: true }).fill(password);
  await manager.getByLabel('Confirm password', { exact: true }).fill(password);
  await manager.getByRole('button', { name: 'Create vault', exact: true }).click();
  await manager.getByRole('heading', { name: 'Authenticator' }).waitFor();

  async function add(issuer, label, secret, tag) {
    await manager.getByRole('button', { name: 'Add account', exact: true }).first().click();
    const modal = manager.getByRole('dialog', { name: 'Add account' });
    await modal.getByPlaceholder('e.g. I65VU7K5ZQL7WB4E').fill(secret);
    await modal.getByPlaceholder('GitHub').fill(issuer);
    await modal.getByPlaceholder('you@example.com').fill(label);
    if (tag) {
      await modal.getByPlaceholder('work, personal…').fill(tag);
      await modal.getByPlaceholder('work, personal…').press('Enter');
    }
    await modal.getByRole('button', { name: 'Add account', exact: true }).click();
    await manager.getByText(label, { exact: true }).waitFor();
  }

  await add('GitHub', 'studio@example.test', githubSecret, 'work');
  await add('GitHub legacy', 'old@example.test', githubSecret);
  await add('Linear', 'design@example.test', otherSecret);
  await manager.getByText('Your vault needs its first backup.').waitFor();
  console.log('Created accounts and saw the backup reminder.');

  await manager.getByRole('button', { name: 'Review duplicates' }).click();
  const duplicateReview = manager.getByRole('dialog', { name: 'Review duplicates' });
  await duplicateReview.getByText('studio@example.test', { exact: true }).waitFor();
  await duplicateReview.getByText('old@example.test', { exact: true }).waitFor();
  await duplicateReview.getByRole('button', { name: 'Review deletion' }).last().click();
  const confirm = manager.getByRole('dialog', { name: 'Confirm duplicate deletion' });
  assert.equal((await vault()).accounts.length, 3);
  assert.match(await confirm.getByText('old@example.test').locator('..').innerText(), /Selected for deletion/);
  await confirm.getByRole('button', { name: 'Back' }).click();
  assert.equal((await vault()).accounts.length, 3);
  await duplicateReview.getByRole('button', { name: 'Review deletion' }).last().click();
  await confirm.getByRole('button', { name: 'Delete selected account' }).click();
  await duplicateReview.getByText('No duplicates to review.').waitFor();
  await duplicateReview.getByRole('button', { name: 'Close' }).click();
  await duplicateReview.waitFor({ state: 'detached' });
  assert.deepEqual((await vault()).accounts.map((entry) => entry.issuer), ['GitHub', 'Linear']);
  console.log('Compared duplicates, cancelled once, then deleted only the selected account.');

  await action('GitHub').click();
  await manager.getByRole('button', { name: 'Pin account' }).click();
  await action('GitHub').click();
  await manager.getByRole('button', { name: 'Linked sites' }).click();
  const links = manager.getByRole('dialog', { name: 'Linked sites' });
  await links.getByRole('textbox', { name: 'HTTPS site' }).fill('http://login.example.test');
  await links.getByRole('button', { name: 'Link', exact: true }).click();
  await links.getByRole('alert').getByText('Enter an HTTPS site.').waitFor();
  await links.getByRole('textbox', { name: 'HTTPS site' }).fill('https://login.example.test/path');
  await links.getByRole('button', { name: 'Link', exact: true }).click();
  await links.getByRole('button', { name: 'Unlink https://login.example.test' }).waitFor();
  assert.deepEqual((await vault()).accounts[0].origins, ['https://login.example.test']);
  await links.getByRole('button', { name: 'Close' }).click();
  await links.waitFor({ state: 'detached' });

  await manager.getByRole('searchbox').fill('work');
  await manager.getByRole('button', { name: 'Pinned', exact: true }).click();
  await manager.getByRole('button', { name: 'Saved views' }).click();
  const views = manager.getByRole('dialog', { name: 'Saved views' });
  await views.getByRole('textbox', { name: 'View name' }).fill('Pinned work');
  assert.equal(await views.getByRole('checkbox', { name: 'Pinned only' }).isChecked(), true);
  await views.getByRole('button', { name: 'Save view' }).click();
  await views.waitFor({ state: 'detached' });
  await manager.reload();
  await tab('Codes').waitFor();
  await tab('Inbox').click();
  await manager.getByRole('button', { name: 'Command palette (Ctrl/Command K)' }).click();
  await manager.getByText('Open view: Pinned work', { exact: true }).click();
  await manager.getByRole('searchbox').waitFor();
  assert.equal(await manager.getByRole('searchbox').inputValue(), 'work');
  await action('GitHub').waitFor();
  assert.equal(await action('Linear').count(), 0);
  console.log('Linked an HTTPS origin and reopened a persisted saved view from the command palette.');

  const popup = await context.newPage();
  // Simulate browser-provided activeTab metadata for the extension's popup.
  await popup.addInitScript(() => {
    const query = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = (options, ...args) => options.active && options.currentWindow
      ? (typeof args[0] === 'function'
        ? args[0]([{ url: 'https://login.example.test/sign-in' }])
        : Promise.resolve([{ url: 'https://login.example.test/sign-in' }]))
      : query(options, ...args);
  });
  await popup.goto(`${base}/popup/index.html`);
  await popup.bringToFront();
  const popupSearch = popup.getByRole('searchbox');
  await popupSearch.fill('github');
  await popup.getByRole('button', { name: /^Copy GitHub code:/ }).waitFor();
  await popup.evaluate(() => navigator.clipboard.writeText('unchanged-until-rollover'));
  const now = Date.now();
  const boundary = (Math.floor(now / 30_000) + 1) * 30_000;
  const offset = boundary - 2300 - now;
  const setOffset = (milliseconds) => {
    globalThis.vaulticActualNow ??= Date.now.bind(Date);
    Date.now = () => globalThis.vaulticActualNow() + milliseconds;
  };
  await worker.evaluate(setOffset, offset);
  await popup.evaluate(setOffset, offset);
  await popupSearch.press('Enter');
  await popup.getByText(/Copying in \ds/).waitFor();
  assert.equal(await popup.evaluate(() => navigator.clipboard.readText()), 'unchanged-until-rollover');
  await popup.getByText('Code copied', { exact: true }).waitFor();
  const expected = new TOTP({ secret: githubSecret, period: 30 }).generate({ timestamp: boundary + 100 });
  assert.equal(await popup.evaluate(() => navigator.clipboard.readText()), expected);
  await worker.evaluate(setOffset, 0);
  await popup.evaluate(setOffset, 0);
  await popup.getByRole('button', { name: 'Command palette (Ctrl/Command K)' }).click();
  await popup.getByText('Unlink GitHub', { exact: true }).waitFor();
  await popup.getByText('Unlink GitHub', { exact: true }).click();
  await popup.getByText('Site unlinked', { exact: true }).waitFor();
  assert.deepEqual((await vault()).accounts[0].origins, []);
  await popupSearch.clear();
  await popup.getByRole('button', { name: 'Command palette (Ctrl/Command K)' }).click();
  await popup.getByText('Link Linear', { exact: true }).click();
  await popup.getByText('Site linked', { exact: true }).waitFor();
  await popup.getByRole('button', { name: /^Copy / }).first().getAttribute('aria-label').then((label) => {
    assert.match(label, /^Copy Linear code:/);
  });
  console.log('Waited for a fresh code and verified linking promotes the right account ahead of pinned accounts.');

  await manager.bringToFront();
  await tab('Inbox').click();
  await manager.getByRole('button', { name: 'New inbox' }).click();
  const inboxForm = manager.getByRole('dialog');
  await inboxForm.getByPlaceholder('username').fill('workflows');
  await inboxForm.getByRole('button', { name: 'Create Account', exact: true }).click();
  await inboxForm.getByRole('button', { name: 'Done' }).click();
  await manager.getByText('workflows@inbox.example.test', { exact: true }).click();
  await manager.getByRole('button', { name: 'Copy verification code 053811', exact: true }).waitFor();
  await manager.getByRole('button', { name: 'Copy verification code 349810', exact: true }).click();
  assert.equal(await manager.evaluate(() => navigator.clipboard.readText()), '349810');
  assert.equal(await manager.getByRole('button', { name: /Copy verification code (690610|865723)/ }).count(), 0);
  console.log('Copied preview and message-body codes from the inbox without opening a message.');

  await tab('Backups').click();
  await manager.getByRole('button', { name: 'Export encrypted', exact: true }).click();
  const backupDialog = manager.getByRole('dialog', { name: 'Encrypt your backup' });
  await backupDialog.getByPlaceholder('At least 8 characters').fill(password);
  await backupDialog.getByPlaceholder('Re-enter password').fill(password);
  const [download] = await Promise.all([
    manager.waitForEvent('download'),
    backupDialog.getByRole('button', { name: 'Download backup' }).click(),
  ]);
  const backupBytes = await readFile(await download.path());
  const backup = JSON.parse(backupBytes.toString('utf8'));
  assert.equal(backup.kind, 'encrypted-backup');
  assert.equal(typeof backup.vault.ciphertext, 'string');
  await manager.getByText(/Encrypted backup downloaded/).waitFor();
  const saved = await manager.evaluate(async () => (await chrome.downloads.search({})).map(({ filename, state }) => ({ filename, state })));
  assert.equal(saved[0]?.state, 'complete');
  await tab('Codes').click();
  await action('GitHub').waitFor();
  assert.equal(await manager.getByRole('button', { name: 'Back up', exact: true }).count(), 0);

  await manager.getByRole('button', { name: 'Saved views' }).click();
  await views.getByRole('button', { name: 'Edit view Pinned work' }).click();
  await views.getByRole('button', { name: 'Delete view' }).click();
  await views.getByRole('button', { name: 'Edit view Pinned work' }).waitFor({ state: 'detached' });
  await views.getByRole('button', { name: 'Close' }).click();
  await tab('Backups').click();

  async function reviewBackup() {
    await manager.locator('input[accept^=".vaultic"]').setInputFiles({
      name: 'verified.vaultic', mimeType: 'application/json', buffer: backupBytes,
    });
    const restoreDialog = manager.getByRole('dialog');
    await restoreDialog.locator('input[type="password"]').fill(password);
    await restoreDialog.getByRole('button', { name: 'Unlock', exact: true }).click();
    await manager.getByRole('heading', { name: 'Review import' }).waitFor();
  }

  await reviewBackup();
  assert.equal((await vault()).savedViews.length, 0);
  await manager.getByRole('button', { name: 'Cancel', exact: true }).click();
  assert.equal((await vault()).savedViews.length, 0);
  await reviewBackup();
  await manager.getByRole('button', { name: 'Restore backup', exact: true }).click();
  await manager.getByText('Backup restored', { exact: true }).waitFor();
  assert.equal((await vault()).savedViews[0]?.name, 'Pinned work');
  assert.equal((await vault()).accounts.length, 2);
  await tab('Codes').click();
  await manager.getByRole('searchbox').clear();
  await manager.getByRole('button', { name: 'All', exact: true }).click();
  await add('Cloud', 'cloud@example.test', 'ONSWG4TFOQXG2YLO');
  await manager.getByText('Accounts changed since your last backup.').waitFor();
  await manager.reload();
  await manager.getByText('Accounts changed since your last backup.').waitFor();
  console.log('Downloaded and restored an encrypted backup with a saved view, and verified a later change reopens the reminder after reload.');

  assert.deepEqual(errors, []);
  console.log('All six Vaultic workflows passed in Chromium.');
} finally {
  await context?.close();
  await rm(scratch, { recursive: true, force: true });
}
