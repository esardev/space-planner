/**
 * Branded modal and toast. The app never uses alert/confirm/prompt: every question is an
 * accessible in-page dialog with focus trap, Esc to close and focus returned afterwards.
 */
import { icon, type IconName } from './icons';

export interface ModalField {
  id: string;
  label: string;
  value: string;
  hint?: string;
  inputmode?: 'decimal' | 'text';
}

interface ModalOptions {
  title: string;
  body?: string;
  icon?: IconName;
  fields?: ModalField[];
  ok?: string;
  cancel?: string | null;
  danger?: boolean;
  validate?: (values: Record<string, string>) => string | null;
}

const esc = (t: string) =>
  t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Show a modal. Resolves with the field values on OK, or null on cancel. */
export function modal(opts: ModalOptions): Promise<Record<string, string> | null> {
  return new Promise((resolve) => {
    const prev = document.activeElement as HTMLElement | null;
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    const fields = (opts.fields ?? [])
      .map(
        (f) => `<label class="field"><span>${esc(f.label)}</span>
        <input data-id="${esc(f.id)}" value="${esc(f.value)}" inputmode="${f.inputmode ?? 'text'}" autocomplete="off" spellcheck="false" />
        ${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</label>`,
      )
      .join('');
    wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head"><span class="chip-ic ${opts.danger ? 'danger' : ''}">${icon(opts.icon ?? 'info')}</span>
      <h2 id="modal-title">${esc(opts.title)}</h2></div>
      ${opts.body ? `<p class="modal-body">${opts.body}</p>` : ''}
      ${fields}
      <p class="modal-error" role="alert" hidden></p>
      <div class="modal-actions">
        ${opts.cancel === null ? '' : `<button type="button" class="btn ghost" data-act="cancel">${icon('close')}<span>${esc(opts.cancel ?? 'Cancel')}</span></button>`}
        <button type="button" class="btn ${opts.danger ? 'danger' : 'primary'}" data-act="ok">${icon(opts.danger ? 'trash' : 'check')}<span>${esc(opts.ok ?? 'OK')}</span></button>
      </div></div>`;
    document.body.appendChild(wrap);
    const box = wrap.querySelector('.modal') as HTMLElement;
    const err = wrap.querySelector('.modal-error') as HTMLElement;
    const values = () => {
      const out: Record<string, string> = {};
      for (const el of wrap.querySelectorAll<HTMLInputElement>('input[data-id]'))
        out[el.dataset.id!] = el.value;
      return out;
    };
    const close = (result: Record<string, string> | null) => {
      document.removeEventListener('keydown', onKey, true);
      wrap.classList.add('closing');
      setTimeout(() => wrap.remove(), 160);
      prev?.focus?.();
      resolve(result);
    };
    const ok = () => {
      const v = values();
      const problem = opts.validate?.(v) ?? null;
      if (problem) {
        err.textContent = problem;
        err.hidden = false;
        return;
      }
      close(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close(null);
      } else if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
        e.preventDefault();
        ok();
      } else if (e.key === 'Tab') {
        const f = [...box.querySelectorAll<HTMLElement>('input,button')];
        const i = f.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey && i <= 0) {
          e.preventDefault();
          f[f.length - 1]!.focus();
        } else if (!e.shiftKey && i === f.length - 1) {
          e.preventDefault();
          f[0]!.focus();
        }
      }
      e.stopPropagation();
    };
    document.addEventListener('keydown', onKey, true);
    wrap.addEventListener('pointerdown', (e) => {
      if (e.target === wrap) close(null);
    });
    wrap.querySelector('[data-act="ok"]')!.addEventListener('click', ok);
    wrap.querySelector('[data-act="cancel"]')?.addEventListener('click', () => close(null));
    const first =
      wrap.querySelector<HTMLInputElement>('input') ?? wrap.querySelector<HTMLElement>('[data-act="ok"]');
    requestAnimationFrame(() => {
      first?.focus();
      if (first instanceof HTMLInputElement) first.select();
    });
  });
}

export const confirmModal = (title: string, body: string, ok = 'Continue', danger = false) =>
  modal({ title, body, ok, danger, icon: danger ? 'warning' : 'info' }).then((r) => r !== null);

let toastHost: HTMLElement | null = null;

/** A short non-blocking notice (aria-live polite). */
export function toast(text: string, kind: 'ok' | 'warn' | 'info' = 'ok', ms = 2600): void {
  if (!toastHost) {
    toastHost = document.createElement('div');
    toastHost.className = 'toasts';
    toastHost.setAttribute('role', 'status');
    toastHost.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastHost);
  }
  const t = document.createElement('div');
  t.className = `toast ${kind}`;
  t.innerHTML = `${icon(kind === 'ok' ? 'check' : kind === 'warn' ? 'warning' : 'info')}<span>${esc(text)}</span>`;
  toastHost.appendChild(t);
  setTimeout(() => {
    t.classList.add('out');
    setTimeout(() => t.remove(), 300);
  }, ms);
}
