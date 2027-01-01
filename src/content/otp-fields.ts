import { normalizeRecipient } from '@shared/field-suggestions';

const OTP_HINT = /(?:\botp\b|\btotp\b|\b2fa\b|\bmfa\b|one.?time|verif(?:ication|y).?code|security.?code|(?:sign.?in|log.?in|auth(?:entication)?|confirmation|email).?code|passcode)/i;
const EXCLUDED = /(?:coupon|discount|gift.?card|promot?(?:ion|o).?code|postal|(?:\bzip\b|zip.?code)|captcha|country.?code|area.?code|card.?verification|credit.?card|\bcvv\b|\bcvc\b)/i;
const TEXT_INPUTS = new Set(['text', 'tel', 'number']);
const EMAIL_CONTEXT = 'input[type="email"],input[autocomplete~="email"],input[autocomplete~="username"]';

export interface OtpTarget {
  field: HTMLInputElement;
  inputs: HTMLInputElement[];
  digits?: number;
  maxDigits?: number;
}

function hint(node: Element): string {
  const labelledBy = (node.getAttribute('aria-labelledby') ?? '').split(/\s+/).slice(0, 4)
    .map((id) => node.ownerDocument.getElementById(id)?.textContent ?? '').join(' ');
  return [
    node.id, node.getAttribute('name'), node.getAttribute('aria-label'), node.getAttribute('placeholder'), labelledBy,
    ...(node instanceof HTMLInputElement ? Array.from(node.labels ?? [], (label) => label.textContent) : []),
  ].filter(Boolean).join(' ').slice(0, 360).replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
}

function explicit(field: HTMLInputElement): boolean {
  return field.autocomplete.toLowerCase().split(/\s+/).includes('one-time-code');
}

function editable(field: HTMLInputElement): boolean {
  if (!field.isConnected || field.disabled || field.readOnly || field.closest('[hidden],[inert],[aria-hidden="true"]')) return false;
  if (!TEXT_INPUTS.has(field.type) && !(field.type === 'password' && explicit(field))) return false;
  if (!field.getClientRects().length) return false;
  if (typeof field.checkVisibility === 'function' && !field.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  const style = getComputedStyle(field);
  if (style.visibility !== 'visible' || style.opacity === '0') return false;
  const autocomplete = field.autocomplete.toLowerCase();
  if (/(?:^|\s)(?:cc-[\w-]+|current-password|new-password|postal-code)(?:\s|$)/.test(autocomplete)) return false;
  if (EXCLUDED.test(hint(field))) return false;
  // Do not suggest a vault code on a form explicitly sending values elsewhere.
  const action = field.form?.getAttribute('action');
  if (action) {
    try {
      if (new URL(action, field.ownerDocument.baseURI).origin !== field.ownerDocument.location?.origin) return false;
    } catch { return false; }
  }
  return true;
}

function nearHint(field: HTMLInputElement): boolean {
  let group = field.parentElement;
  for (let depth = 0; group && depth < 4; depth++, group = group.parentElement) {
    if (OTP_HINT.test(hint(group))) return true;
    const legend = group.matches('fieldset') ? group.querySelector(':scope > legend')?.textContent : null;
    if (legend && OTP_HINT.test(legend.slice(0, 180))) return true;
    if (group === field.form) break;
  }
  return false;
}

export function otpTarget(field: HTMLInputElement): OtpTarget | null {
  if (!editable(field) || field.value.trim()) return null;

  if (field.maxLength === 1) {
    let group = field.parentElement;
    for (let depth = 0; group && depth < 4; depth++, group = group.parentElement) {
      const inputs = Array.from(group.querySelectorAll('input')).filter((item) =>
        item.form === field.form && item.maxLength === 1 && editable(item)
      );
      if (inputs.length > 8) break;
      if (inputs.length >= 4 && inputs.includes(field) && inputs.every((item) => !item.value.trim())
        && (inputs.some((item) => explicit(item) || OTP_HINT.test(hint(item))) || nearHint(field))) {
        return { field, inputs, digits: inputs.length };
      }
      if (group === field.form) break;
    }
    return null;
  }

  if (!explicit(field)) {
    if (!OTP_HINT.test(hint(field))) return null;
    if (field.form?.querySelector('[autocomplete~="cc-number"],[autocomplete~="cc-exp"],[autocomplete~="cc-csc"]')) return null;
  }

  if (field.maxLength >= 0 && field.maxLength < 4) return null;
  const fixed = /^(?:\^)?(?:\\d|\[0-9\])\{([4-8])\}(?:\$)?$/.exec(field.pattern);
  return { field, inputs: [field], digits: fixed ? Number(fixed[1]) : undefined,
    maxDigits: field.maxLength > 0 ? field.maxLength : undefined };
}

export function recipientsForField(field: HTMLInputElement, recent?: string): string[] {
  const local = field.form ?? field.closest('main, [role="main"]');
  const addresses = new Set<string>();
  if (local) {
    for (const input of Array.from(local.querySelectorAll<HTMLInputElement>(EMAIL_CONTEXT)).slice(0, 12)) {
      const address = normalizeRecipient(input.value);
      if (address) addresses.add(address);
    }
    if (!addresses.size) {
      const text = local.textContent?.slice(0, 1600) ?? '';
      const explicitRecipient = text.match(/(?:sent (?:a )?(?:code )?to|verification (?:code )?for|email address)\s*:?\s*([^\s<>,]+@[a-z\d.-]+\.[a-z]{2,})/i);
      const address = normalizeRecipient(explicitRecipient?.[1]);
      if (address) addresses.add(address);
    }
  }
  if (!addresses.size && recent) addresses.add(recent);
  return [...addresses].slice(0, 6);
}

export function setNativeValue(field: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (setter) setter.call(field, value);
  else field.value = value;
}

export function emitValueEvents(field: HTMLInputElement) {
  field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  field.dispatchEvent(new Event('change', { bubbles: true }));
}

export function fillFocusedOtp(target: OtpTarget, code: string): boolean {
  if (!/^\d{4,8}$/.test(code)) return false;
  const current = otpTarget(target.field);
  if (!current || current.inputs.length !== target.inputs.length || current.inputs.some((input, i) => input !== target.inputs[i])) return false;
  if (current.digits && current.digits !== code.length) return false;
  if (current.inputs.length === 1 && target.field.maxLength >= 0 && code.length > target.field.maxLength) return false;

  if (current.inputs.length === 1) {
    setNativeValue(target.field, code);
    emitValueEvents(target.field);
  } else {
    // Update the complete group before any framework handlers read the fields.
    current.inputs.forEach((input, i) => setNativeValue(input, code[i]));
    current.inputs.forEach(emitValueEvents);
  }
  return true;
}
