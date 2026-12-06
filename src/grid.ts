import { CONFIG } from './config';

// A cosmetic spring grid behind the arena. Each point is anchored to a rest
// position that sags toward the reactor (a gravity well), and impacts push
// points radially so shockwaves ripple outward and settle. Presentation only:
// it never reads or writes simulation state beyond positions it is handed.
const SPACING = 30;
const STIFFNESS = 28;
const DAMPING = 5.5;

export class WarpGrid {
  private readonly cols = Math.floor(CONFIG.arena.width / SPACING) + 1;
  private readonly rows = Math.floor(CONFIG.arena.height / SPACING) + 1;
  private readonly restX: Float32Array;
  private readonly restY: Float32Array;
  private readonly x: Float32Array;
  private readonly y: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private well = 1;

  constructor() {
    const count = this.cols * this.rows;
    this.restX = new Float32Array(count); this.restY = new Float32Array(count);
    this.x = new Float32Array(count); this.y = new Float32Array(count);
    this.vx = new Float32Array(count); this.vy = new Float32Array(count);
    for (let row = 0; row < this.rows; row++) for (let col = 0; col < this.cols; col++) {
      const i = row * this.cols + col;
      this.restX[i] = this.x[i] = col * SPACING; this.restY[i] = this.y[i] = row * SPACING;
    }
  }

  /** Radial push (positive) or pull (negative) with a smooth falloff. */
  impulse(cx: number, cy: number, strength: number, radius: number): void {
    const r2 = radius * radius;
    for (let i = 0; i < this.x.length; i++) {
      const dx = this.x[i]! - cx; const dy = this.y[i]! - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const d = Math.sqrt(d2) || 1;
      const falloff = 1 - d / radius;
      const kick = strength * falloff * falloff;
      this.vx[i]! += (dx / d) * kick; this.vy[i]! += (dy / d) * kick;
    }
  }

  /** Depth of the reactor's gravity well; deeper as the core destabilises. */
  setWell(depth: number): void { this.well = depth; }

  update(dt: number, time: number): void {
    const step = Math.min(dt, 1 / 30);
    const cx = CONFIG.castle.x; const cy = CONFIG.castle.y;
    const beat = 1 + 0.08 * Math.sin(time * 2.4);
    for (let i = 0; i < this.x.length; i++) {
      // Rest position sags toward the core with a gaussian well.
      const rx = this.restX[i]! - cx; const ry = this.restY[i]! - cy;
      const sag = 0.22 * this.well * beat * Math.exp(-(rx * rx + ry * ry) / (2 * 150 * 150));
      const targetX = this.restX[i]! - rx * sag; const targetY = this.restY[i]! - ry * sag;
      this.vx[i]! += ((targetX - this.x[i]!) * STIFFNESS - this.vx[i]! * DAMPING) * step;
      this.vy[i]! += ((targetY - this.y[i]!) * STIFFNESS - this.vy[i]! * DAMPING) * step;
      this.x[i]! += this.vx[i]! * step; this.y[i]! += this.vy[i]! * step;
    }
  }

  draw(c: CanvasRenderingContext2D, color: string, alpha: number): void {
    c.save();
    c.strokeStyle = color; c.lineWidth = 1; c.globalAlpha = alpha;
    c.beginPath();
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const i = row * this.cols + col;
        if (col === 0) c.moveTo(this.x[i]!, this.y[i]!); else c.lineTo(this.x[i]!, this.y[i]!);
      }
    }
    for (let col = 0; col < this.cols; col++) {
      for (let row = 0; row < this.rows; row++) {
        const i = row * this.cols + col;
        if (row === 0) c.moveTo(this.x[i]!, this.y[i]!); else c.lineTo(this.x[i]!, this.y[i]!);
      }
    }
    c.stroke();
    c.restore();
  }
}
