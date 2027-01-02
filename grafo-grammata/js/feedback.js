// Same two-second visual reward as Χτίζω πρόταση, with the completed ink
// retained on the far right until the next letter or an explicit clear.
import { drawGuideLetter, GUIDE_WIDTH } from './engine/guide.js';

// Το πιο παχύ σημείο της γραμμής με πίεση Pencil, ως προς το βασικό πάχος (βλ. Pencil._w).
const PRESSURE_REACH = 1.6;

export class Feedback {
  constructor(surface, hintEl) {
    this.surface = surface;
    this.hintEl = hintEl;
    this._hintTimer = null;
    this._rewardTimer = null;
    this._layer = null;
    this._preview = null;
  }

  hint(msg) {
    if (!this.hintEl) return;
    this.hintEl.textContent = msg;
    this.hintEl.classList.add('is-visible');
    clearTimeout(this._hintTimer);
    this._hintTimer = setTimeout(() => this.clearHint(), 2200);
  }
  clearHint() {
    clearTimeout(this._hintTimer);
    this._hintTimer = null;
    if (this.hintEl) {
      this.hintEl.classList.remove('is-visible');
      this.hintEl.textContent = '';
    }
  }

  /**
   * Device-pixel box around the model and the ink, taken from their points.
   * Reading every pixel of a Retina canvas to find it stalled the reward.
   */
  _bounds(letter, strokes) {
    const { map, dpr } = this.surface, ink = this.surface.layers.ink;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    const grow = (points, reach) => {
      for (const p of points) {
        const x = map.tx(p.x), y = map.ty(p.y);
        left = Math.min(left, x - reach); right = Math.max(right, x + reach);
        top = Math.min(top, y - reach); bottom = Math.max(bottom, y + reach);
      }
    };
    for (const stroke of letter.strokes) grow(stroke.points, map.s(GUIDE_WIDTH) / 2);
    for (const stroke of strokes) {
      grow(stroke.points, map.s(stroke.opts?.baseWidth ?? 0.018) * (stroke.opts?.pressure ? PRESSURE_REACH : 1) / 2);
    }
    const pad = 4;
    left = Math.max(0, Math.floor(left * dpr) - pad); top = Math.max(0, Math.floor(top * dpr) - pad);
    right = Math.min(ink.width, Math.ceil(right * dpr) + pad); bottom = Math.min(ink.height, Math.ceil(bottom * dpr) + pad);
    return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
  }

  /** word: στις λέξεις, η συνάρτηση που ζωγραφίζει ολόκληρη τη λέξη με τη γραφή του παιδιού. */
  showCompleted(letter, strokes = [], word = null) {
    this._preview?.remove();
    const ink = this.surface.layers.ink;
    const box = this.surface.map && !word ? this._bounds(letter, strokes) : null;
    const canvas = document.createElement('canvas'), picture = word?.(this.surface.map.side);
    if (picture) {
      const { dpr } = this.surface;
      canvas.width = Math.round(picture.width * dpr); canvas.height = Math.round(picture.height * dpr);
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      picture.draw(ctx);
    } else if (box) {
      // Draw the original model and the child's ink in the SAME coordinate
      // system, cropped to their union. Never move/scale either independently.
      canvas.width = box.width; canvas.height = box.height;
      const ctx = canvas.getContext('2d');
      ctx.translate(-box.left, -box.top);
      ctx.save();
      ctx.scale(this.surface.dpr, this.surface.dpr);
      drawGuideLetter(ctx, letter, this.surface.map);
      ctx.restore();
      ctx.drawImage(ink, 0, 0);
    } else {
      // A temporarily hidden/resizing surface can be empty. It is redrawn on show.
      canvas.width = canvas.height = 1;
    }
    const preview = document.createElement('div');
    preview.className='completed-letter'+(word?' is-word':'');preview.setAttribute('role','img');
    preview.setAttribute('aria-label',`Ολοκληρώθηκε: ${picture?.text ?? letter.char}`);
    preview.setAttribute('aria-description','Αρχικό πρότυπο με τη γραφή του παιδιού από πάνω');
    preview.append(canvas);this.surface.el.append(preview);
    this.surface.el.classList.add('has-completion-preview');this._preview=preview;
  }

  celebrate(letter, strokes = [], word = null) {
    this.stop();
    this.showCompleted(letter, strokes, word);
    this._preview.classList.add('is-new');
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,colors=['#8DC63F','#00AEEF','#F7941D','#ED1C24'];
    const layer=document.createElement('div');layer.className='success-celebration'+(reduced?' reduced':'');
    layer.setAttribute('role','status');layer.setAttribute('aria-live','polite');
    layer.innerHTML='<span class="success-text">Μπράβο!</span><div class="success-emblem" aria-hidden="true"><span class="success-check"><svg viewBox="0 0 24 24"><path d="m5.5 12.5 4.3 4.3L18.5 8"/></svg></span><strong></strong></div>';
    [...'Μπράβο!'].forEach((letter,i)=>{const span=document.createElement('span');span.textContent=letter;span.style.color=colors[i%4];span.style.setProperty('--i',i);layer.querySelector('strong').append(span);});
    document.body.append(layer);
    // Στον άδειο χώρο του χαρτιού: αριστερά από την ολοκληρωμένη γραφή, στο κινητό πάνω από αυτήν.
    const paper=this.surface.el.getBoundingClientRect(),shown=this._preview.getBoundingClientRect(),phone=innerWidth<=600;
    const right=phone||word?paper.right:shown.left,width=right-paper.left,clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
    layer.style.setProperty('--x',Math.round(paper.left+width/2)+'px');
    layer.style.setProperty('--y',Math.round(paper.top+paper.height*(word?.66:phone?.28:.5))+'px');
    // Κομφετί από τις δύο κάτω γωνίες του χαρτιού, πάντα κάτω από τη λέξη και αριστερά από τη γραφή.
    const side=width/2-24,base=paper.top+paper.height*.95,emblem=layer.querySelector('.success-emblem').offsetHeight/2;
    const rise=clamp(base-(paper.top+paper.height*(word?.66:.5)+emblem)-30,0,340);
    if(!reduced&&!phone&&rise>90)for(let i=0;i<40;i++){
      const mirror=i%2,step=(i*7)%20,piece=document.createElement('i'),bit=document.createElement('b');
      piece.style.left=(mirror?right-24:paper.left+24)+'px';piece.style.top=base+'px';
      piece.style.setProperty('--dx',(mirror?-1:1)*Math.round(step/19*side)+'px');
      bit.className=i%3===0?'round':i%5===0?'big':'';bit.style.background=colors[((i>>1)+(i>>3))%4];
      bit.style.setProperty('--up',-Math.round(rise*(.45+((i*11)%20)*.03))+'px');bit.style.setProperty('--turn',(mirror?-1:1)*(200+i*17)+'deg');
      piece.style.setProperty('--delay',120+(i%8)*28+'ms');piece.append(bit);layer.prepend(piece);
    }
    this._layer=layer;
    this._rewardTimer=setTimeout(()=>{layer.remove();if(this._layer===layer)this._layer=null;this._rewardTimer=null;},2000);
  }

  stop() {
    clearTimeout(this._rewardTimer);this._rewardTimer=null;
    this._layer?.remove();this._layer=null;
    this._preview?.remove();this._preview=null;
    this.surface.el.classList.remove('has-completion-preview');
  }
}
