// The light the home page is made of (HON-67): a few thousand points that drift, gather into the picture of what the
// product does (a customer, the AI, freelancers), swirl while the AI works and settle around the finished order summary.
// Plain canvas 2D, no library. Decoration only: everything it shows is also in the page as text.

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** drift = wander; vortex = orbit a centre (the AI is working). Points that have a target go to it in either mode. */
export type FieldMode = 'drift' | 'vortex';

const COLORS = ['#8db2ff', '#58d5ff', '#45decc', '#dce8ff'];

export class ParticleField {
  /** Points in use. Starts at the full count and only goes down, when the device cannot keep up (see `thin`). */
  private n: number;
  private x: Float32Array;
  private y: Float32Array;
  private vx: Float32Array;
  private vy: Float32Array;
  private tx: Float32Array;
  private ty: Float32Array;
  /** 1 = this point is heading for (tx, ty). */
  private held: Uint8Array;
  /** Per-point constants: orbit radius factor and phase, so the swarm never moves as one block. */
  private seed: Float32Array;
  private w = 1;
  private h = 1;
  private mode: FieldMode = 'drift';
  private cx = 0;
  private cy = 0;
  private radius = 120;
  private t = 0;
  private pointer: { x: number; y: number } | null = null;
  /** The points are standing on the customer's own sentence: the mouse, which is right there, must not push them off it. */
  private still = false;

  constructor(count: number) {
    this.n = count;
    this.x = new Float32Array(count);
    this.y = new Float32Array(count);
    this.vx = new Float32Array(count);
    this.vy = new Float32Array(count);
    this.tx = new Float32Array(count);
    this.ty = new Float32Array(count);
    this.held = new Uint8Array(count);
    this.seed = new Float32Array(count);
    for (let i = 0; i < count; i++) this.seed[i] = Math.random();
  }

  get count() {
    return this.n;
  }

  /**
   * The device cannot keep up: carry on with fewer points. The ones dropped simply stop being moved and drawn. Never
   * below a few hundred: under that the shapes stop reading as shapes.
   */
  thin(factor = 0.7) {
    this.n = Math.max(400, Math.floor(this.n * factor));
  }

  /** New canvas size in CSS pixels; points keep their relative place. */
  resize(w: number, h: number) {
    if (!w || !h) return; // a stage that is not laid out yet: keep the last real size
    const first = this.w === 1 && this.h === 1;
    for (let i = 0; i < this.n; i++) {
      if (first) {
        this.x[i] = Math.random() * w;
        this.y[i] = Math.random() * h;
      } else {
        this.x[i] *= w / this.w;
        this.y[i] *= h / this.h;
      }
    }
    this.w = w;
    this.h = h;
  }

  setPointer(p: { x: number; y: number } | null) {
    this.pointer = p;
  }

  setMode(mode: FieldMode, centre?: { x: number; y: number }, radius?: number) {
    this.mode = mode;
    if (centre) {
      this.cx = centre.x;
      this.cy = centre.y;
    }
    if (radius) this.radius = radius;
  }

  /** Every point is free again. */
  release() {
    this.held.fill(0);
    this.still = false;
  }

  /**
   * Sends up to `share` of the points to the given places (x, y pairs). The rest stay free. Which point goes where is
   * shuffled, so a new shape pulls points from all over the field.
   */
  form(points: Float32Array, share = 0.7) {
    this.held.fill(0);
    this.still = false;
    const places = points.length >> 1;
    if (!places) return;
    const want = Math.min(Math.floor(this.n * share), this.n);
    const start = Math.floor(Math.random() * this.n);
    for (let k = 0; k < want; k++) {
      const i = (start + k * 7919) % this.n; // a prime stride walks every index once for any n not divisible by it
      // In order while there are places left, so every part of the shape gets a point; random once it is covered.
      const q = k < places ? k : Math.floor(Math.random() * places);
      this.tx[i] = points[q * 2] + (Math.random() - 0.5) * 1.5;
      this.ty[i] = points[q * 2 + 1] + (Math.random() - 0.5) * 1.5;
      this.held[i] = 1;
    }
  }

  /** Puts points exactly on the given places at once (the customer's sentence turning into light) and holds them there. */
  appearOn(points: Float32Array, share = 0.5) {
    const places = points.length >> 1;
    if (!places) return;
    this.held.fill(0);
    this.still = true;
    const want = Math.min(Math.floor(this.n * share), this.n);
    for (let k = 0; k < want; k++) {
      const p = Math.floor(Math.random() * places);
      this.x[k] = this.tx[k] = points[p * 2];
      this.y[k] = this.ty[k] = points[p * 2 + 1];
      this.vx[k] = this.vy[k] = 0;
      this.held[k] = 1;
    }
  }

  /** A key was pressed: the field answers with a small shiver. */
  pulse(strength = 1) {
    for (let i = 0; i < this.n; i++) {
      this.vx[i] += (Math.random() - 0.5) * 60 * strength;
      this.vy[i] += (Math.random() - 0.5) * 60 * strength;
    }
  }

  step(dt: number) {
    this.t += dt;
    const { n, x, y, vx, vy, tx, ty, held, seed, w, h, t } = this;
    const p = this.still ? null : this.pointer;
    for (let i = 0; i < n; i++) {
      let ax = 0;
      let ay = 0;
      if (held[i]) {
        // Spring to the target, a little under critical damping so the shape arrives with life in it.
        ax = (tx[i] - x[i]) * 26 - vx[i] * 8.5;
        ay = (ty[i] - y[i]) * 26 - vy[i] * 8.5;
      } else if (this.mode === 'vortex') {
        const dx = x[i] - this.cx;
        const dy = y[i] - this.cy;
        const d = Math.hypot(dx, dy) || 1;
        const want = this.radius * (0.25 + seed[i] * 1.1);
        const pull = (want - d) * 3.2;
        const spin = 150 + seed[i] * 190;
        ax = (dx / d) * pull + (-dy / d) * spin - vx[i] * 1.6;
        ay = (dy / d) * pull + (dx / d) * spin - vy[i] * 1.6;
      } else {
        // A slow flow that changes over time; no two points share a path.
        const a = Math.sin(x[i] * 0.004 + t * 0.21 + seed[i] * 6.28) * 2.1 + Math.cos(y[i] * 0.005 - t * 0.17) * 2.1;
        ax = Math.cos(a) * 14 - vx[i] * 0.9;
        ay = Math.sin(a) * 14 - vy[i] * 0.9;
      }
      if (p) {
        const dx = x[i] - p.x;
        const dy = y[i] - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 8100 && d2 > 1) {
          const f = (1 - d2 / 8100) * 900;
          const d = Math.sqrt(d2);
          ax += (dx / d) * f;
          ay += (dy / d) * f;
        }
      }
      vx[i] += ax * dt;
      vy[i] += ay * dt;
      x[i] += vx[i] * dt;
      y[i] += vy[i] * dt;
      if (!held[i] && this.mode === 'drift') {
        // Free points wrap around the edges, so the field never thins out. Not while they orbit: a point that leaves
        // the canvas there is on its way back, and wrapping it would start a second swirl in the opposite corner.
        if (x[i] < -8) x[i] += w + 16;
        else if (x[i] > w + 8) x[i] -= w + 16;
        if (y[i] < -8) y[i] += h + 16;
        else if (y[i] > h + 8) y[i] -= h + 16;
      }
    }
  }

  /** `fade` < 1 leaves short trails; 1 clears the canvas (reduced motion: one still picture). */
  draw(ctx: CanvasRenderingContext2D, fade = 0.34) {
    const { n, x, y, held, seed } = this;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = `rgba(0,0,0,${fade})`;
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.globalCompositeOperation = 'lighter';
    for (let c = 0; c < COLORS.length; c++) {
      ctx.fillStyle = COLORS[c];
      for (let i = c; i < n; i += COLORS.length) {
        // Points in a shape are brighter and a touch larger than the ones that wander.
        ctx.globalAlpha = held[i] ? 1 : 0.28 + seed[i] * 0.3;
        const s = held[i] ? 2.6 : 1.1 + seed[i];
        ctx.fillRect(x[i] - s / 2, y[i] - s / 2, s, s);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Jump straight to where every held point wants to be (reduced motion, first paint). */
  settle() {
    for (let i = 0; i < this.n; i++) {
      if (!this.held[i]) continue;
      this.x[i] = this.tx[i];
      this.y[i] = this.ty[i];
      this.vx[i] = this.vy[i] = 0;
    }
  }
}

// ---- shapes: drawn on a hidden canvas, then read back as the places the points go to ----

function offscreen(w: number, h: number): CanvasRenderingContext2D | null {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c.getContext('2d', { willReadFrequently: true });
}

/** Every `step`-th pixel that has ink, as x, y pairs in the coordinates of `box`'s parent. */
function inkPoints(ctx: CanvasRenderingContext2D, box: Box, step: number): Float32Array {
  const { width, height } = ctx.canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  const out: number[] = [];
  for (let py = 0; py < height; py += step) {
    for (let px = 0; px < width; px += step) {
      if (data[(py * width + px) * 4 + 3] > 96) out.push(box.x + px, box.y + py);
    }
  }
  ctx.canvas.width = 0; // read once: give the bitmap back now (Safari keeps few canvases alive)
  // Shuffled, so a caller that takes the first k places gets them from all over the shape.
  for (let i = (out.length >> 1) - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const ax = out[i * 2];
    const ay = out[i * 2 + 1];
    out[i * 2] = out[j * 2];
    out[i * 2 + 1] = out[j * 2 + 1];
    out[j * 2] = ax;
    out[j * 2 + 1] = ay;
  }
  return Float32Array.from(out);
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

/**
 * What the product is, drawn in light: the customer on the left, Ai Code AI in the middle (a frame like the logo's),
 * freelancers on the right, and the lines that join them. Fits `box` (about 1.5 : 1 is its natural shape).
 */
export function linkPoints(box: Box, step = 3): Float32Array {
  const ctx = offscreen(box.w, box.h);
  if (!ctx) return new Float32Array(0);
  const u = Math.min(box.w / 1.5, box.h); // one unit: the shape never gets taller than it is wide
  const cx = box.w / 2;
  const cy = box.h / 2;
  const lw = Math.max(step, u * 0.012);
  ctx.strokeStyle = ctx.fillStyle = '#fff';
  ctx.lineWidth = lw;
  ctx.lineJoin = ctx.lineCap = 'round';
  /** A person: head and shoulders. */
  const person = (x: number, y: number, r: number) => {
    ctx.beginPath();
    ctx.arc(x, y - r * 0.55, r * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y + r * 0.95, r * 0.8, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
  };
  const reach = Math.min(box.w / 2 - u * 0.12, u * 0.74);
  const hub = u * 0.26;
  const me = { x: cx - reach, y: cy };
  const them = [-0.58, 0, 0.58].map((k) => ({ x: cx + reach, y: cy + k * u * 0.5 }));
  // lines first: the people and the frame are drawn over their ends
  ctx.lineWidth = Math.max(step * 0.8, lw * 0.75);
  ctx.beginPath();
  ctx.moveTo(me.x + u * 0.12, me.y);
  ctx.lineTo(cx - hub / 2, cy);
  ctx.stroke();
  for (const t of them) {
    ctx.beginPath();
    ctx.moveTo(cx + hub / 2, cy);
    ctx.bezierCurveTo(cx + hub / 2 + u * 0.22, cy, t.x - u * 0.3, t.y, t.x - u * 0.1, t.y);
    ctx.stroke();
  }
  ctx.lineWidth = lw;
  person(me.x, me.y, u * 0.14);
  for (const t of them) person(t.x, t.y, u * 0.09);
  // Ai Code AI: a rounded frame with the four corner brackets of the logo and "AI" inside it
  rr(ctx, cx - hub / 2, cy - hub / 2, hub, hub, hub * 0.2);
  ctx.stroke();
  ctx.font = `800 ${Math.round(hub * 0.46)}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('AI', cx, cy + hub * 0.03);
  return inkPoints(ctx, box, step);
}

/** Border of a rounded box: the light settles around the finished sketch. */
export function framePoints(box: Box, radius: number, step = 3): Float32Array {
  const pad = 10;
  const ctx = offscreen(box.w + pad * 2, box.h + pad * 2);
  if (!ctx) return new Float32Array(0);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 3;
  rr(ctx, pad - 4, pad - 4, box.w + 8, box.h + 8, radius + 4);
  ctx.stroke();
  return inkPoints(ctx, { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 }, step);
}

/**
 * The customer's own sentence as places for the points, laid out like the text box shows it (same font, same width,
 * wrapped at words). `baseline` is how far below the top of a line its baseline sits, measured in the page. The match
 * does not have to be exact: the real text fades as the light appears.
 */
export function textPoints(
  text: string,
  box: Box,
  font: string,
  baseline: number,
  lineHeight: number,
  /** centred: the block sits in the middle of the box. scrolled: how far the text box is scrolled; lines above or below the box are cut off. */
  o: { step?: number; centred?: boolean; scrolled?: number } = {},
): Float32Array {
  const { step = 2, centred = false, scrolled = 0 } = o;
  const ctx = offscreen(box.w, box.h);
  if (!ctx || !text.trim()) return new Float32Array(0);
  ctx.font = font;
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > box.w) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  // centred: the block sits in the middle of the box (an example sentence on show), not where a text box starts.
  const top = centred ? Math.max(0, (box.h - lines.length * lineHeight) / 2) : -scrolled;
  if (centred) ctx.textAlign = 'center';
  lines.forEach((l, i) => ctx.fillText(l, centred ? box.w / 2 : 0, top + i * lineHeight + baseline));
  return inkPoints(ctx, box, step);
}
