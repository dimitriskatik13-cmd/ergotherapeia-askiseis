// ─────────────────────────────────────────────────────────────────────────────
// Pencil — ομαλή γραμμή «στυλό» με εξομάλυνση quadratic Bézier μέσω midpoints.
//
// Σχεδιάζει ΑΥΞΗΤΙΚΑ (μόνο το νέο τμήμα) ώστε να μη «σπάει» η ροή ή να γίνεται
// lag — δεν επανασχεδιάζει όλη τη διαδρομή σε κάθε κίνηση.
//
//   • Η ομαλή καμπύλη φτάνει ως τη μέση των δύο τελευταίων σημείων. Το κομμάτι
//     ως τη μύτη, μαζί με τη μικρή πρόβλεψη του browser, γράφεται σε δικό του
//     layer (tip) και σβήνει στην επόμενη κίνηση: η γραμμή δεν μένει πίσω από
//     το Pencil και η τελική μελάνη δεν αλλάζει.
//   • Με πίεση Pencil το πάχος αλλάζει σταδιακά στο μήκος της γραμμής, χωρίς
//     σκαλοπάτια. Η εξομάλυνση γίνεται ανά απόσταση, άρα το ίδιο ίχνος ζωγραφίζεται
//     ίδιο και όταν ξαναγράφεται από το ιστορικό.
// ─────────────────────────────────────────────────────────────────────────────

const WIDTH_GLIDE = 1.6;   // σε τόσα πάχη γραμμής προλαβαίνει το πάχος τη νέα πίεση
const WIDTH_STEP = 0.35;   // px: μεγαλύτερη αλλαγή πάχους μοιράζεται σε μικρά τμήματα
const MAX_AHEAD = 1.5;     // η πρόβλεψη δεν ξεπερνά τόσα πάχη γραμμής

const at = (a, c, b, t) => {
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
};

export class Pencil {
  /**
   * @param ctx canvas 2D context (ink layer)
   * @param map fieldMap (normalized→pixels)
   * @param opts { color, baseWidth(normalized), pressure(bool) }
   * @param tip canvas 2D context για το προσωρινό κομμάτι ως τη μύτη, ή null
   */
  constructor(ctx, map, opts = {}, tip = null) {
    this.ctx = ctx;
    this.tip = tip;
    this.map = map;
    this.color = opts.color || '#3a3f45';
    this.baseWidth = opts.baseWidth ?? 0.018; // normalized
    this.pressure = !!opts.pressure;
    this.pts = [];          // normalized {x,y,p}
    this.lastMid = null;    // pixel midpoint
    this.width = 0;         // το πάχος στο lastMid
    this.tipBox = null;
    this.drawing = false;
  }

  _px(p) { return { x: this.map.tx(p.x), y: this.map.ty(p.y) }; }
  _w(p) {
    const base = this.map.s(this.baseWidth);
    if (!this.pressure) return base;
    const f = 0.35 + 1.25 * Math.max(0, Math.min(1, p.p ?? 0.5));
    return base * f;
  }
  /** Το πάχος μετά από διαδρομή distance px προς την πίεση του p. */
  _glide(p, distance) {
    const target = this._w(p);
    if (!this.pressure) return target;
    return target + (this.width - target) * Math.exp(-distance / (this.map.s(this.baseWidth) * WIDTH_GLIDE));
  }

  begin(p) {
    this.drawing = true;
    this.pts = [p];
    const a = this._px(p);
    this.lastMid = a;
    this.width = this._w(p);
    // κουκκίδα έναρξης ώστε ένα απλό «ταπ» να αφήνει σημάδι
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(a.x, a.y, this.width / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _pen(ctx) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = this.color;
  }

  /** Καμπύλη a→b με έλεγχο c, από πάχος w0 σε w1. */
  _curve(ctx, a, c, b, w0, w1) {
    const parts = Math.min(24, Math.max(1, Math.ceil(Math.abs(w1 - w0) / WIDTH_STEP)));
    if (parts === 1) {
      ctx.beginPath();
      ctx.lineWidth = w1;
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(c.x, c.y, b.x, b.y);
      ctx.stroke();
      return;
    }
    let from = a;
    for (let k = 1; k <= parts; k++) {
      const to = at(a, c, b, k / parts), mid = at(a, c, b, (k - 0.5) / parts);
      ctx.beginPath();
      ctx.lineWidth = w0 + (w1 - w0) * k / parts;
      ctx.moveTo(from.x, from.y);
      // Σημείο ελέγχου ώστε το κομμάτι να περνά ακριβώς από τη μέση του.
      ctx.quadraticCurveTo(2 * mid.x - (from.x + to.x) / 2, 2 * mid.y - (from.y + to.y) / 2, to.x, to.y);
      ctx.stroke();
      from = to;
    }
  }

  /** Προσθήκη ΠΟΛΛΩΝ σημείων (π.χ. getCoalescedEvents) με ομαλή καμπύλη. */
  extend(points, ahead = []) {
    if (!this.drawing) return;
    const ctx = this.ctx;
    ctx.save();
    this._pen(ctx);
    for (const p of points) {
      const prev = this.pts[this.pts.length - 1];
      if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) < 0.0008) continue; // αγνόησε στάσιμα
      this.pts.push(p);
      const cur = this._px(p);
      const prevPx = this._px(prev);
      const mid = { x: (prevPx.x + cur.x) / 2, y: (prevPx.y + cur.y) / 2 };
      const width = this._glide(p, Math.hypot(mid.x - this.lastMid.x, mid.y - this.lastMid.y));
      this._curve(ctx, this.lastMid, prevPx, mid, this.width, width);
      this.lastMid = mid;
      this.width = width;
    }
    ctx.restore();
    this._drawTip(ahead);
  }

  /** Από το τέλος της καμπύλης ως τη μύτη, και λίγο μπροστά αν το προβλέπει ο browser. */
  _drawTip(ahead) {
    this.clearTip();
    const ctx = this.tip, last = this.pts[this.pts.length - 1];
    if (!ctx || !last) return;
    const line = [this.lastMid, this._px(last)];
    let room = this.map.s(this.baseWidth) * MAX_AHEAD;
    for (const p of ahead) {
      const from = line[line.length - 1], to = this._px(p), length = Math.hypot(to.x - from.x, to.y - from.y);
      if (!length) continue;
      const share = Math.min(1, room / length);
      line.push({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share });
      room -= length;
      if (room <= 0) break;
    }
    ctx.save();
    this._pen(ctx);
    ctx.lineWidth = this.width;
    ctx.beginPath();
    ctx.moveTo(line[0].x, line[0].y);
    for (const q of line.slice(1)) ctx.lineTo(q.x, q.y);
    ctx.stroke();
    ctx.restore();
    const reach = this.width / 2 + 2, xs = line.map((q) => q.x), ys = line.map((q) => q.y);
    const x = Math.min(...xs) - reach, y = Math.min(...ys) - reach;
    this.tipBox = [x, y, Math.max(...xs) + reach - x, Math.max(...ys) + reach - y];
  }
  clearTip() {
    if (this.tip && this.tipBox) this.tip.clearRect(...this.tipBox);
    this.tipBox = null;
  }

  end() {
    if (!this.drawing) return;
    this.clearTip();
    // κλείσιμο: τράβα ως το τελευταίο σημείο
    const last = this.pts[this.pts.length - 1];
    if (last && this.lastMid) {
      const cur = this._px(last);
      const ctx = this.ctx;
      ctx.save();
      this._pen(ctx);
      ctx.lineWidth = this.width;
      ctx.beginPath();
      ctx.moveTo(this.lastMid.x, this.lastMid.y);
      ctx.lineTo(cur.x, cur.y);
      ctx.stroke();
      ctx.restore();
    }
    this.drawing = false;
  }
}
