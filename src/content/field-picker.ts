import browser from 'webextension-polyfill';
import type { FieldSuggestion } from '@shared/types';
import { normalizeRecipient } from '@shared/field-suggestions';
import { fillFocusedOtp, otpTarget, recipientsForField, type OtpTarget } from './otp-fields';

const style = `
  :host { color-scheme: dark; }
  .picker { background: #101010; color: #f7f7f7; border: 1px solid #444;
    border-radius: 8px; padding: 5px; box-shadow: 0 7px 25px #0009;
    box-sizing: border-box; max-height: 260px; overflow: auto;
    font: 13px/1.35 system-ui, sans-serif; text-align: left; }
  .brand { display: block; padding: 5px 8px 4px; color: #aaa; font-size: 11px; font-weight: 650; }
  button { display: block; width: 100%; padding: 7px 8px; border: 0;
    border-radius: 4px; background: transparent; color: inherit; text-align: left;
    font: inherit; cursor: pointer; }
  button:hover, button:focus-visible { background: #292929; }
  button:focus-visible { outline: 1px solid #ddd; outline-offset: -1px; }
  button:disabled { opacity: .6; cursor: default; }
  .title { display: block; font-weight: 600; overflow-wrap: anywhere; }
  .subtitle, .status { display: block; font-size: 11px; color: #aaa; overflow-wrap: anywhere; }
  .status { padding: 5px 8px; }
  .status:empty { display: none; }
`;

interface Choice extends FieldSuggestion { sessionId: string }
interface State {
  target: OtpTarget;
  href: string;
  query: number;
  groups: Map<FieldSuggestion['kind'], Choice[]>;
  busy: boolean;
  retry?: number;
  startedAt: number;
  recipients: string[];
}

export function startFieldSuggestions() {
  let latest = 0;
  let state: State | null = null;
  let host: HTMLDivElement | undefined;
  let shadow: ShadowRoot | undefined;
  let box: HTMLDivElement | undefined;
  let status: HTMLDivElement | undefined;
  let recentRecipient: { address: string; updatedAt: number } | undefined;
  let suppressFocus: HTMLInputElement | undefined;
  let dismissedField: HTMLInputElement | undefined;

  function activeField(field: HTMLInputElement): boolean {
    const root = field.getRootNode();
    return (root instanceof ShadowRoot ? root.activeElement : document.activeElement) === field;
  }

  function close(restoreFocus = false, dismissed = false) {
    const field = state?.target.field;
    if (dismissed) dismissedField = field;
    latest++;
    if (state?.retry !== undefined) window.clearTimeout(state.retry);
    state = null;
    host?.remove();
    host = undefined;
    shadow = undefined;
    box = undefined;
    status = undefined;
    if (restoreFocus && field?.isConnected && !activeField(field)) {
      suppressFocus = field;
      field.focus({ preventScroll: true });
      suppressFocus = undefined;
    }
  }

  function place() {
    if (!host || !state) return;
    if (!state.target.field.isConnected || location.href !== state.href) {
      close();
      return;
    }
    const rect = state.target.field.getBoundingClientRect();
    const margin = 8;
    const viewport = window.visualViewport;
    const vx = viewport?.offsetLeft ?? 0;
    const vy = viewport?.offsetTop ?? 0;
    const width = viewport?.width ?? window.innerWidth;
    const height = viewport?.height ?? window.innerHeight;
    if (rect.bottom <= vy || rect.top >= vy + height || rect.right <= vx || rect.left >= vx + width) {
      close();
      return;
    }
    const panelWidth = Math.min(Math.max(220, rect.width), width - margin * 2, 348);
    host.style.setProperty('width', panelWidth + 'px', 'important');
    const panelHeight = host.getBoundingClientRect().height;
    const left = Math.min(Math.max(vx + margin, rect.left), vx + width - panelWidth - margin);
    const top = rect.top - panelHeight - margin >= vy + margin
      ? rect.top - panelHeight - margin
      : Math.min(rect.bottom + margin, vy + height - panelHeight - margin);
    host.style.setProperty('left', left + 'px', 'important');
    host.style.setProperty('top', Math.max(vy + margin, top) + 'px', 'important');
  }

  function mount() {
    host = document.createElement('div');
    host.setAttribute('data-vaultic-field-picker', '');
    host.style.cssText = 'all:initial!important;position:fixed!important;z-index:2147483647!important;display:block!important;pointer-events:auto!important;';
    shadow = host.attachShadow({ mode: 'closed' });
    if ('adoptedStyleSheets' in shadow && typeof CSSStyleSheet.prototype.replaceSync === 'function') {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(style);
      shadow.adoptedStyleSheets = [sheet];
    } else {
      const styles = document.createElement('style');
      styles.textContent = style;
      shadow.append(styles);
    }
    const panel = document.createElement('div');
    panel.className = 'picker';
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', 'Vaultic verification codes');
    const brand = document.createElement('span');
    brand.className = 'brand';
    brand.textContent = 'Vaultic';
    box = document.createElement('div');
    status = document.createElement('div');
    status.className = 'status';
    status.setAttribute('role', 'status');
    panel.append(brand, box, status);
    shadow.append(panel);
    document.documentElement.append(host);
    panel.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close(true, true);
      } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        const buttons = Array.from(box?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
        const index = buttons.indexOf(shadow?.activeElement as HTMLButtonElement);
        if (!buttons.length) return;
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        buttons[(index + step + buttons.length) % buttons.length]?.focus();
      } else if (event.key === 'Tab') {
        const buttons = Array.from(box?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
        const endpoint = event.shiftKey ? buttons[0] : buttons[buttons.length - 1];
        if (endpoint === shadow?.activeElement) {
          event.preventDefault();
          close(true, true);
        }
      }
    });
  }

  function render() {
    if (!state || state.busy) return;
    const choices = [...(state.groups.get('authenticator') ?? []), ...(state.groups.get('email') ?? [])];
    if (!choices.length) return;
    if (!host) mount();
    const selected = shadow?.activeElement?.getAttribute('data-choice');
    const existing = new Set(Array.from(box?.querySelectorAll('button') ?? [], (button) => button.dataset.choice));
    for (const choice of choices) {
      if (existing.has(choice.kind + ':' + choice.id)) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.choice = choice.kind + ':' + choice.id;
      const title = document.createElement('span');
      title.className = 'title';
      title.textContent = choice.title;
      button.append(title);
      if (choice.subtitle) {
        const detail = document.createElement('span');
        detail.className = 'subtitle';
        detail.textContent = choice.subtitle;
        button.append(detail);
      }
      button.addEventListener('mousedown', (event) => {
        if (event.button === 0) event.preventDefault();
      });
      button.addEventListener('click', (event) => {
        if (event.isTrusted) void apply(choice, button);
      });
      const firstEmail = box?.querySelector('[data-choice^="email:"]');
      if (choice.kind === 'authenticator' && firstEmail) box?.insertBefore(button, firstEmail);
      else box?.append(button);
      if (button.dataset.choice === selected) button.focus({ preventScroll: true });
    }
    place();
  }

  async function apply(choice: Choice, button: HTMLButtonElement) {
    const current = state;
    if (!current || current.busy || !host?.isConnected || !button.isConnected
      || (!activeField(current.target.field) && shadow?.activeElement !== button)) return;
    const ui = button.getBoundingClientRect();
    if (document.elementFromPoint(ui.left + ui.width / 2, ui.top + ui.height / 2) !== host) return;
    if (location.href !== current.href || document.hidden || !otpTarget(current.target.field)
      || JSON.stringify(current.recipients) !== JSON.stringify(recipientsForField(current.target.field, current.recipients[0]))) {
      close();
      return;
    }
    current.busy = true;
    if (status) status.textContent = 'Filling…';
    try {
      const result = await browser.runtime.sendMessage({
        type: 'USE_FIELD_SUGGESTION', sessionId: choice.sessionId, choiceId: choice.id,
      }) as { code?: string; error?: string };
      if (state !== current || document.hidden || location.href !== current.href
        || (!activeField(current.target.field) && shadow?.activeElement !== button)) return;
      if (!result.code) throw new Error(result.error ?? 'Code unavailable');
      if (!fillFocusedOtp(current.target, result.code)) {
        close();
        return;
      }
      close(true, true);
    } catch {
      if (state === current && status) status.textContent = 'Code unavailable. Focus the field again.';
    } finally {
      if (state === current) current.busy = false;
    }
  }

  function begin(field: HTMLInputElement) {
    if (state?.target.field === field || dismissedField === field) return;
    close();
    if (location.protocol !== 'https:' || document.hidden) return;
    const target = otpTarget(field);
    if (!target) return;

    const recent = recentRecipient && Date.now() - recentRecipient.updatedAt < 5 * 60_000
      ? recentRecipient.address : undefined;
    const recipients = recipientsForField(field, recent);
    const current: State = { target, href: location.href, query: ++latest, groups: new Map(), busy: false, startedAt: Date.now(), recipients };
    state = current;
    loadKind(current, 'authenticator', recipients);
    loadKind(current, 'email', recipients);
  }

  function loadKind(current: State, kind: FieldSuggestion['kind'], recipients: string[]) {
    const field = current.target.field;
    if (state !== current || document.hidden || !otpTarget(field)) return;
    void browser.runtime.sendMessage({ type: 'LIST_FIELD_SUGGESTIONS', kind, recipients, digits: current.target.digits, maxDigits: current.target.maxDigits })
      .then((response: unknown) => {
        const result = response as { suggestions?: FieldSuggestion[]; sessionId?: string; retryEmail?: boolean } | undefined;
        if (state?.query !== current.query || location.href !== current.href || document.hidden
          || (!activeField(field) && !shadow?.activeElement)) return;
        if (result?.sessionId && result.suggestions?.length) {
          current.groups.set(kind, result.suggestions.map((item) => ({ ...item, sessionId: result.sessionId! })));
          render();
        } else if (result?.retryEmail && Date.now() - current.startedAt < 65_000) {
          current.retry = window.setTimeout(() => loadKind(current, 'email', recipients), 8500);
        }
      }).catch(() => {});
  }

  browser.runtime.onMessage.addListener((message: unknown) => {
    if ((message as { type?: string } | null)?.type === 'INVALIDATE_FIELD_SUGGESTIONS') close();
    return undefined;
  });
  document.addEventListener('focusin', (event) => {
    if (event.composedPath().includes(host as EventTarget)) return;
    const field = event.composedPath()[0];
    if (field === suppressFocus) return;
    if (field !== dismissedField) dismissedField = undefined;
    if (field instanceof HTMLInputElement) begin(field);
    else close();
  }, true);
  document.addEventListener('pointerdown', (event) => {
    if (state && !event.composedPath().includes(state.target.field) && !event.composedPath().includes(host as EventTarget)) close();
  }, true);
  document.addEventListener('input', (event) => {
    const field = event.composedPath()[0];
    if (!(field instanceof HTMLInputElement)) return;
    if (event.isTrusted && field.matches('input[type="email"], input[autocomplete~="email"], input[autocomplete~="username"]')) {
      const address = normalizeRecipient(field.value);
      recentRecipient = address ? { address, updatedAt: Date.now() } : undefined;
    }
    if (state?.target.inputs.includes(field) && !state.busy) close();
  }, true);
  document.addEventListener('keydown', (event) => {
    if (!host || !state || !activeField(state.target.field) || event.composedPath()[0] !== state.target.field) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close(false, true);
    } else if (event.key === 'ArrowDown') {
      const first = box?.querySelector('button');
      if (first) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    }
  }, true);
  window.addEventListener('scroll', place, { capture: true, passive: true });
  window.addEventListener('resize', place);
  window.visualViewport?.addEventListener('resize', place);
  window.visualViewport?.addEventListener('scroll', place);
  window.addEventListener('pagehide', () => { recentRecipient = undefined; close(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) close(); });

  if (document.activeElement instanceof HTMLInputElement) begin(document.activeElement);
}
