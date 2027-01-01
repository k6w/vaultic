<img src="public/icons/icon-128.png" width="48" height="48" alt="">

# Vaultic

An authenticator and temporary email inbox for Chrome and Firefox, backed by an encrypted local vault. Click a code to copy it, or pick one beside a verification field on a site you’ve linked.

[Showcase](#showcase) · [Install](#install) · [Use Vaultic](#use-vaultic) · [Privacy](#privacy) · [Development](#development)

![The Vaultic manager in dark mode with pinned accounts, folder filters, tags, and time remaining on each code](docs/screenshots/01-manager.png)

## Showcase

| Toolbar popup | Browser sidebar |
| :---: | :---: |
| <img src="docs/screenshots/02-popup.png" width="256" alt="Toolbar popup with searchable accounts and click-to-copy codes"> | <img src="docs/screenshots/03-side-panel.png" width="234" alt="Narrow browser sidebar with tabs for Codes, Inbox, Backups, and Settings"> |

### Verification field picker

![Vaultic offering a GitHub authenticator code and an email code above the verification field on a demo sign-in page](docs/screenshots/04-field-picker.png)

| Authenticator site link | Inbox site and sender |
| :--- | :--- |
| ![Linked sites dialog showing an approved HTTPS origin for one authenticator account](docs/screenshots/09-linked-sites.png) | ![Inbox linked sites dialog showing a sign-in origin and its verification email sender domain](docs/screenshots/16-inbox-linked-sites.png) |

### Temporary inbox

| Inbox with code shortcuts | Open message |
| :--- | :--- |
| ![Temporary email inbox with copyable codes on two messages](docs/screenshots/05-inbox.png) | ![Open verification email with the sender, message body, and a copyable code](docs/screenshots/06-email.png) |

### Account management

| Add an authenticator | Review duplicates |
| :--- | :--- |
| ![New account form with fields for the secret key, service, email, folder, and tags](docs/screenshots/15-add-account.png) | ![Duplicate review comparing two GitHub entries and letting the user choose a deletion](docs/screenshots/10-duplicate-review.png) |

| Saved views | Command palette |
| :--- | :--- |
| ![Saved view editor with a search query, folder, and pinned-only filter](docs/screenshots/07-saved-views.png) | ![Command palette showing two saved views that can be opened from the keyboard](docs/screenshots/08-command-palette.png) |

### Vault and settings

| Backups | Settings in light mode |
| :--- | :--- |
| ![Backup page with a change reminder, encrypted export, and file import](docs/screenshots/11-backups.png) | ![Light theme settings with appearance, site access, and verification suggestions](docs/screenshots/12-settings-light.png) |

| Create a vault | Unlock a vault |
| :---: | :---: |
| <img src="docs/screenshots/13-create-vault.png" width="256" alt="First-run screen with master password and confirmation fields"> | <img src="docs/screenshots/14-unlock.png" width="256" alt="Locked popup with its master password field"> |

The screenshots use demo accounts, a simulated inbox, and a sample sign-in page.

## Install

Download and extract the prebuilt ZIP for your browser.

| Browser | Download | Install |
| --- | --- | --- |
| Chrome | [Chrome ZIP](https://github.com/k6w/vaultic/releases/latest/download/vaultic-chrome.zip) | Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select the extracted folder. |
| Firefox | [Firefox ZIP](https://github.com/k6w/vaultic/releases/latest/download/vaultic-firefox.zip) | Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `manifest.json` in the extracted folder. Firefox removes temporary add-ons when it restarts. |

Open the toolbar icon and create a master password. Use **Open manager** for the full vault and inbox.

### Build from source

Use Node.js 22.12 or later and npm.

```sh
git clone https://github.com/k6w/vaultic.git
cd vaultic
npm ci
npm run build:all
```

Follow the install steps above using `dist/chrome` or `dist/firefox` as the extracted folder.

## Use Vaultic

- **Add accounts.** Scan a setup QR code or paste a secret key or `otpauth://` URI. Organize accounts with pins, folders, and tags. Save filters as views or review matching entries before deleting them.
- **Copy or fill a code.** Click a code to copy it. If it’s about to expire, Vaultic waits for the next one. To fill a verification field, link the exact HTTPS site to an authenticator account and grant browser access for that site. Focus the field and select a code. You submit the form yourself.
- **Receive email codes.** Create a temporary address in **Inbox**. Copy codes from the list or open the message. For in-page suggestions, link the sign-in site to the inbox. Enter the sender’s email domain if it differs from the site hostname. Vaultic also checks the email address when the page provides one.
- **Back up and restore.** Export a password-protected `.vaultic` file from **Backups**. Review conflicts before applying an import. Use Google Authenticator transfer QR codes for migration, or export URI or JSON files when you need an unencrypted format.

| Shortcut | Action |
| --- | --- |
| <kbd>/</kbd> | Focus account search |
| <kbd>Enter</kbd> in account search | Copy the first matching code |
| <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>K</kbd> | Open the manager’s command palette |

## Privacy

Vaultic stores the encrypted vault in your browser profile. It uses AES-256-GCM and derives the encryption key from your master password with PBKDF2-SHA-256. Auto-lock is configurable, and biometric unlock is available on supported devices. Keep an encrypted backup and its password somewhere safe. Vaultic can’t recover them.

Temporary inboxes use [mail.tm](https://mail.tm/), which handles incoming messages. Remote images in email are blocked by default. Service icons can be fetched from their original sites or through Google’s favicon service.

## Development

```sh
npm run build          # Chrome
npm run build:firefox  # Firefox
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

The Chromium end-to-end suites load the built extension in isolated browser profiles and exercise the main vault workflows and in-page code suggestions.

ISC license.
