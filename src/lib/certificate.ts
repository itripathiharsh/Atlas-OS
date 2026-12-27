/** Text, ornament and file helpers for the course certificate. */

/** The certificate is A4 landscape, four units to the millimetre. */
export const CERT_W = 1188;
export const CERT_H = 840;

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Company initials for the crest: "Sahyadri Cloud Pvt. Ltd." gives "SC". */
export function initials(company: string): string {
  const words = company.replace(/\b(pvt|private|ltd|limited|llp|inc|the)\b\.?/gi, ' ').match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  return words.slice(0, 2).map((w) => [...w][0]).join('').toUpperCase() || '•';
}

/** Splits text over at most `lines` lines and picks a size so the longest line fits `width`. */
export function fitText(text: string, size: number, width: number, lines = 1, charWidth = 0.5): { size: number; lines: string[] } {
  const clean = text.trim().replace(/\s+/g, ' ');
  const wide = (s: string, at: number) => [...s].length * at * charWidth;
  if (lines === 1 || wide(clean, size) <= width) return { size: Math.min(size, r1(width / Math.max(1, wide(clean, 1)))), lines: [clean] };
  // Two lines: break at the space nearest the middle.
  const spaces = [...clean.matchAll(/ /g)].map((m) => m.index);
  if (!spaces.length) return fitText(clean, size, width, 1, charWidth);
  const at = spaces.reduce((a, b) => (Math.abs(b - clean.length / 2) < Math.abs(a - clean.length / 2) ? b : a));
  const parts = [clean.slice(0, at), clean.slice(at + 1)];
  const longest = parts[0].length > parts[1].length ? parts[0] : parts[1];
  return { size: Math.min(size, r1(width / wide(longest, 1))), lines: parts };
}

/** One closed looping line, like the engraving on banknotes. */
export function rosette(cx: number, cy: number, radius: number, petals: number, depth: number, shift = 0): string {
  const steps = petals * 16;
  let d = '';
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r = radius * (1 - depth + depth * Math.cos(petals * a + shift));
    d += `${i ? 'L' : 'M'}${r1(cx + r * Math.cos(a))} ${r1(cy + r * Math.sin(a))}`;
  }
  return `${d}Z`;
}

/** A wavy line from one point along x (or y), used for the woven border. */
export function wave(from: number, to: number, mid: number, height: number, waves: number, shift: number, vertical = false): string {
  const steps = waves * 10;
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const along = r1(from + ((to - from) * i) / steps);
    const across = r1(mid + height * Math.sin((i / steps) * waves * Math.PI * 2 + shift));
    d += `${i ? 'L' : 'M'}${vertical ? `${across} ${along}` : `${along} ${across}`}`;
  }
  return d;
}

/** A one-page A4 landscape PDF that holds one JPEG picture. */
export function jpegToPdf(jpeg: Uint8Array, width: number, height: number): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const put = (chunk: string | Uint8Array) => {
    const bytes = typeof chunk === 'string' ? enc.encode(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
  };
  const obj = (n: number, body: string) => { offsets[n] = length; put(`${n} 0 obj\n${body}\nendobj\n`); };
  const page = 'q 841.89 0 0 595.28 0 0 cm /Im0 Do Q';
  put('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 841.89 595.28] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
  offsets[4] = length;
  put(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
  put(jpeg);
  put('\nendstream\nendobj\n');
  obj(5, `<< /Length ${page.length} >>\nstream\n${page}\nendstream`);
  const start = length;
  put(`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

const asDataUrl = async (url: string): Promise<string> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url}`);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
};

let fontCss: Promise<string> | null = null;
/** A picture drawn from an SVG cannot reach web fonts, so the ones we use are packed inside it. */
function packedFonts(): Promise<string> {
  fontCss ??= (async () => {
    const href = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"][href*="fonts.googleapis.com"]')?.href;
    if (!href) return '';
    const css = await (await fetch(href)).text();
    const faces = [...css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*(@font-face\s*{[^}]+})/g)]
      .filter(([, subset, face]) => /^latin(-ext)?$/.test(subset) && /'(Geist|Instrument Serif)'/.test(face));
    return (await Promise.all(faces.map(async ([, , face]) => {
      const url = face.match(/url\(([^)]+)\)/)?.[1];
      return url ? face.replace(url, await asDataUrl(url)) : '';
    }))).join('\n');
  })().catch(() => { fontCss = null; return ''; }); // Offline: the file uses the computer's own fonts.
  return fontCss;
}

/** Turns the certificate on screen into a PDF, sharp enough to print on A4. */
export async function certificatePdf(svg: SVGSVGElement): Promise<Blob> {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute('width', String(CERT_W));
  copy.setAttribute('height', String(CERT_H));
  copy.removeAttribute('style');
  copy.removeAttribute('class');
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = await packedFonts();
  copy.prepend(style);

  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    await new Promise((resolve) => setTimeout(resolve, 150)); // Lets Safari finish reading the packed fonts.
    const canvas = document.createElement('canvas');
    canvas.width = CERT_W * 3;
    canvas.height = CERT_H * 3;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser could not make the file.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('This browser could not make the file.'))), 'image/jpeg', 0.94));
    return new Blob([jpegToPdf(new Uint8Array(await jpeg.arrayBuffer()), canvas.width, canvas.height) as BlobPart], { type: 'application/pdf' });
  } finally {
    URL.revokeObjectURL(url);
  }
}
