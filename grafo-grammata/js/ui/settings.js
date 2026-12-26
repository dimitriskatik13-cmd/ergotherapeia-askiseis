// ─────────────────────────────────────────────────────────────────────────────
// Settings panel — διακριτικό πάνελ ρυθμίσεων θεραπευτή (κουμπί ⚙️).
// Στοχευμένα γράμματα · επίπεδο βοήθειας · αυστηρότητα · διαβάθμιση (πάχος,
// πίεση, μέγεθος, γραμμές, ταχύτητα) · δεξιόχειρας/αριστερόχειρας.
// Γράφει κατευθείαν στο store· το main.js αντιδρά μέσω subscribe.
// ─────────────────────────────────────────────────────────────────────────────
import { el, clear, modalFocus } from './dom.js';
import { lettersByCase } from '../letters/index.js';

const settingId = (label) => `setting-${label.trim().replace(/\s+/g, '-').replace(/[()]/g, '')}`;

function segmented(label, options, getValue, onPick) {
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
  return el('div', { class: 'field' }, [el('label', { class: 'field__label' }, [label]), seg]);
}

function slider(label, lo, hi, getValue, onInput, fmt) {
  const id = settingId(label);
  const input = el('input', {
    type: 'range', min: '0', max: '1000', value: String(Math.round(toUnit(getValue()) * 1000)),
    class: 'slider', id, 'aria-valuetext': `${Math.round(toUnit(getValue()) * 100)}%`,
  });
  const ends = el('div', { class: 'field__ends' }, [el('span', {}, [lo]), el('span', {}, [hi])]);
  input.addEventListener('input', () => {
    const v = parseInt(input.value, 10) / 1000;
    input.setAttribute('aria-valuetext', `${Math.round(v * 100)}%`);
    onInput(v);
  });
  return el('div', { class: 'field' }, [el('label', { class: 'field__label', for: id }, [label]), input, ends]);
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

/** Ομάδα ρυθμίσεων: τίτλος και λευκή κάρτα. */
function group(title, fields) {
  return el('section', { class: 'set-group', 'aria-label': title }, [
    el('h3', { class: 'set-group__title' }, [title]), el('div', { class: 'set-card' }, fields),
  ]);
}

export function buildSettings({ store, icon, onOpenApproval }) {
  const panel = el('aside', { class: 'panel', id: 'panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'settings-title', 'aria-hidden': 'true', tabindex: '-1' });
  const backdrop = el('button', {class:'settings-backdrop',type:'button','aria-label':'Κλείσιμο ρυθμίσεων',tabindex:'-1'});
  backdrop.hidden = true;
  backdrop.addEventListener('click', close);
  const inner = el('div', { class: 'panel__inner' });
  const resetBtn = el('button', {
    class: 'reset-settings', type: 'button', id: 'settings-reset',
    onclick: () => { store.resetPreferences(); rebuild(); doneBtn.focus({ preventScroll: true }); },
  }, [icon('ic-refresh'), 'Επαναφορά']);
  const doneBtn = el('button', { class: 'btn btn--correct', type: 'button', id: 'settings-done', onclick: () => close() }, [icon('ic-check'), 'Έτοιμο']);
  panel.append(
    el('div', { class: 'panel__head' }, [
      el('h2', { class: 'panel__title', id: 'settings-title' }, [icon('ic-sliders'), 'Ρυθμίσεις θεραπευτή']),
      el('button', { class: 'icon-btn', id: 'settings-close', type: 'button', 'aria-label': 'Κλείσιμο', onclick: () => close() }, ['✕']),
    ]),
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

    // The home menu selects letters or numbers; letter settings select case.
    const caseField = isNum ? [] : [segmented('Σετ',
      [{ label: 'Πεζά', value: 'lower' }, { label: 'Κεφαλαία', value: 'upper' }],
      () => store.get('case'),
      (v) => {
        if (v === store.get('case')) return;
        const first = lettersByCase(v)[0].char;
        store.update({ case: v, targetLetters: null, currentChar: first });
        rebuild();
      })];
    inner.appendChild(group(isNum ? 'Αριθμοί' : 'Γράμματα', [
      ...caseField,
      buildLetterChips(store),
      segmented(isNum ? 'Επαναλήψεις ανά αριθμό' : 'Επαναλήψεις ανά γράμμα',
        [{ label: '1', value: 1 }, { label: '3', value: 3 }, { label: '5', value: 5 }],
        () => store.get('reps'), (v) => store.set('reps', v)),
    ]));

    // Μέγεθος: το ελάχιστο ≈ κανονικό γράμμα σε τετράδιο Α5.
    inner.appendChild(group('Δυσκολία', [
      slider(isNum ? 'Αυστηρότητα ελέγχου' : 'Ακρίβεια σχήματος', 'Χαλαρή', 'Αυστηρή',
        () => store.get('strictness'), (v) => store.set('strictness', v)),
      slider(isNum ? 'Μέγεθος αριθμού' : 'Μέγεθος γράμματος', 'Τετράδιο Α5', 'Μεγάλο',
        () => store.get('letterSize'), (v) => store.set('letterSize', v)),
      segmented('Γραμμές τετραδίου',
        [{ label: 'Καμία', value: 'none' }, { label: 'Απλή', value: 'single' }, { label: 'Διπλή', value: 'double' }],
        () => store.get('lines'), (v) => store.set('lines', v)),
      slider('Πάχος γραμμής', 'Λεπτό', 'Παχύ',
        () => (store.get('penWidth') - 0.008) / (0.034 - 0.008),
        (v) => store.set('penWidth', 0.008 + v * (0.034 - 0.008))),
      slider('Ταχύτητα επίδειξης', 'Αργή', 'Γρήγορη',
        () => store.get('animSpeed'), (v) => store.set('animSpeed', v)),
    ]));

    inner.appendChild(group('Χέρι και Pencil', [
      segmented('Χέρι γραφής',
        [{ label: 'Αριστερό', value: 'left' }, { label: 'Δεξί', value: 'right' }],
        () => store.get('hand'), (v) => store.set('hand', v)),
      toggle('Μόνο Pencil', 'Το δάχτυλο και η παλάμη δεν αφήνουν σημάδι.', icon('ic-pencil'),
        () => store.get('penOnly'), (v) => store.set('penOnly', v)),
      toggle('Απόκριση πίεσης', 'Η γραμμή παχαίνει όταν το παιδί πιέζει το Pencil.', icon('ic-weight'),
        () => store.get('pressure'), (v) => store.set('pressure', v)),
    ]));

    inner.appendChild(group('Για τον θεραπευτή', [
      el('div', { class: 'field field--row' }, [
        el('span', { class: 'field__text' }, [el('span', { class: 'field__label' }, ['Φορά γραφής']), el('span', { class: 'field__desc' }, ['Προεπισκόπηση για όλα τα γράμματα και τους αριθμούς.'])]),
        el('button', { class: 'btn btn--ghost', type: 'button', id: 'open-approval', onclick: () => { close(); onOpenApproval(); } }, ['Άνοιγμα']),
      ]),
    ]));

    inner.appendChild(el('p', { class: 'hintnote' }, ['Δεν αποθηκεύεται κανένα δεδομένο παιδιού. Οι ρυθμίσεις μένουν στη συσκευή.']));
    syncReset();
    if (restoreId) (document.getElementById(restoreId) || panel.querySelector('.icon-btn')).focus({ preventScroll: true });
    inner.scrollTop = scrollTop;
  }

  function buildLetterChips(store) {
    const isNum = store.get('case') === 'numbers';
    const wrap = el('div', { class: 'field' }, [el('label', { class: 'field__label' }, [isNum ? 'Στοχευμένοι αριθμοί' : 'Στοχευμένα γράμματα'])]);
    const grid = el('div', { class: 'chips', role: 'group', 'aria-label': isNum ? 'Στοχευμένοι αριθμοί' : 'Στοχευμένα γράμματα' });
    const list = lettersByCase(store.get('case'));
    const sel = store.get('targetLetters');
    const allBtn = el('button', {
      class: 'chip chip--all' + (!sel ? ' is-active' : ''), type: 'button',
      id: 'target-all', 'aria-pressed': String(!sel),
      onclick: () => { store.update({ targetLetters: null }); rebuild(); },
    }, ['Όλα']);
    grid.appendChild(allBtn);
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
