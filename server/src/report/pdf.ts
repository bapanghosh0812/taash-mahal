import { deflateSync } from 'node:zlib';
import type { FontFile } from './assets';

/**
 * A small PDF writer, just what the daily report needs: text in our own typefaces, boxes, lines and one picture.
 * Lengths are points, and y grows downwards from the top of the page.
 */
const ENC = new TextDecoder('windows-1252');
const CODE = new Map<string, number>();
for (let c = 32; c < 256; c++) { const s = ENC.decode(Uint8Array.of(c)); if (!CODE.has(s)) CODE.set(s, c); }
const bytes = (s: string): number[] => [...s].map((ch) => CODE.get(ch) ?? 63);

const n = (v: number) => String(Math.round(v * 1000) / 1000);
const rgb = (hex: string) => [1, 3, 5].map((i) => n(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');

export interface TextStyle { font: FontFile; size: number; color: string; align?: 'left' | 'right' | 'center'; track?: number }

export function textWidth(s: string, font: FontFile, size: number, track = 0): number {
  const b = bytes(s);
  return b.reduce((w, c) => w + font.widths[c - 32], 0) * size / 1000 + track * Math.max(0, b.length - 1);
}

/** Breaks a text into lines no wider than `width`. */
export function wrap(s: string, font: FontFile, size: number, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of s.split(' ')) {
    const next = line ? line + ' ' + word : word;
    if (line && textWidth(next, font, size) > width) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

export class Pdf {
  private pages: string[][] = [];
  private fonts: FontFile[] = [];
  private pics: { w: number; h: number; jpeg: Buffer }[] = [];
  private fades: number[] = [];
  constructor(w: number, h: number) { this.w = w; this.h = h; }
  readonly w: number;
  readonly h: number;

  page(): void { this.pages.push([]); }
  get count(): number { return this.pages.length; }
  /** go back to an earlier page, for example to write "page 1 of 4" */
  on(i: number, fn: () => void): void { const all = this.pages; this.pages = all.slice(0, i + 1); fn(); this.pages = all; }
  private put(s: string): void { this.pages[this.pages.length - 1].push(s); }

  text(x: number, y: number, s: string, st: TextStyle): number {
    if (!this.fonts.includes(st.font)) this.fonts.push(st.font);
    const w = textWidth(s, st.font, st.size, st.track);
    const left = st.align === 'right' ? x - w : st.align === 'center' ? x - w / 2 : x;
    const hex = Buffer.from(bytes(s)).toString('hex');
    this.put(`BT /F${this.fonts.indexOf(st.font)} ${n(st.size)} Tf ${rgb(st.color)} rg ${n(st.track ?? 0)} Tc ${n(left)} ${n(this.h - y)} Td <${hex}> Tj ET`);
    return w;
  }

  /** A filled box. r rounds the corners: one number for all, or [top left, top right, bottom right, bottom left]. */
  box(x: number, y: number, w: number, h: number, color: string, r: number | [number, number, number, number] = 0): void {
    if (w <= 0 || h <= 0) return;
    const m = Math.min(w, h) / 2;
    const [a, b, c, d] = (typeof r === 'number' ? [r, r, r, r] : r).map((v) => Math.min(v, typeof r === 'number' ? m : Math.min(w / 2, h)));
    const Y = (v: number) => this.h - v, k = 0.5523;
    const p = [`${rgb(color)} rg ${n(x + a)} ${n(Y(y))} m ${n(x + w - b)} ${n(Y(y))} l`];
    if (b) p.push(`${n(x + w - b + b * k)} ${n(Y(y))} ${n(x + w)} ${n(Y(y + b - b * k))} ${n(x + w)} ${n(Y(y + b))} c`);
    p.push(`${n(x + w)} ${n(Y(y + h - c))} l`);
    if (c) p.push(`${n(x + w)} ${n(Y(y + h - c + c * k))} ${n(x + w - c + c * k)} ${n(Y(y + h))} ${n(x + w - c)} ${n(Y(y + h))} c`);
    p.push(`${n(x + d)} ${n(Y(y + h))} l`);
    if (d) p.push(`${n(x + d - d * k)} ${n(Y(y + h))} ${n(x)} ${n(Y(y + h - d + d * k))} ${n(x)} ${n(Y(y + h - d))} c`);
    p.push(`${n(x)} ${n(Y(y + a))} l`);
    if (a) p.push(`${n(x)} ${n(Y(y + a - a * k))} ${n(x + a - a * k)} ${n(Y(y))} ${n(x + a)} ${n(Y(y))} c`);
    this.put(p.join(' ') + ' h f');
  }

  line(x1: number, y1: number, x2: number, y2: number, color: string, width = 0.6): void {
    this.put(`${rgb(color)} RG ${n(width)} w ${n(x1)} ${n(this.h - y1)} m ${n(x2)} ${n(this.h - y2)} l S`);
  }

  picture(p: { w: number; h: number; jpeg: string }, x: number, y: number, w: number, h: number): void {
    this.pics.push({ w: p.w, h: p.h, jpeg: Buffer.from(p.jpeg, 'base64') });
    this.put(`q ${n(w)} 0 0 ${n(h)} ${n(x)} ${n(this.h - y - h)} cm /P${this.pics.length - 1} Do Q`);
  }

  /** Large see-through words across the page. */
  stamp(s: string, font: FontFile, size: number, color: string, alpha: number, angle = 52): void {
    if (!this.fonts.includes(font)) this.fonts.push(font);
    if (!this.fades.includes(alpha)) this.fades.push(alpha);
    const a = (angle * Math.PI) / 180, w = textWidth(s, font, size);
    const x = this.w / 2 - (w / 2) * Math.cos(a) + size * 0.33 * Math.sin(a), y = this.h / 2 - (w / 2) * Math.sin(a) - size * 0.33 * Math.cos(a);
    this.put(`q /G${this.fades.indexOf(alpha)} gs BT /F${this.fonts.indexOf(font)} ${n(size)} Tf ${rgb(color)} rg ${n(Math.cos(a))} ${n(Math.sin(a))} ${n(-Math.sin(a))} ${n(Math.cos(a))} ${n(x)} ${n(y)} Tm <${Buffer.from(bytes(s)).toString('hex')}> Tj ET Q`);
  }

  build(title: string, at = new Date()): Buffer {
    const objs: Buffer[] = [];
    const add = (head: string, data?: Buffer): number => {
      objs.push(data ? Buffer.concat([Buffer.from(`<<${head}/Length ${data.length}>>\nstream\n`), data, Buffer.from('\nendstream')]) : Buffer.from(head));
      return objs.length;
    };
    const catalog = add(''), tree = add('');
    const fonts = this.fonts.map((f, i) => {
      const file = add(`/Filter/FlateDecode/Length1 ${f.len}`, Buffer.from(f.data, 'base64'));
      const name = `/TMAAA${String.fromCharCode(65 + i)}+${f.name}`;
      const desc = add(`<</Type/FontDescriptor/FontName${name}/Flags 32/FontBBox[${f.box.join(' ')}]/ItalicAngle 0/Ascent ${f.up}/Descent ${f.down}/CapHeight ${f.cap}/StemV 80/FontFile2 ${file} 0 R>>`);
      return add(`<</Type/Font/Subtype/TrueType/BaseFont${name}/FirstChar 32/LastChar 255/Widths[${f.widths.join(' ')}]/Encoding/WinAnsiEncoding/FontDescriptor ${desc} 0 R>>`);
    });
    const pics = this.pics.map((p) => add(`/Type/XObject/Subtype/Image/Width ${p.w}/Height ${p.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode`, p.jpeg));
    const fades = this.fades.map((a) => add(`<</Type/ExtGState/ca ${a}>>`));
    const res = add(`<</Font<<${fonts.map((id, i) => `/F${i} ${id} 0 R`).join('')}>>/XObject<<${pics.map((id, i) => `/P${i} ${id} 0 R`).join('')}>>/ExtGState<<${fades.map((id, i) => `/G${i} ${id} 0 R`).join('')}>>>>`);
    const kids = this.pages.map((ops) => {
      const body = add('/Filter/FlateDecode', deflateSync(Buffer.from(ops.join('\n'))));
      return add(`<</Type/Page/Parent ${tree} 0 R/MediaBox[0 0 ${this.w} ${this.h}]/Resources ${res} 0 R/Contents ${body} 0 R>>`);
    });
    objs[catalog - 1] = Buffer.from(`<</Type/Catalog/Pages ${tree} 0 R/ViewerPreferences<</DisplayDocTitle true>>>>`);
    objs[tree - 1] = Buffer.from(`<</Type/Pages/Count ${kids.length}/Kids[${kids.map((k) => `${k} 0 R`).join(' ')}]>>`);
    const info = add(`<</Title<${Buffer.from(bytes(title)).toString('hex')}>/CreationDate(D:${at.toISOString().replace(/\D/g, '').slice(0, 14)}Z)>>`);
    const parts: Buffer[] = [Buffer.from('%PDF-1.5\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
    let pos = parts[0].length;
    const offs: number[] = [];
    objs.forEach((o, i) => { const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from('\nendobj\n')]); offs.push(pos); pos += b.length; parts.push(b); });
    parts.push(Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${objs.length + 1}/Root ${catalog} 0 R/Info ${info} 0 R>>\nstartxref\n${pos}\n%%EOF\n`));
    return Buffer.concat(parts);
  }
}
