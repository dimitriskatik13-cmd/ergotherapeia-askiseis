// ─────────────────────────────────────────────────────────────────────────────
// Session — ο πυρήνας μιας άσκησης γραφής: ενώνει Surface + Input + Pencil +
// Tracer + Animator + Phonemes + Feedback και υλοποιεί τους 3 τρόπους:
//   demo (Δείξε μου) · trace (Ακολούθησε) · free (Ελεύθερη)
// ─────────────────────────────────────────────────────────────────────────────
import { Surface } from './engine/surface.js';
import { InputController } from './engine/input.js';
import { Pencil } from './engine/pencil.js';
import { Tracer } from './engine/tracer.js';
import { Animator } from './engine/animator.js';
import { renderGuide, letterContentBottom, letterContentCenter, drawStrokeHelp, drawNotebookLines } from './engine/guide.js';
import { wordTracer, drawInk, drawWordAround, wordPicture, wordLines } from './word.js';

const INK_COLOR = '#3a3f45';
const STALE_COLOR = '#c8c9cb'; // το INK_COLOR στο 28%, όπως το .has-stale-ink
const HELP_AFTER_MS = 5000;    // παύση χωρίς γραφή
// Διπλό πάτημα σε κουμπί: πόσο κοντά πέφτει το δεύτερο, και πόση κίνηση δείχνει ότι είναι γραφή.
const STRAY_NEAR_PX = 60, WRITING_PX = 8;
// Λέξη: τόσο έξω από το γράμμα που γράφεται τώρα, το άγγιγμα ανήκει σε άλλο γράμμα.
// Στα μικρά γράμματα αυτό θα ήταν λίγα px και θα απέκλειε και τον αριθμό ① του ίδιου του γράμματος.
const NEXT_LETTER = 0.1, NEXT_LETTER_PX = 18;

export class Session {
  constructor(container, phonemes, hintEl, feedback) {
    this.surface = new Surface(container);
    this.phonemes = phonemes;
    this.feedback = feedback;
    this.settings = null;
    this.letter = null;
    this.mode = 'trace';
    this.tracer = null;
    this.animator = null;
    this.pencil = null;
    this.completed = false;
    this.onComplete = null;       // callback(letter)
    this.word = null;             // η λέξη, ή null για σκέτο γράμμα
    this.step = 0;                // λέξη στο «Ακολούθησε»: ποιο γράμμα ή τόνος γράφεται τώρα
    this.wordInk = [];            // λέξη: η γραφή κάθε βήματος που τελείωσε
    this.wordReversed = null;     // λέξη: το πρώτο γράμμα με γραμμή ανάποδα
    this.onStep = null;           // callback(letter)
    this.input = new InputController(this.surface, {
      onDown: (p) => this._down(p),
      onMove: (ps, ahead) => this._move(ps, ahead),
      onUp: (p) => this._up(p),
      onCancel: () => this._interruptStroke(),
      onBlocked: () => this.feedback.hint('Γράφει μόνο το Pencil ✏️'),
    });
    this._tracerSnap = null;
    this._inkSnap = null;
    this._inkStale = false;   // η προσπάθεια απορρίφθηκε: η μελάνη της δεν μετρά πια
    this._armsSeen = null;
    this._helpTimer = null;
    this._helpStroke = null;  // η γραμμή που φωτίζεται ως βοήθεια
    this._quietUntil = 0;
    this._held = null;        // επαφή που ίσως είναι το δεύτερο πάτημα ενός διπλού
    this.surface.onResize(() => this._redrawAll());
  }

  applySettings(s) {
    const sizeChanged = this.settings && this.settings.letterSize !== s.letterSize;
    this.settings = s;
    // Διευρυμένη διαβάθμιση: μέγιστο ≈ γεμίζει τον καμβά, ελάχιστο ≈ κανονικό
    // γράμμα τετραδίου Α5 (βλ. Surface: το γράμμα «κουμπώνει» στη γραμμή βάσης
    // και στο ελάχιστο φτάνει ~μέση της γραμμής).
    this.surface.setPadRatio(0.02 + 0.45 * (1 - s.letterSize));
    this.input.setPenOnly(s.penOnly);
    if (this.tracer) {
      this.tracer.setStrictness(s.strictness);
      this.tracer.setToleranceFloor(12 / this.surface.map.side);
    }
    this._redrawGuide();
    if (sizeChanged && this.mode === 'demo') this.animator?.redraw();
    if (sizeChanged && this.mode !== 'demo') {
      if (this.pencil) { this._interruptStroke(true); this.input.disable(); if (!this.completed) this.input.enable(); }
      this._redrawInk();
    }
  }

  setLetter(letter) {
    this.letter = letter;
    this._start();
  }

  setMode(mode) {
    this.mode = mode;
    this._start();
  }

  /** Όρισε γράμμα (ή λέξη) ΚΑΙ mode μαζί με ΜΙΑ επανεκκίνηση. */
  configure({ letter, mode, word = null }) {
    const sameWord = word === (this.word || null);
    if (sameWord && (word || !letter || letter === this.letter) && (!mode || mode === this.mode)) return;
    this.word = word;
    if (!word && !sameWord) this.surface.setWord(null);
    if (letter && !word) this.letter = letter;
    if (mode) this.mode = mode;
    this._start();
  }

  /** (Επαν)εκκίνηση της τρέχουσας άσκησης με βάση mode/letter/settings. */
  _start() {
    if (this.word) this._openWord();
    if (!this.letter || !this.settings) return;
    this._audioAttempt = (this._audioAttempt || 0) + 1;
    this.phonemes.stop?.();
    this._stopAnim();
    if (this.word) this.surface.setContent(this.word.bottom, (this.word.top + this.word.bottom) / 2);
    else this.surface.setContent(letterContentBottom(this.letter), letterContentCenter(this.letter));
    this.surface.clear('ink');
    this.feedback.stop();
    this.feedback.clearHint();
    this.completed = false;
    this.pencil?.clearTip?.();
    this.pencil = null;
    this.inkHistory = [];
    this.activeStroke = null;
    this._setInkStale(false);
    this._armsSeen = null;

    const tracerActive = this.mode === 'trace';
    this.tracer = tracerActive ? this._newTracer() : null;
    if (this.tracer) this.tracer.setToleranceFloor(12 / this.surface.map.side);

    this._hideHelp();
    this._redrawGuide();
    this._armHelp();

    if (this.mode === 'demo') {
      this.input.disable();
      this.replayDemo();
    } else {
      this.input.enable();
    }
  }

  // ── Λέξη ───────────────────────────────────────────────────────────────────
  // Στο «Ακολούθησε» το παιδί γράφει ένα γράμμα τη φορά, με τον κανονικό του έλεγχο.
  // Στην επίδειξη και στην ελεύθερη γραφή όλη η λέξη είναι ένα σχήμα.
  _openWord() { this.wordInk = []; this.wordReversed = null; this._placeStep(0); }
  _placeStep(step) {
    const now = this.mode === 'trace' ? this.word.steps[step] : null;
    this.step = step;
    this.letter = now ? now.letter : this.word.whole;
    this.surface.setWord({ width: this.word.width, height: this.word.bottom - this.word.top, off: now ? now.off : 0 });
  }
  _newTracer() {
    return this.word ? wordTracer(this.letter, this.settings.strictness) : new Tracer(this.letter, this.settings.strictness);
  }
  /** Το γράμμα έγινε: η γραφή του μένει στη θέση του και σειρά έχει το επόμενο. false στο τελευταίο. */
  _nextStep() {
    if (!this.word || this.mode !== 'trace') return false;
    this.wordInk[this.step] = this.inkHistory;
    if (!this.wordReversed && this.tracer.reversed?.length) this.wordReversed = { letter: this.letter.plain || this.letter, lines: this.tracer.reversed };
    if (this.step >= this.word.steps.length - 1) return false;
    this._placeStep(this.step + 1);
    this.inkHistory = [];
    this._armsSeen = null;
    this._setInkStale(false);
    this.tracer = this._newTracer();
    this.tracer.setToleranceFloor(12 / this.surface.map.side);
    this.feedback.clearHint();
    this._hideHelp();
    this.surface.clear('ink');
    this._redrawGuide();
    this._armHelp();
    this.onStep?.(this.letter);
    return true;
  }
  /** Άγγιγμα πάνω σε άλλο γράμμα της λέξης: δεν γράφει, για να μη χαλάσει ό,τι έχει ήδη γίνει στο τωρινό. */
  _onOtherLetter(p) {
    if (!this.word || this.mode !== 'trace') return false;
    const { steps, chars } = this.word, { index, left, right } = steps[this.step];
    const beside = Math.max(NEXT_LETTER, NEXT_LETTER_PX / this.surface.map.side);
    // Πριν από το πρώτο και μετά το τελευταίο γράμμα δεν υπάρχει άλλο να χαλάσει.
    return (index > 0 && p.x < left - beside) || (index < chars - 1 && p.x > right + beside);
  }
  /** Η γραφή όλης της λέξης, με τη θέση κάθε κομματιού. */
  _wordParts() {
    if (this.mode !== 'trace') return [{ off: 0, ink: this.inkHistory }];
    return this.word.steps.map(({ off }, i) => ({ off, ink: this.wordInk[i] || [] }));
  }

  _effectiveLevel() {
    if (this.mode === 'demo' || this.mode === 'trace') return 1;
    if (this.mode === 'free') return 4;
    return 1;
  }

  _redrawGuide() {
    if (!this.letter || !this.settings) return;
    const surf = this.surface;
    surf.clear('guide');
    if (this.word) {
      // Οι γραμμές κάτω από όλα, μετά οι άλλες θέσεις, και το τωρινό γράμμα από πάνω.
      drawNotebookLines(surf.ctx('guide'), surf.w, surf.h, surf.lineMap, this.letter.zones, wordLines(this.settings.lines));
      if (this.mode === 'trace') drawWordAround(surf.ctx('guide'), surf.wordMap, this.word, this.step, this.wordInk);
    }
    renderGuide(surf.ctx('guide'), surf.w, surf.h, this.letter, {
      // Βέλη και αριθμοί σε όλη τη λέξη μαζί θα την έκρυβαν: στην επίδειξη φαίνεται μόνο το σχήμα.
      ...(this.word && this.mode === 'demo' ? { force: { guide: true } } : {}),
      map: surf.map,
      lineMap: surf.lineMap,
      level: this._effectiveLevel(),
      lines: this.word ? 'none' : this.settings.lines,
    });
    this._drawHelp();
  }

  // ── Βοήθεια που φαίνεται ───────────────────────────────────────────────────
  // Στο λάθος, ή μετά από παύση, φωτίζεται η γραμμή που λείπει με τον αριθμό της.
  // Φεύγει μόλις ξαναγράψει το παιδί. Μόνο στο «Ακολούθησε».
  _armHelp() {
    clearTimeout(this._helpTimer);
    if (!this.tracer || this.completed) return;
    this._helpTimer = setTimeout(() => this._showHelp(), HELP_AFTER_MS);
    this._helpTimer.unref?.();   // μόνο στα τεστ (Node)
  }
  _showHelp() {
    clearTimeout(this._helpTimer);
    if (!this.tracer || this.completed || this.pencil) return;
    const missing = this.tracer.missing;
    this._helpStroke = missing >= 0 ? missing : null;
    this._drawHelp();
  }
  _hideHelp() {
    clearTimeout(this._helpTimer);
    if (this._helpStroke == null) return;
    this._helpStroke = null;
    this._drawHelp();
  }
  _drawHelp() {
    const layer = this.surface.layers?.help;
    if (!layer) return;
    this.surface.clear('help');
    layer.classList.toggle('is-on', this._helpStroke != null);
    if (this._helpStroke != null) drawStrokeHelp(this.surface.ctx('help'), this.letter, this.surface.map, this._helpStroke);
  }

  /**
   * Μετά από κουμπί: το δεύτερο πάτημα ενός διπλού πέφτει στο ίδιο σημείο του χαρτιού.
   * Εκεί η επαφή περιμένει μόλις ξεκινήσει κίνηση: τότε γράφει ολόκληρη, από την αρχή της.
   */
  ignoreStrayTap(click) { this._quietUntil = performance.now() + 400; this._quietAt = { x: click.clientX, y: click.clientY }; }
  _maybeStrayTap(p) {
    if (!(performance.now() < this._quietUntil)) return false;
    return this._px(p, this.surface.toNorm(this._quietAt.x, this._quietAt.y)) < STRAY_NEAR_PX;
  }
  _px(a, b) { return Math.hypot(a.x - b.x, a.y - b.y) * this.surface.map.side; }

  _redrawInk() {
    this.surface.clear('ink');
    drawInk(this.surface.ctx('ink'), this.surface.map, this.inkHistory || [], STALE_COLOR);
  }

  _redrawAll() {
    if (this.tracer) this.tracer.setToleranceFloor(12 / this.surface.map.side);
    this._redrawGuide();
    if (this.mode === 'demo') this.replayDemo();
    else {
      // Finished strokes are stored in letter coordinates, so rotation/resizing
      // preserves both the visible handwriting and the matching tracer progress.
      if (this.pencil) {
        this._interruptStroke(true);
        this.input.disable();
        if (!this.completed) this.input.enable();
      }
      this._redrawInk();
      if (this.completed) this.feedback?.showCompleted?.(this.letter, this.inkHistory, this._wordPicture());
    }
  }

  // ── Input → Pencil + Tracer ────────────────────────────────────────────────
  _down(p) {
    this._held = null;
    if (this.completed) return;
    if (this._maybeStrayTap(p)) { this._held = [p]; return; }
    if (this._onOtherLetter(p)) {
      this.feedback.hint(this.letter.marks ? (this.letter.strokes[this.tracer.active].dot ? 'Πρώτα οι τελείες 🙂' : 'Πρώτα ο τόνος 🙂') : `Πρώτα τελείωσε το ${this.letter.char} 🙂`);
      this._showHelp();
      return;
    }
    this._beginStroke(p);
  }

  _beginStroke(p) {
    this._hideHelp();
    // Στιγμιότυπο ΠΡΙΝ την πινελιά — αν αποδειχθεί «παλάμη» (έρθει Pencil ή
    // pointercancel), αναιρείται πλήρως: μελάνη ΚΑΙ πρόοδος ιχνηλάτησης.
    this._tracerSnap = this.tracer ? this.tracer.snapshot() : null;
    this._inkSnap = { history: this.inkHistory, stale: this._inkStale, arms: this._armsSeen };
    // Η απορριφθείσα προσπάθεια έμεινε αχνή ως εδώ. Η νέα γραφή ξεκινά καθαρή,
    // όπως ακριβώς ξεκινά από την αρχή και ο έλεγχος.
    if (this._inkStale) {
      this.inkHistory = [];
      this.surface.clear('ink');
      this._setInkStale(false);
    } else if (this.inkHistory.some((stroke) => stroke.stale)) {
      this.inkHistory = this.inkHistory.filter((stroke) => !stroke.stale);
      this._redrawInk();
    }
    let hint = null;
    if (this.tracer) {
      hint = this.tracer.beginTouch(p);
      this._dropRearmedInk();
    }
    this.pencil = new Pencil(this.surface.ctx('ink'), this.surface.map, {
      color: INK_COLOR,
      baseWidth: this.settings.penWidth,
      pressure: this.settings.pressure,
    }, this.surface.layers?.tip ? this.surface.ctx('tip') : null);
    this.activeStroke = {points:[{...p}],opts:{color:INK_COLOR,baseWidth:this.settings.penWidth,pressure:this.settings.pressure},group:this.tracer?.active};
    this.pencil.begin(p);
    this.feedback.clearHint();
    if (this.tracer) {
      this.tracer.feed([p]);           // το σημείο εκκίνησης μετράει στην κάλυψη
      if (hint && hint.msg) this.feedback.hint(hint.msg);
    }
  }

  _move(ps, ahead = []) {
    if (this._held) {
      this._held.push(...ps);
      const [first, ...rest] = this._held;
      if (!rest.some((p) => this._px(p, first) >= WRITING_PX)) return;
      this._held = null;
      this._beginStroke(first);
      ps = rest;
    }
    if (!this.pencil) return;
    this.pencil.extend(ps, ahead);
    if (this.activeStroke) this.activeStroke.points.push(...ps.map(p=>({...p})));
    // Συγκεντρώνουμε κάλυψη ΧΩΡΙΣ να ολοκληρώνουμε εδώ — η ολοκλήρωση κρίνεται
    // μόνο στο σήκωμα του χεριού (ώστε να μην παίζει το φώνημα ενώ ακόμα γράφει).
    if (this.tracer) this.tracer.feed(ps);
  }

  _up(p) {
    if (this._held) this._move([p]);
    this._held = null;
    if (!this.pencil) return;
    this.pencil.extend([p]); // Include the actual lift position, even without a final move event.
    this.pencil.end();
    const finished = this.activeStroke;
    if (finished) {
      finished.points.push({...p});
      this.inkHistory.push(finished);
      this.activeStroke = null;
    }
    this.pencil = null;
    this._tracerSnap = null;           // η πινελιά «έκατσε» — δεν αναιρείται πια
    this._inkSnap = null;
    if (this.tracer && !this.completed) {
      this.tracer.feed([p]);           // το τελικό σημείο μετράει στην κάλυψη
      const r = this.tracer.endTouch();
      this._dropRearmedInk(finished);
      if (r && r.type === 'complete') this._completeInternal();
      else {
        if (r && r.restart) this._setInkStale(true);
        // Αριθμοί: γραμμή ανάποδα ή αλλού δεν μετρά, άρα ξεθωριάζει. Οι σωστές μένουν σκούρες.
        if (r && r.stray && finished) { finished.stale = true; this._redrawInk(); }
        if (r && r.msg) { this.feedback.hint(r.msg); this._showHelp(); }
        else this._armHelp();
      }
    }
  }

  // ── Η μελάνη ακολουθεί την πρόοδο του ελέγχου ──────────────────────────────
  // Ό,τι φαίνεται σκούρο στο χαρτί μετρά. Όταν ο έλεγχος ξεκινά από την αρχή,
  // η παλιά μελάνη δεν μένει να δείχνει ένα «έτοιμο» γράμμα που δεν εγκρίνεται.
  _setInkStale(stale) {
    this._inkStale = stale;
    this.surface.el.classList.toggle('has-stale-ink', stale);
  }

  /** Αριθμοί: κίνηση που ξαναρχίζει αφήνει πίσω τη μελάνη της παλιάς απόπειρας. */
  _dropRearmedInk(current = null) {
    const arms = this.tracer.arms;
    if (!arms) return;
    const seen = this._armsSeen || [];
    const rearmed = new Set(arms.flatMap((count, i) => (count !== (seen[i] || 0) ? [i] : [])));
    this._armsSeen = arms.slice();
    const kept = this.inkHistory.filter((stroke) => stroke === current || !rearmed.has(stroke.group));
    if (kept.length === this.inkHistory.length) return;
    this.inkHistory = kept;
    this._redrawInk();
  }

  // ── Αναίρεση τυχαίας πινελιάς (παλάμη / pointercancel) ─────────────────────
  // Keep real handwriting on capture loss/rotation. Only a cancelled touch
  // (potential palm) is rolled back. Interruption never approves the letter.
  _interruptStroke(preserveTouch = false) {
    this._held = null;
    if (!this.pencil) return;
    // Μισός τόνος δεν κρίνεται ποτέ, άρα δεν μένει σκούρος στο χαρτί.
    if (this.letter?.marks || (!preserveTouch && !['pen', 'mouse'].includes(this.activeStroke?.points[0]?.type))) {
      this._cancelStroke();
      return;
    }
    this.pencil.end();
    if (this.activeStroke) this.inkHistory.push(this.activeStroke);
    this.activeStroke = null;
    this.pencil = null;
    this._tracerSnap = null;
    this._inkSnap = null;
    if (this.tracer) this.tracer.touchAllowed = false;
    this.feedback.clearHint();
  }

  _cancelStroke() {
    if (!this.pencil) return;
    this.activeStroke = null;
    this.pencil.clearTip?.();
    this.pencil = null;
    if (this.tracer && this._tracerSnap) this.tracer.restore(this._tracerSnap);
    this._tracerSnap = null;
    // Το άγγιγμα δεν έγινε ποτέ: γυρίζει πίσω και ό,τι καθάρισε ξεκινώντας.
    if (this._inkSnap) {
      this.inkHistory = this._inkSnap.history;
      this._armsSeen = this._inkSnap.arms;
      this._setInkStale(this._inkSnap.stale);
      this._inkSnap = null;
    }
    // Οι τελειωμένες πινελιές ξαναγράφονται από το ιστορικό· η ακυρωμένη όχι.
    this._redrawInk();
    this.feedback.clearHint();
    this._armHelp();
  }

  // ── Ολοκλήρωση ──────────────────────────────────────────────────────────────
  _completeInternal() {
    if (this.completed) return;
    if (this._nextStep()) return;
    this.completed = true;
    this._hideHelp();
    this.input.disable();
    this.feedback.clearHint();
    this._celebrate();          // ΧΩΡΙΣ ήχο — το φώνημα παίζει ΜΟΝΟ με το κουμπί 🔊
    if (this.onComplete) this.onComplete(this.letter);
  }

  /** Κουμπί «Ολοκλήρωση» (✓) του θεραπευτή — διακριτική επιβράβευση ΧΩΡΙΣ ήχο. */
  completeByTherapist() {
    if (this.completed) return;
    this._interruptStroke(true);   // το δάχτυλο είναι ακόμη κάτω: η γραμμή του μένει στη γραφή
    this.completed = true;
    this._hideHelp();
    this.input.disable();
    this.feedback.clearHint();
    this._stopAnim();
    this._setInkStale(false);
    this._celebrate();
    if (this.onComplete) this.onComplete(this.letter);
  }

  /** Οι γραμμές (από 0) του ολοκληρωμένου γράμματος που γράφτηκαν ανάποδα από τα βέλη. */
  get reversedLines() { return this.completed && this.tracer?.reversed || []; }

  _celebrate() {
    this.feedback.celebrate(this.letter, this.inkHistory, this._wordPicture());
  }
  _wordPicture() { return this.word ? (side) => wordPicture(this.word, this._wordParts(), side, this.settings.lines) : null; }

  /** Ποιο γράμμα είχε γραμμή ανάποδα. Στη λέξη, το πρώτο που βρέθηκε. */
  get directionNote() {
    if (!this.word) return { letter: this.letter, lines: this.reversedLines };
    return this.completed && this.wordReversed || { letter: this.letter, lines: [] };
  }

  /** Το ΜΟΝΟ σημείο που παίζει φώνημα: το κουμπί 🔊 Φώνημα του θεραπευτή. */
  async repeatPhoneme() {
    if (!this.letter) return;
    const letter = this.letter;
    const attempt = this._audioAttempt = (this._audioAttempt || 0) + 1;
    this.feedback.clearHint();
    const played = await this.phonemes.play(letter.phonemeAudio);
    if (played === false && attempt === this._audioAttempt && letter === this.letter) {
      this.feedback.hint('Δεν ακούστηκε ο ήχος. Πάτησε ξανά.');
    }
    return played;
  }

  clearInk() {
    this._audioAttempt = (this._audioAttempt || 0) + 1;
    this.phonemes.stop?.();
    this.input.disable();
    this.pencil?.clearTip?.();
    this.pencil = null;
    this.activeStroke = null;
    this.inkHistory = [];
    if (this.word) {   // «Καθαρισμός»: η λέξη από την αρχή
      this._openWord();
      this.tracer = this.tracer && this._newTracer();
      this.tracer?.setToleranceFloor(12 / this.surface.map.side);
      this.onStep?.(this.letter);
    }
    this._stopAnim();
    this.surface.clear('ink');
    this.feedback.stop();
    this.feedback.clearHint();
    this.completed = false;
    this._setInkStale(false);
    this._armsSeen = null;
    if (this.tracer) this.tracer.reset();
    if (this.mode !== 'demo') this.input.enable();
    this._hideHelp();
    this._redrawGuide();
    this._armHelp();
  }

  replayDemo() {
    if (!this.letter) return;
    this._stopAnim();
    this.surface.clear('ink');
    this.completed = false;
    this.animator = new Animator(this.surface, this.letter, {
      color: INK_COLOR,
      baseWidth: Math.max(this.settings.penWidth, 0.02),
      speed: this.settings.animSpeed,
    });
    this.animator.play(() => { /* μένει στην οθόνη */ });
  }

  _stopAnim() { if (this.animator) { this.animator.stop(); this.animator = null; } }
}
