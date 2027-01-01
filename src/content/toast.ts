import vaultMark from '../../public/icons/icon.svg?raw';
import type { TwoFactorAccount } from '../shared/types';

let shadowRoot: ShadowRoot | null = null;
let toastWrapper: HTMLElement | null = null;

function ensureWrapper(): HTMLElement {
  if (toastWrapper && shadowRoot) return toastWrapper;

  const container = document.createElement('div');
  container.id = '2fa-manager-toast-container';
  shadowRoot = container.attachShadow({ mode: 'closed' });

  // Inject styles into shadow DOM
  const style = document.createElement('style');
  style.textContent = getToastStyles();
  shadowRoot.appendChild(style);

  toastWrapper = document.createElement('div');
  toastWrapper.id = 'toast-wrapper';
  shadowRoot.appendChild(toastWrapper);

  document.body.appendChild(container);
  return toastWrapper;
}

function getToastStyles(): string {
  return `
    #toast-wrapper {
      position: fixed;
      top: 16px;
      right: 16px;
      z-index: 2147483647;
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }
    .toast {
      background: linear-gradient(180deg, #121212, #090909 70px);
      border: 1px solid #242424;
      border-radius: 6px;
      padding: 16px;
      color: #f5f5f5;
      box-sizing: border-box;
      width: min(320px, calc(100vw - 32px));
      box-shadow: inset 0 1px #ffffff18, 0 12px 40px #0009;
      animation: slideIn 240ms cubic-bezier(0.2, 0.75, 0.25, 1);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .toast-header {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .toast-icon {
      width: 34px;
      height: 34px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      overflow: hidden;
    }
    .toast-icon svg {
      width: 22px;
      height: 22px;
    }
    .toast-icon img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .toast-title {
      font-size: 14px;
      font-weight: 600;
      color: #f5f5f5;
    }
    .toast-subtitle {
      font-size: 12px;
      color: #969696;
      margin-top: 2px;
    }
    .toast-body {
      font-size: 13px;
      color: #c6c6c6;
    }
    .toast-actions {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
    }
    .btn {
      padding: 7px 16px;
      border-radius: 4px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      border: none;
      transition: background-color 140ms, filter 140ms, translate 140ms;
    }
    .btn-save {
      background: linear-gradient(#f4f4f4, #e1e1e1);
      color: #080808;
      box-shadow: inset 0 1px #fff8, 0 1px 2px #0008;
    }
    .btn-save:hover {
      filter: brightness(1.08);
    }
    .btn-dismiss {
      background: #121212;
      color: #c6c6c6;
    }
    .btn-dismiss:hover {
      background: #191919;
    }
    .toast-info {
      background: #121212;
      border-radius: 4px;
      padding: 8px 12px;
      font-size: 12px;
      color: #969696;
    }
    .toast-info strong {
      color: #f5f5f5;
    }
    .btn:active { translate: 0 1px; }
    .btn:focus-visible {
      outline: 2px solid #efefef;
      outline-offset: 2px;
    }
    @media (prefers-reduced-motion: reduce) {
      .toast { animation-duration: 0.01ms !important; }
      .btn { transition-duration: 0.01ms; }
    }
    @keyframes slideIn {
      from { transform: translateX(10px); opacity: 0; }
      to { transform: translateX(0); opacity: 1; }
    }
    @keyframes slideOut {
      from { transform: translateX(0); opacity: 1; }
      to { transform: translateX(10px); opacity: 0; }
    }
  `;
}

export function showToast(account: Partial<TwoFactorAccount>, domain?: string): Promise<boolean> {
  return new Promise((resolve) => {
    const wrapper = ensureWrapper();

    const toast = document.createElement('div');
    toast.className = 'toast';

    const issuer = account.issuer || 'Unknown';
    const label = account.label || '';
    const subtitleText = domain ? `Found on ${domain}` : 'Found on this page';

    toast.innerHTML = `
      <div class="toast-header">
        <div class="toast-icon">
          ${account.icon ? `<img src="${account.icon}" alt="" />` : vaultMark}
        </div>
        <div>
          <div class="toast-title">2FA code detected</div>
          <div class="toast-subtitle">${subtitleText}</div>
        </div>
      </div>
      <div class="toast-info">
        <strong>${issuer}</strong>${label ? ` &mdash; ${label}` : ''}
      </div>
      <div class="toast-actions">
        <button class="btn btn-dismiss" data-action="dismiss">Dismiss</button>
        <button class="btn btn-save" data-action="save">Save to vault</button>
      </div>
    `;

    // If favicon image fails to load, fall back to the shield SVG
    if (account.icon) {
      const img = toast.querySelector<HTMLImageElement>('.toast-icon img');
      if (img) {
        img.onerror = () => {
          const iconDiv = toast.querySelector('.toast-icon');
          if (iconDiv) {
            iconDiv.innerHTML = vaultMark;
          }
        };
      }
    }

    // Auto-dismiss after 10s
    const autoDismiss = setTimeout(() => {
      dismissToast(toast, wrapper);
      resolve(false);
    }, 10000);

    toast.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const action = target.dataset.action;
      if (action === 'save') {
        clearTimeout(autoDismiss);
        dismissToast(toast, wrapper);
        resolve(true);
      } else if (action === 'dismiss') {
        clearTimeout(autoDismiss);
        dismissToast(toast, wrapper);
        resolve(false);
      }
    });

    wrapper.appendChild(toast);
  });
}

export function showNoQRToast(): void {
  const wrapper = ensureWrapper();;

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.innerHTML = `
    <div class="toast-header">
      <div class="toast-icon">
        <svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" fill="#f5f5f5"/></svg>
      </div>
      <div>
        <div class="toast-title">No QR codes found</div>
        <div class="toast-subtitle">No 2FA QR codes detected on this page</div>
      </div>
    </div>
  `;

  wrapper.appendChild(toast);
  setTimeout(() => dismissToast(toast, wrapper), 3000);
}

function dismissToast(toast: HTMLElement, wrapper: HTMLElement): void {
  toast.style.animation = 'slideOut 140ms ease-in forwards';
  setTimeout(() => {
    if (wrapper.contains(toast)) {
      wrapper.removeChild(toast);
    }
  }, 140);
}
