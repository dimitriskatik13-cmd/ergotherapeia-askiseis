// ─────────────────────────────────────────────────────────────────────────────
// Settings panel — διακριτικό πάνελ ρυθμίσεων θεραπευτή (κουμπί ⚙️).
// Τρεις καρτέλες: Άσκηση (τι γράφει το παιδί) · Δυσκολία (πώς φαίνεται και
// πόσο αυστηρά ελέγχεται) · Χέρι και Pencil.
// Γράφει κατευθείαν στο store· το main.js αντιδρά μέσω subscribe.
// ─────────────────────────────────────────────────────────────────────────────
import { wordLines } from '../word.js';
import { el, clear, modalFocus } from './dom.js';
import { lettersByCase } from '../letters/index.js';

const TABS = [['practice', 'Άσκηση'], ['level', 'Δυσκολία'], ['hand', 'Χέρι και Pencil']];

/** Ομάδες για γρήγορη επιλογή αριθμών, όπως προχωρά η Α΄ Δημοτικού. */
export const NUMBER_RANGES = [[0, 10], [11, 20], [21, 31]];
export const rangeChars = ([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
export const isRangeSelected = (range, targets) => {
  const chars = rangeChars(range);
  return !!targets && targets.length === chars.length && chars.every((c) => targets.includes(c));
};
export function rangePatch(range, currentChar) {
  const chars = rangeChars(range);
  return { targetLetters: chars, currentChar: chars.includes(currentChar) ? currentChar : chars[0] };
}

const settingId = (label) => `setting-${label.trim().replace(/\s+/g, '-').replace(/[()]/g, '')}`;

function segmented(label, options, getValue, onPick, cls = '') {
  const seg = el('div', { class: 'seg', role: 'group', 'aria-label': label });
  const buttons = options.map((o) => {
    const btn = el('button', {
      class: 'seg__btn', id: `${settingId(label)}-${o.value}`, type: 'button',
      onclick: () => { onPick(o.value); sync(); },
    }, [o.label]);
    seg.appendChild(btn);
    return { value: o.value, btn };
  });
  function sync() {
    buttons.forEach(({ value, btn }) => {
      const active = getValue() === value;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }
  sync();
  return el('div', { class: `field ${cls}`.trim() }, [el('span', { class: 'field__label' }, [label]), seg]);
}

function slider(label, lo, hi, getValue, onInput, fmt) {
  const id = settingId(label);
  const input = el('input', {
    type: 'range', min: '0', max: '1000', value: String(Math.round(toUnit(getValue()) * 1000)),
    class: 'slider', id, 'aria-valuetext': `${Math.round(toUnit(getValue()) * 100)}%`,
  });
  input.addEventListener('input', () => {
    const v = parseInt(input.value, 10) / 1000;
    input.setAttribute('aria-valuetext', `${Math.round(v * 100)}%`);
    onInput(v);
  });
  return el('div', { class: 'field' }, [
    el('label', { class: 'field__label', for: id }, [label]),
    el('div', { class: 'field__range' }, [el('span', {}, [lo]), input, el('span', {}, [hi])]),
  ]);
  function toUnit(x) { return Math.max(0, Math.min(1, x)); }
}

function toggle(label, desc, symbol, getValue, onToggle) {
  const id = settingId(label);
  const btn = el('button', { class: 'switch', type: 'button', role: 'switch', id, 'aria-label': label });
  btn.appendChild(el('span', { class: 'switch__knob' }));
  const row = el('div', { class: 'field field--row' }, [
    el('span', { class: 'opt-icon', 'aria-hidden': 'true' }, [symbol]),
    el('label', { class: 'field__text', for: id }, [el('span', { class: 'field__label' }, [label]), el('span', { class: 'field__desc' }, [desc])]),
    btn,
  ]);
  const sync = () => {
    btn.classList.toggle('is-on', !!getValue());
    row.classList.toggle('is-on', !!getValue());
    btn.setAttribute('aria-checked', String(!!getValue()));
  };
  btn.addEventListener('click', () => { onToggle(!getValue()); sync(); });
  sync();
  return row;
}

/** Ομάδα ρυθμίσεων: λευκή κάρτα, με τίτλο όταν η καρτέλα έχει πάνω από μία. */
function group(title, fields) {
  return el('section', { class: 'set-group', 'aria-label': title }, [
    title ? el('h3', { class: 'set-group__title' }, [title]) : null, el('div', { class: 'set-card' }, fields),
  ]);
}

export function buildSettings({ store, icon, onOpenApproval, isWord = () => false }) {
  const panel = el('aside', { class: 'panel', id: 'panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'settings-title', 'aria-hidden': 'true', tabindex: '-1' });
  const backdrop = el('button', {class:'settings-backdrop',type:'button','aria-label':'Κλείσιμο ρυθμίσεων',tabindex:'-1'});
  backdrop.hidden = true;
  backdrop.addEventListener('click', close);
  const inner = el('div', { class: 'panel__inner', id: 'settings-body', role: 'tabpanel' });
  let tab = TABS[0][0];
  const tabButtons = TABS.map(([id, label]) => el('button', {
    class: 'set-tab', type: 'button', role: 'tab', id: `settings-tab-${id}`, 'aria-controls': 'settings-body',
    onclick: () => showTab(id),
  }, [label]));
  const tabs = el('div', { class: 'set-tabs', role: 'tablist', 'aria-label': 'Ενότητες ρυθμίσεων' }, tabButtons);
  tabs.addEventListener('keydown', (event) => {
    const at = tabButtons.indexOf(event.target);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: TABS.length - 1 }[event.key];
    if (at < 0 || to === undefined) return;
    event.preventDefault();
    const next = (to + TABS.length) % TABS.length;
    showTab(TABS[next][0]);
    tabButtons[next].focus();
  });
  function showTab(id) { tab = id; rebuild(); inner.scrollTop = 0; }
  const resetBtn = el('button', {
    class: 'reset-settings', type: 'button', id: 'settings-reset',
    onclick: () => { store.resetPreferences(); rebuild(); doneBtn.focus({ preventScroll: true }); },
  }, [icon('ic-refresh'), 'Επαναφορά όλων']);
  const doneBtn = el('button', { class: 'btn btn--correct', type: 'button', id: 'settings-done', onclick: () => close() }, [icon('ic-check'), 'Έτοιμο']);
  panel.append(
    el('div', { class: 'panel__head' }, [
      el('h2', { class: 'panel__title', id: 'settings-title' }, [icon('ic-sliders'), 'Ρυθμίσεις θεραπευτή']),
      el('button', { class: 'icon-btn', id: 'settings-close', type: 'button', 'aria-label': 'Κλείσιμο', onclick: () => close() }, ['✕']),
    ]),
    tabs,
    inner,
    el('div', { class: 'panel__foot' }, [resetBtn, doneBtn]),
  );
  const syncReset = () => { resetBtn.disabled = store.isDefault(); };
  store.subscribe(syncReset);
  const focus = modalFocus(panel, { close, initialFocus: () => panel.querySelector('.icon-btn'), exempt: [backdrop] });

  function rebuild() {
    const restoreId = panel.contains(document.activeElement) ? document.activeElement.id : null;
    const scrollTop = inner.scrollTop;
    clear(inner);
    const s = store.all();

    const isNum = s.case === 'numbers';

    tabButtons.forEach((btn, i) => {
      const active = TABS[i][0] === tab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
      btn.tabIndex = active ? 0 : -1;
    });
    inner.setAttribute('aria-labelledby', `settings-tab-${tab}`);
    inner.append(...{ practice, level, hand }[tab](isNum));
    syncReset();
    if (restoreId) (document.getElementById(restoreId) || panel.querySelector('.icon-btn')).focus({ preventScroll: true });
    inner.scrollTop = scrollTop;
  }

  /** Τι γράφει το παιδί. */
  function practice(isNum) {
    const reps = (label) => segmented(label,
      [{ label: '1', value: 1 }, { label: '3', value: 3 }, { label: '5', value: 5 }],
      () => store.get('reps'), (v) => store.set('reps', v), 'field--inline');
    // Στις λέξεις τα γράμματα τα ορίζει η λέξη.
    if (isWord()) return [group(null, [reps('Επαναλήψεις ανά λέξη')])];
    // The home menu selects letters or numbers; letter settings select case.
    const caseField = isNum ? [] : [segmented('Σετ',
      [{ label: 'Πεζά', value: 'lower' }, { label: 'Κεφαλαία', value: 'upper' }],
      () => store.get('case'),
      (v) => {
        if (v === store.get('case')) return;
        const first = lettersByCase(v)[0].char;
        store.update({ case: v, targetLetters: null, currentChar: first });
        rebuild();
      }, 'field--inline')];
    return [group(null, [
      ...caseField,
      buildLetterChips(store),
      reps(isNum ? 'Επαναλήψεις ανά αριθμό' : 'Επαναλήψεις ανά γράμμα'),
    ])];
  }

  /** Πόσο αυστηρός είναι ο έλεγχος και πώς φαίνεται η σελίδα. */
  function level(isNum) {
    return [
      group(isWord() ? 'Λέξη' : isNum ? 'Αριθμός' : 'Γράμμα', [
        slider(isNum ? 'Αυστηρότητα ελέγχου' : 'Ακρίβεια σχήματος', 'Χαλαρή', 'Αυστηρή',
          () => store.get('strictness'), (v) => store.set('strictness', v)),
        // Μέγεθος: το ελάχιστο ≈ κανονικό γράμμα σε τετράδιο Α5.
        slider(isWord() ? 'Μέγεθος λέξης' : isNum ? 'Μέγεθος αριθμού' : 'Μέγεθος γράμματος', 'Τετράδιο Α5', 'Μεγάλο',
          () => store.get('letterSize'), (v) => store.set('letterSize', v)),
        segmented('Γραμμές τετραδίου',
          [...(isWord() ? [] : [{ label: 'Καμία', value: 'none' }]), { label: 'Απλή', value: 'single' }, { label: 'Διπλή', value: 'double' }],
          () => (isWord() ? wordLines(store.get('lines')) : store.get('lines')), (v) => store.set('lines', v)),
      ]),
      group('Μολύβι και επίδειξη', [
        slider('Πάχος γραμμής', 'Λεπτό', 'Παχύ',
          () => (store.get('penWidth') - 0.008) / (0.034 - 0.008),
          (v) => store.set('penWidth', 0.008 + v * (0.034 - 0.008))),
        slider('Ταχύτητα επίδειξης', 'Αργή', 'Γρήγορη',
          () => store.get('animSpeed'), (v) => store.set('animSpeed', v)),
      ]),
    ];
  }

  /** Με τι γράφει το παιδί, και όσα αφορούν μόνο τον θεραπευτή. */
  function hand() {
    return [
      group('Πώς γράφει το παιδί', [
        segmented('Χέρι γραφής',
          [{ label: 'Αριστερό', value: 'left' }, { label: 'Δεξί', value: 'right' }],
          () => store.get('hand'), (v) => store.set('hand', v)),
        toggle('Μόνο Pencil', 'Το δάχτυλο και η παλάμη δεν αφήνουν σημάδι.', icon('ic-pencil'),
          () => store.get('penOnly'), (v) => store.set('penOnly', v)),
        toggle('Απόκριση πίεσης', 'Η γραμμή παχαίνει όταν το παιδί πιέζει το Pencil.', icon('ic-weight'),
          () => store.get('pressure'), (v) => store.set('pressure', v)),
      ]),
      group('Για τον θεραπευτή', [
        el('div', { class: 'field field--row' }, [
          el('span', { class: 'field__text' }, [el('span', { class: 'field__label' }, ['Φορά γραφής']), el('span', { class: 'field__desc' }, ['Προεπισκόπηση για όλα τα γράμματα και τους αριθμούς.'])]),
          el('button', { class: 'btn btn--ghost', type: 'button', id: 'open-approval', onclick: () => { close(); onOpenApproval(); } }, ['Άνοιγμα']),
        ]),
      ]),
      el('p', { class: 'hintnote' }, ['Δεν αποθηκεύεται κανένα δεδομένο παιδιού. Οι ρυθμίσεις μένουν στη συσκευή.']),
    ];
  }

  function buildLetterChips(store) {
    const isNum = store.get('case') === 'numbers';
    const title = isNum ? 'Στοχευμένοι αριθμοί' : 'Στοχευμένα γράμματα';
    const list = lettersByCase(store.get('case'));
    const sel = store.get('targetLetters');
    const all = isNum ? 'Όλοι' : 'Όλα';
    const wrap = el('div', { class: 'field' }, [el('div', { class: 'field__head' }, [
      el('span', { class: 'field__label' }, [title]),
      el('span', { class: 'field__count', id: 'target-count' }, [sel ? `${sel.length} από ${list.length}` : all]),
    ])]);
    const grid = el('div', { class: 'chips', role: 'group', 'aria-label': title });
    const quick = (id, label, active, patch) => el('button', {
      class: 'chip chip--all' + (active ? ' is-active' : ''), type: 'button', id, 'aria-pressed': String(active),
      onclick: () => { store.update(patch()); rebuild(); },
    }, [label]);
    const allBtn = quick('target-all', all, !sel, () => ({ targetLetters: null }));
    if (isNum) {
      wrap.appendChild(el('div', { class: 'quick', role: 'group', 'aria-label': 'Γρήγορη επιλογή' }, [allBtn,
        ...NUMBER_RANGES.map((range) => quick(`target-range-${range.join('-')}`, range.join('–'), isRangeSelected(range, sel),
          () => rangePatch(range, store.get('currentChar'))))]));
    } else grid.appendChild(allBtn);
    list.forEach((l) => {
      const active = sel && sel.includes(l.char);
      grid.appendChild(el('button', {
        class: 'chip' + (active ? ' is-active' : ''), type: 'button',
        id: `target-${l.case}-${l.char}`, 'aria-pressed': String(!!active),
        onclick: () => {
          let cur = store.get('targetLetters') ? [...store.get('targetLetters')] : [];
          const selecting = !cur.includes(l.char);
          if (selecting) cur.push(l.char);
          else cur = cur.filter((c) => c !== l.char);
          const next = cur.length ? cur : null;
          const patch = { targetLetters: next };
          if (selecting) {
            // Ό,τι πατάς εμφανίζεται ΑΜΕΣΩΣ στον καμβά (ο προηγούμενος «φεύγει»)·
            // τα βελάκια ◀ ▶ κυκλοφορούν ανάμεσα σε όλα τα επιλεγμένα.
            patch.currentChar = l.char;
          } else if (next && !next.includes(store.get('currentChar'))) {
            // αφαίρεσε το τρέχον → δείξε το πρώτο που απομένει
            patch.currentChar = next[0];
          }
          store.update(patch);
          rebuild();
        },
      }, [l.char]));
    });
    wrap.appendChild(grid);
    return wrap;
  }

  function open() { rebuild(); inner.scrollTop = 0; backdrop.hidden = false; focus.open(); }
  function close() { backdrop.hidden = true; focus.close(); }

  rebuild();
  return { panel, backdrop, open, close };
}
