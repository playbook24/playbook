/**
 * core/dialog.js
 * Modales et toasts maison (stylet, clavier, accessibilité, thèmes).
 * Remplace les alert() / confirm() / prompt() natifs.
 */
(function () {
    let queue = Promise.resolve();

    function ensureToastContainer() {
        let container = document.getElementById('orb-toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'orb-toast-container';
            container.className = 'orb-toast-container';
            container.setAttribute('aria-live', 'polite');
            document.body.appendChild(container);
        }
        return container;
    }

    function openModal({ type, title, message, defaultValue = '', placeholder = '', okText = 'OK', cancelText = 'Annuler', danger = false }) {
        return new Promise((resolve) => {
            const previouslyFocused = document.activeElement;

            const overlay = document.createElement('div');
            overlay.className = 'orb-dialog-overlay';
            overlay.setAttribute('role', 'presentation');

            const dialog = document.createElement('div');
            dialog.className = 'orb-dialog';
            dialog.setAttribute('role', 'dialog');
            dialog.setAttribute('aria-modal', 'true');
            const titleId = 'orb-dialog-title-' + Math.random().toString(36).slice(2, 8);
            const msgId = 'orb-dialog-msg-' + Math.random().toString(36).slice(2, 8);
            dialog.setAttribute('aria-labelledby', titleId);
            dialog.setAttribute('aria-describedby', msgId);

            const h3 = document.createElement('h3');
            h3.id = titleId;
            h3.className = 'orb-dialog-title';
            h3.textContent = title;

            const p = document.createElement('p');
            p.id = msgId;
            p.className = 'orb-dialog-message';
            p.textContent = message;

            dialog.append(h3, p);

            let input = null;
            if (type === 'prompt') {
                input = document.createElement('input');
                input.type = 'text';
                input.className = 'orb-dialog-input';
                input.value = defaultValue == null ? '' : String(defaultValue);
                if (placeholder) input.placeholder = placeholder;
                dialog.appendChild(input);
            }

            const actions = document.createElement('div');
            actions.className = 'orb-dialog-actions';

            let cancelBtn = null;
            if (type !== 'alert') {
                cancelBtn = document.createElement('button');
                cancelBtn.type = 'button';
                cancelBtn.className = 'orb-dialog-btn orb-dialog-btn-secondary';
                cancelBtn.textContent = cancelText;
                actions.appendChild(cancelBtn);
            }

            const okBtn = document.createElement('button');
            okBtn.type = 'button';
            okBtn.className = 'orb-dialog-btn ' + (danger ? 'orb-dialog-btn-danger' : 'orb-dialog-btn-primary');
            okBtn.textContent = okText;
            actions.appendChild(okBtn);

            dialog.appendChild(actions);
            overlay.appendChild(dialog);
            document.body.appendChild(overlay);

            let settled = false;
            const cleanup = (value) => {
                if (settled) return;
                settled = true;
                document.removeEventListener('keydown', onKeyDown, true);
                overlay.remove();
                if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
                    try { previouslyFocused.focus(); } catch (_) {}
                }
                resolve(value);
            };

            const getFocusable = () => Array.from(dialog.querySelectorAll('button:not([disabled]), input:not([disabled])'));

            const onKeyDown = (e) => {
                if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    cleanup(type === 'confirm' ? false : (type === 'prompt' ? null : undefined));
                    return;
                }
                if (e.key === 'Enter' && type === 'prompt' && document.activeElement === input) {
                    e.preventDefault();
                    cleanup(input.value);
                    return;
                }
                if (e.key === 'Tab') {
                    const focusables = getFocusable();
                    if (focusables.length === 0) return;
                    const first = focusables[0];
                    const last = focusables[focusables.length - 1];
                    if (e.shiftKey && document.activeElement === first) {
                        e.preventDefault();
                        last.focus();
                    } else if (!e.shiftKey && document.activeElement === last) {
                        e.preventDefault();
                        first.focus();
                    }
                }
            };

            document.addEventListener('keydown', onKeyDown, true);

            if (cancelBtn) {
                cancelBtn.addEventListener('click', () => cleanup(type === 'confirm' ? false : null));
            }
            okBtn.addEventListener('click', () => {
                if (type === 'prompt') cleanup(input.value);
                else if (type === 'confirm') cleanup(true);
                else cleanup(undefined);
            });

            overlay.addEventListener('pointerdown', (e) => {
                if (e.target === overlay && type !== 'alert') {
                    cleanup(type === 'confirm' ? false : null);
                }
            });

            requestAnimationFrame(() => {
                if (input) {
                    input.focus();
                    input.select();
                } else {
                    okBtn.focus();
                }
            });
        });
    }

    function enqueue(fn) {
        const next = queue.then(fn, fn);
        queue = next.catch(() => {});
        return next;
    }

    window.ORBDialog = {
        alert(message, opts = {}) {
            return enqueue(() => openModal({
                type: 'alert',
                title: opts.title || 'Information',
                message: String(message || ''),
                okText: opts.okText || 'OK',
                danger: Boolean(opts.danger)
            }));
        },

        confirm(message, opts = {}) {
            return enqueue(() => openModal({
                type: 'confirm',
                title: opts.title || 'Confirmation',
                message: String(message || ''),
                okText: opts.okText || 'Confirmer',
                cancelText: opts.cancelText || 'Annuler',
                danger: Boolean(opts.danger)
            }));
        },

        prompt(message, defaultValue = '', opts = {}) {
            return enqueue(() => openModal({
                type: 'prompt',
                title: opts.title || 'Saisie',
                message: String(message || ''),
                defaultValue,
                placeholder: opts.placeholder || '',
                okText: opts.okText || 'Valider',
                cancelText: opts.cancelText || 'Annuler'
            }));
        },

        toast(message, variant = 'info', duration = 2600) {
            const container = ensureToastContainer();
            const toast = document.createElement('div');
            toast.className = `orb-toast orb-toast-${variant}`;
            toast.textContent = String(message || '');
            container.appendChild(toast);
            requestAnimationFrame(() => toast.classList.add('visible'));
            setTimeout(() => {
                toast.classList.remove('visible');
                setTimeout(() => toast.remove(), 200);
            }, duration);
        }
    };
})();
