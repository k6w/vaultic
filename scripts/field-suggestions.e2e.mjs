import { strict as assert } from 'node:assert';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { TOTP } from 'otpauth';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = await mkdtemp(join(root, 'dist', 'field-suggestions-test-'));
const extensionPath = join(dir, 'extension');
const site = 'https://login.example.test';
const sibling = 'https://sibling.example.test';
const denied = 'https://unapproved.example.test';
const password = 'Vaultic test fixture only! 2027';
const githubSecret = 'JBSWY3DPEHPK3PXP';
const otherSecret = 'MFRGGZDFMZTWQ2LK';

await cp(join(root, 'dist', 'chrome'), extensionPath, { recursive: true });
const manifestPath = join(extensionPath, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
// Isolate this browser's explicitly granted test sites. Production permissions are untouched.
manifest.host_permissions.push(site + '/*', sibling + '/*');
await writeFile(manifestPath, JSON.stringify(manifest));

let browser;
try {
  browser = await chromium.launchPersistentContext(join(dir, 'profile'), {
    channel: 'chromium',
    headless: true,
    viewport: { width: 900, height: 840 },
    reducedMotion: 'reduce',
    args: ['--disable-extensions-except=' + extensionPath, '--load-extension=' + extensionPath],
  });
  browser.setDefaultTimeout(13_000);
  const worker = browser.serviceWorkers()[0] ?? await browser.waitForEvent('serviceworker');
  const app = 'chrome-extension://' + new URL(worker.url()).host;
  const manager = await browser.newPage();
  const errors = [];
  manager.on('pageerror', (error) => errors.push(error.message));
  await manager.goto(app + '/sidepanel/index.html');
  await manager.getByLabel('Master password', { exact: true }).fill(password);
  await manager.getByLabel('Confirm password', { exact: true }).fill(password);
  await manager.getByRole('button', { name: 'Create vault', exact: true }).click();
  await manager.getByRole('heading', { name: 'Authenticator' }).waitFor();

  const send = (message) => manager.evaluate((payload) => chrome.runtime.sendMessage(payload), message);
  const account = (id, label, secret, origins) => ({
    id, issuer: 'GitHub', label, secret, origins, algorithm: 'SHA1', digits: 6, period: 30,
    createdAt: Date.now(), updatedAt: Date.now(),
  });
  for (const data of [
    account('github-work', 'work@inbox.example.test', githubSecret, [site, denied]),
    account('github-personal', 'personal@example.test', otherSecret, [site]),
  ]) {
    assert.equal((await send({ type: 'ADD_ACCOUNT', account: data })).success, true);
  }

  await worker.evaluate(() => {
    const original = globalThis.fetch;
    const collection = (rows) => Response.json({ 'hydra:member': rows, 'hydra:totalItems': rows.length });
    let requests = 0;
    globalThis.fixtureFieldMailRequests = () => requests;
    globalThis.fetch = async (input, options) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.origin !== 'https://api.mail.tm') return original(input, options);
      if (url.pathname === '/accounts') {
        const { address } = JSON.parse(options.body);
        return Response.json({ id: address.split('@')[0], address });
      }
      if (url.pathname === '/token') {
        return Response.json({ token: JSON.parse(options.body).address.split('@')[0] });
      }
      const auth = options?.headers?.Authorization;
      const owner = auth?.endsWith('personal') ? 'personal' : 'work';
      const letter = (id, subject, from, to = owner, age = 45_000) => ({
        id, subject, intro: '', from: { name: 'Fixture', address: from },
        to: [{ name: '', address: to + '@inbox.example.test' }],
        createdAt: new Date(Date.now() - age).toISOString(),
      });
      if (url.pathname === '/messages') {
        requests++;
        if (globalThis.fixtureHoldMail) return collection([]);
        if (owner === 'personal') return collection([
          letter('personal', 'Your verification code is 444444.', 'signin@mailer.example.test'),
        ]);
        return collection([
          letter('preview', 'Your verification code is 428615.', 'signin@mailer.example.test'),
          letter('body', 'Your verification code', 'signin@mailer.example.test', 'work', 60_000),
          letter('wrong-sender', 'Your verification code is 111111.', 'signin@other.example.test'),
          letter('wrong-recipient', 'Your verification code is 222222.', 'signin@mailer.example.test', 'someone-else'),
          letter('expired', 'Your verification code is 333333.', 'signin@mailer.example.test', 'work', 20 * 60_000),
        ]);
      }
      if (url.pathname === '/messages/body') {
        return Response.json({ ...letter('body', 'Your verification code', 'signin@mailer.example.test', 'work', 60_000),
          text: '', html: ['<p>Your code is <strong>816543</strong>.</p>'] });
      }
      return new Response(null, { status: 404 });
    };
  });

  for (const id of ['work', 'personal']) {
    assert.ok((await send({ type: 'MAIL_CREATE_ACCOUNT', address: id + '@inbox.example.test', password })).account);
  }
  await manager.reload();
  await manager.getByRole('navigation', { name: 'Vaultic sections' }).getByRole('button', { name: 'Inbox', exact: true }).click();
  await manager.getByRole('button', { name: 'Linked sites for work@inbox.example.test', exact: true }).click();
  const linkDialog = manager.getByRole('dialog', { name: 'Inbox linked sites' });
  await linkDialog.getByRole('textbox', { name: 'Inbox HTTPS site' }).fill(site);
  await linkDialog.getByRole('textbox', { name: 'Verification email sender domain' }).fill('mailer.example.test');
  await linkDialog.getByRole('button', { name: 'Link inbox' }).click();
  await linkDialog.getByText('From @mailer.example.test', { exact: true }).waitFor();
  await linkDialog.getByText('In-page enabled', { exact: true }).waitFor();
  await linkDialog.getByRole('button', { name: 'Close' }).click();
  await linkDialog.waitFor({ state: 'detached' });
  assert.equal((await send({ type: 'SET_INBOX_SITE', accountId: 'personal', origin: site, senderDomain: 'mailer.example.test', linked: true })).success, true);

  const markup = (path) => {
    const address = path === '/wrong-recipient' ? 'unknown@inbox.example.test' : 'work@inbox.example.test';
    const split = path === '/split';
    const cross = path === '/cross-origin';
    const noRecipient = path === '/picker';
    const payment = path === '/payment';
    const inputs = split ? Array.from({ length: 6 }, (_, index) =>
      '<input class="digit" type="tel" inputmode="numeric" name="otp-' + index + '" maxlength="1">'
    ).join('') : payment ? '<input autocomplete="cc-number"><input id="otp" aria-label="Security code" autocomplete="cc-csc" maxlength="4">'
      : '<input id="otp" aria-label="Verification code" autocomplete="one-time-code" maxlength="8">';
    return '<!doctype html><meta charset="utf-8"><title>Vaultic fixture</title>'
      + '<div style="height:300px"></div><input id="search" placeholder="Search products">'
      + '<form ' + (cross ? 'action="https://other.example.test/receive"' : '') + '>'
      + (noRecipient ? '' : '<input type="email" name="email" autocomplete="email" value="' + address + '">')
      + '<fieldset><legend>Verification code</legend>' + inputs + '</fieldset><button type="submit">Continue</button></form>';
  };
  await browser.route('https://*.example.test/**', (route) => {
    const url = new URL(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: markup(url.pathname) });
  });

  const page = await browser.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    window.fixtureSubmits = 0;
    document.addEventListener('submit', (event) => {
      event.preventDefault();
      window.fixtureSubmits++;
    }, true);
  });
  const cdp = await browser.newCDPSession(page);
  await cdp.send('DOM.enable');

  async function picker() {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-vaultic-field-picker]' });
    if (!nodeId) return [];
    const { node } = await cdp.send('DOM.describeNode', { nodeId, pierce: true, depth: 1 });
    const shadow = node.shadowRoots?.[0];
    if (!shadow) return [];
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: shadow.nodeId, selector: 'button' });
    return Promise.all(nodeIds.map(async (id) => {
      const { outerHTML } = await cdp.send('DOM.getOuterHTML', { nodeId: id });
      return { id, outerHTML };
    }));
  }

  async function waitForOptions(count) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const options = await picker();
      if (options.length === count) return options;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.fail('Unexpected picker options: ' + JSON.stringify(await picker()));
  }

  async function choose(index, expectedChoices) {
    const options = await waitForOptions(expectedChoices);
    const { model } = await cdp.send('DOM.getBoxModel', { nodeId: options[index].id });
    const [x0, y0, , , x1, y1] = model.border;
    await page.mouse.click((x0 + x1) / 2, (y0 + y1) / 2);
  }

  async function assertNoPicker(selector) {
    await page.locator(selector).click();
    await new Promise((resolve) => setTimeout(resolve, 450));
    assert.equal(await page.locator('[data-vaultic-field-picker]').count(), 0);
  }

  await page.goto(site + '/sign-in');
  await page.bringToFront();
  await assertNoPicker('#search');
  await page.locator('#otp').click();
  const options = await waitForOptions(4);
  assert.match(options[0].outerHTML, /Use GitHub code.*work@inbox\.example\.test/);
  assert.match(options[1].outerHTML, /personal@example\.test/);
  assert.match(options[2].outerHTML, /Use email code.*work@inbox\.example\.test/);
  assert.match(options[3].outerHTML, /Use email code.*mailer\.example\.test/);
  for (const option of options) assert.doesNotMatch(option.outerHTML, /428615|816543|111111|222222|333333|444444|JBSWY3/);
  assert.equal(await page.locator('#otp').inputValue(), '');
  assert.equal(await page.locator('[data-vaultic-field-picker]').evaluate((host) => host.shadowRoot), null);
  const fieldBounds = await page.locator('#otp').boundingBox();
  const { model: firstOption } = await cdp.send('DOM.getBoxModel', { nodeId: options[0].id });
  assert.ok(firstOption.border[1] < fieldBounds.y);
  const { object } = await cdp.send('DOM.resolveNode', { nodeId: options[0].id });
  await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: 'function () { this.click(); }' });
  assert.equal(await page.locator('#otp').inputValue(), '');
  await choose(2, 4);
  await page.waitForFunction(() => document.getElementById('otp').value === '428615');
  assert.equal(await page.evaluate(() => window.fixtureSubmits), 0);
  console.log('Matched the recipient and sender, showed both kinds of code, and filled only the selected email code.');

  await page.goto(site + '/wrong-recipient');
  await page.locator('#otp').click();
  const unmatched = await waitForOptions(2);
  assert.ok(unmatched.every((option) => /Use GitHub code/.test(option.outerHTML)));
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.getElementById('otp').value.length === 6);
  assert.ok(new TOTP({ secret: githubSecret, period: 30 }).validate({
    token: await page.locator('#otp').inputValue(), window: 1,
  }) !== null);
  assert.equal(await page.evaluate(() => window.fixtureSubmits), 0);

  await page.goto(site + '/picker');
  await page.locator('#otp').click();
  const ambiguous = await waitForOptions(5);
  assert.ok(ambiguous.some((option) => /Use email code.*personal@inbox\.example\.test/.test(option.outerHTML)));
  assert.equal(await page.locator('#otp').inputValue(), '');
  await page.keyboard.press('Escape');
  await page.locator('[data-vaultic-field-picker]').waitFor({ state: 'detached' });
  console.log('Keyboard selection worked, a mismatched recipient got no email codes, and ambiguous inboxes required a choice.');

  await page.goto(site + '/split');
  await page.locator('.digit').first().click();
  await choose(3, 4);
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.digit'), (field) => field.value).join('') === '816543');
  assert.equal(await page.evaluate(() => window.fixtureSubmits), 0);
  await page.goto(site + '/payment');
  await assertNoPicker('#otp');
  await page.goto(site + '/cross-origin');
  await assertNoPicker('#otp');
  await page.goto(sibling + '/sign-in');
  await assertNoPicker('#otp');
  await page.goto(denied + '/sign-in');
  await assertNoPicker('#otp');
  console.log('Filled split boxes and ignored payment, cross-origin, unlinked, and unapproved fields.');

  // A verification email often arrives after the site's field is already focused.
  assert.equal((await send({
    type: 'SET_INBOX_SITE', accountId: 'work', origin: sibling, senderDomain: 'mailer.example.test', linked: true,
  })).success, true);
  const initialRequests = await worker.evaluate(() => {
    globalThis.fixtureHoldMail = true;
    return globalThis.fixtureFieldMailRequests();
  });
  await page.goto(sibling + '/sign-in');
  await page.locator('#otp').click();
  for (let attempt = 0; attempt < 30 && await worker.evaluate(() => globalThis.fixtureFieldMailRequests()) === initialRequests; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(await worker.evaluate(() => globalThis.fixtureFieldMailRequests()) > initialRequests);
  assert.equal(await page.locator('[data-vaultic-field-picker]').count(), 0);
  await worker.evaluate(() => { globalThis.fixtureHoldMail = false; });
  await page.locator('[data-vaultic-field-picker]').waitFor({ timeout: 12_000 });
  await waitForOptions(2);
  assert.equal(await page.locator('#otp').inputValue(), '');
  console.log('A code arriving after focus appeared without refocusing or filling automatically.');

  await page.goto(site + '/sign-in');
  await page.locator('#otp').click();
  await waitForOptions(4);
  await send({ type: 'LOCK' });
  await page.locator('[data-vaultic-field-picker]').waitFor({ state: 'detached' });
  await page.locator('#search').click();
  await assertNoPicker('#otp');
  assert.equal(await page.locator('#otp').inputValue(), '');
  assert.deepEqual(errors, []);
  console.log('Locking dismissed the picker and blocked new suggestions.');
} finally {
  await browser?.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
