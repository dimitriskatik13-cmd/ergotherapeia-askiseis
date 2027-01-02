// ─────────────────────────────────────────────────────────────────────────────
// Surface — διαχειρίζεται δύο στοιβαγμένα canvases με σωστό devicePixelRatio
// scaling (καθαρή γραμμή σε Retina) και κοινή αντιστοίχιση normalized↔pixels:
//   guide  : γραμμές τετραδίου, αχνός οδηγός, αριθμοί, βέλη (στατικό)
//   help   : η γραμμή που λείπει, όταν το παιδί χρειάζεται βοήθεια
//   ink    : η γραφή του παιδιού + animation «μολυβιού»
//   tip    : το τελευταίο κομμάτι της γραμμής ως τη μύτη, ξαναγράφεται σε κάθε κίνηση
// ─────────────────────────────────────────────────────────────────────────────
export class Surface {
  constructor(container) {
    this.el = container;
    this.layers = {};
    ['guide', 'help', 'ink', 'tip'].forEach((name, i) => {
      const cv = document.createElement('canvas');
      cv.className = `surf-layer surf-${name}`;
      cv.style.zIndex = String(i + 1);
      this.el.appendChild(cv);
      this.layers[name] = cv;
    });
    this.dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    this.w = 0; this.h = 0;
    this.map = null;
    this.padRatio = 0.08;
    this.contentBottom = 1;
    this.contentCenter = 0.5;
    this.word = null;
    this._onResize = null;
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(this.el);
    this.resize();
  }

  setPadRatio(p) { this.padRatio = p; this._recomputeMap(); }

  /** Πού φτάνει κάτω το γράμμα και ποιο ύψος του πεδίου του έρχεται στη μέση του χαρτιού. */
  setContent(bottom, center = 0.5) { this.contentBottom = this.word ? bottom : Math.max(1, bottom); this.contentCenter = center; this._recomputeMap(); }

  /** Λέξη: πόσο πλατιά είναι και πού αρχίζει το γράμμα που γράφεται τώρα, σε μονάδες γράμματος. null για σκέτο γράμμα. */
  setWord(word) { this.word = word; this._recomputeMap(); }

  _recomputeMap() {
    if (!(this.w > 0 && this.h > 0)) return;
    const minWH = Math.min(this.w, this.h);
    // Πλευρά του «τετραγώνου» του γράμματος από το μέγεθος (slider),
    // με απόλυτο ελάχιστο ώστε το μικρότερο γράμμα ≈ κανονικό γράμμα τετραδίου Α5.
    let side = (1 - 2 * this.padRatio) * minWH;
    side = Math.max(56, Math.min(side, minWH * 0.96));
    if (this.word) side = Math.min(side, this.h * 0.96 / this.word.height, (this.w - 2 * Math.min(44, this.w * 0.06)) / (this.word.width + 0.08));   // όλη η λέξη χωρά στο πλάτος, με χώρο για τον αριθμό του πρώτου γράμματος
    // Οι γραμμές τετραδίου ακολουθούν το γράμμα, αλλά «παγώνουν» σε ρεαλιστικό
    // ελάχιστο (σαν χάρακα τετραδίου). Έτσι στα μικρά μεγέθη το γράμμα ΔΕΝ γεμίζει
    // όλη τη γραμμή — στο ελάχιστο φτάνει περίπου ως τη μέση της.
    // Στη λέξη οι γραμμές μένουν πάντα στο ύψος των γραμμάτων: όλα πατούν στην ίδια ευθεία.
    const lineSide = this.word ? side : Math.max(side, Math.min(112, minWH * 0.8));
    const BASELINE = 0.82; // κοινή γραμμή βάσης γράμματος/γραμμών
    const oxL = (this.w - lineSide) / 2;
    // Το κέντρο του γράμματος στη μέση του χαρτιού. Ό,τι κατεβαίνει χαμηλά (γ) ανεβαίνει όσο χρειάζεται για να χωρά.
    const bottom = BASELINE * lineSide + (this.contentBottom - BASELINE) * side;
    const oyL = Math.min(this.h / 2 - (this.contentCenter ?? 0.5) * lineSide, this.h * 0.985 - bottom);
    const start = this.word ? (this.w - this.word.width * side) / 2 : 0;
    const ox = this.word ? start + this.word.off * side : (this.w - side) / 2;
    const oy = oyL + BASELINE * (lineSide - side); // ευθυγράμμιση baseline
    this._om = { x: ox, y: oy };
    this.map = { side, tx: (x) => ox + x * side, ty: (y) => oy + y * side, s: (v) => v * side };
    this.wordMap = this.word ? { ...this.map, tx: (x) => start + x * side } : null;
    this.lineMap = { side: lineSide, tx: (x) => oxL + x * lineSide, ty: (y) => oyL + y * lineSide, s: (v) => v * lineSide };
  }

  ctx(name) { return this.layers[name].getContext('2d'); }

  resize() {
    const rect = this.el.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    for (const name of Object.keys(this.layers)) {
      const cv = this.layers[name];
      cv.width = Math.round(w * this.dpr);
      cv.height = Math.round(h * this.dpr);
      cv.style.width = w + 'px';
      cv.style.height = h + 'px';
      const ctx = cv.getContext('2d');
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
    this._recomputeMap();
    if (this._onResize) this._onResize();
  }

  onResize(cb) { this._onResize = cb; }

  /** Καθαρισμός ενός layer (σε CSS pixels). */
  clear(name) {
    const ctx = this.ctx(name);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.layers[name].width, this.layers[name].height);
    ctx.restore();
  }

  /** Event client coords → normalized πεδίο [0,1]² (μπορεί να βγει εκτός [0,1]). */
  toNorm(clientX, clientY) {
    const rect = this.el.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    return { x: (px - this._om.x) / this.map.side, y: (py - this._om.y) / this.map.side };
  }

  destroy() { this._ro.disconnect(); }
}
