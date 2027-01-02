// ─────────────────────────────────────────────────────────────────────────────
// «Γράψε μια λέξη»: ο θεραπευτής πληκτρολογεί, βλέπει πώς θα βγει και ξεκινά.
// Το κείμενο δεν αποθηκεύεται: χάνεται όταν κλείσει η εφαρμογή.
// ─────────────────────────────────────────────────────────────────────────────
import { el, modalFocus } from './dom.js';
import { MAX_LETTERS, readWord, buildWord, wordPicture } from '../word.js';

export function buildWordDialog({ icon, onStart, onCancel }) {
  const input = el('input', {
    class: 'word-input', id: 'word-input', type: 'text', placeholder: 'π.χ. γάτα', 'aria-labelledby': 'word-title', 'aria-describedby': 'word-note',
    autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'go',
    maxlength: String(MAX_LETTERS * 3),
  });
  const preview = el('canvas', { class: 'word-preview', 'aria-hidden': 'true' });
  const note = el('p', { class: 'word-note', id: 'word-note', role: 'status' });
  const start = el('button', { class: 'btn btn--correct', type: 'submit', id: 'word-start' }, [icon('ic-check'), 'Ξεκίνα']);
  const form = el('form', { class: 'word-form', novalidate: '' }, [input, preview, note, start]);
  const card = el('div', { class: 'picker__card word-card' }, [
    el('div', { class: 'picker__head' }, [
      el('h2', { class: 'panel__title', id: 'word-title' }, ['Γράψε μια λέξη']),
      el('button', { class: 'icon-btn', type: 'button', id: 'word-close', 'aria-label': 'Κλείσιμο', onclick: () => cancel() }, ['✕']),
    ]),
    form,
  ]);
  const overlay = el('div', {
    class: 'picker word-dialog', id: 'word-dialog', role: 'dialog', 'aria-modal': 'true',
    'aria-labelledby': 'word-title', 'aria-hidden': 'true', tabindex: '-1',
  }, [card]);
  // Επιλογή κειμένου που σύρθηκε έξω από την κάρτα δεν είναι πάτημα στο φόντο.
  let pressed = null;
  overlay.addEventListener('pointerdown', (event) => { pressed = event.target; });
  overlay.addEventListener('click', (event) => { if (event.target === overlay && pressed === overlay) cancel(); });
  const focus = modalFocus(overlay, { close: cancel, initialFocus: () => input });

  function check() {
    const read = readWord(input.value);
    start.disabled = read.error !== undefined;
    note.textContent = read.error || (read.error === '' ? `Έως ${MAX_LETTERS} γράμματα. Το παιδί γράφει και τον τόνο.` : '');
    note.classList.toggle('is-error', !!read.error);
    paint(read.error === undefined ? buildWord(read) : null);
  }
  function paint(word) {
    const ratio = Math.min(3, window.devicePixelRatio || 1), w = preview.clientWidth, h = preview.clientHeight;
    preview.width = Math.round(w * ratio); preview.height = Math.round(h * ratio);
    if (!word || !w) return;
    const one = wordPicture(word, [], 100), side = 100 * Math.min(w / one.width, h / one.height), picture = wordPicture(word, [], side);
    const ctx = preview.getContext('2d');
    ctx.scale(ratio, ratio); ctx.translate((w - picture.width) / 2, (h - picture.height) / 2);
    picture.draw(ctx, { color: '#33383d', alpha: 0.85 });
  }
  input.addEventListener('input', check);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const read = readWord(input.value);
    if (read.error !== undefined) { check(); return; }
    close(); onStart(buildWord(read));
  });

  function open({ empty = false } = {}) { if (empty) input.value = ''; focus.open(); input.select(); check(); }
  // Το πληκτρολόγιο του iPad αφήνει μερικές φορές τη σελίδα ανεβασμένη όταν φεύγει.
  function close() { input.blur(); focus.close(); window.scrollTo(0, 0); }
  function cancel() { close(); onCancel(); }
  return { overlay, open, close };
}
