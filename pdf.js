/* Minimaler PDF-Generator (ohne Abhängigkeiten): Text (Helvetica) + JPEG-Bilder, A4 */
const PDFGen = (function () {
  const MAP = { 0x20AC: 0x80, 0x2013: 0x96, 0x2014: 0x97, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x201E: 0x84, 0x2026: 0x85, 0x2022: 0x95 };
  function win(s) {
    let o = '';
    for (const ch of String(s).replace(/[\r\n\t]+/g, ' ')) {
      let c = ch.codePointAt(0);
      if (MAP[c]) c = MAP[c]; else if (c > 255) c = 63;
      o += String.fromCharCode(c);
    }
    return o;
  }
  const esc = s => win(s).replace(/[\\()]/g, m => '\\' + m);
  const f = n => (Math.round(n * 100) / 100).toString();
  const lat1 = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
  function b64bytes(dataUrl) {
    const bin = atob(dataUrl.split(',')[1]);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }

  class Doc {
    constructor() { this.pages = []; this.W = 595; this.H = 842; }
    addPage() { this.cur = { c: [], imgs: [] }; this.pages.push(this.cur); }
    text(x, y, str, size, bold, rgb) {
      const c = rgb || [0, 0, 0];
      this.cur.c.push(`BT /${bold ? 'F2' : 'F1'} ${f(size)} Tf ${f(c[0])} ${f(c[1])} ${f(c[2])} rg ${f(x)} ${f(this.H - y)} Td (${esc(str)}) Tj ET`);
    }
    rect(x, y, w, h, rgb) {
      this.cur.c.push(`${f(rgb[0])} ${f(rgb[1])} ${f(rgb[2])} rg ${f(x)} ${f(this.H - y - h)} ${f(w)} ${f(h)} re f`);
    }
    image(bytes, pw, ph, x, y, w, h) {
      this.cur.imgs.push({ bytes, pw, ph });
      this.cur.c.push(`q ${f(w)} 0 0 ${f(h)} ${f(x)} ${f(this.H - y - h)} cm /Im${this.cur.imgs.length} Do Q`);
    }
    output() {
      const chunks = [], offs = [];
      let off = 0, nid = 5;
      const push = u => { chunks.push(u); off += u.length; };
      const obj = (id, dict, stream) => {
        offs[id] = off;
        push(lat1(`${id} 0 obj\n`));
        if (stream) {
          push(lat1(`<< ${dict} /Length ${stream.length} >>\nstream\n`));
          push(stream);
          push(lat1('\nendstream\nendobj\n'));
        } else push(lat1(`${dict}\nendobj\n`));
      };
      push(lat1('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'));
      const pageIds = [];
      const plan = this.pages.map(p => {
        const pid = nid++, cid = nid++;
        const iids = p.imgs.map(() => nid++);
        pageIds.push(pid);
        return { p, pid, cid, iids };
      });
      obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
      obj(2, `<< /Type /Pages /Kids [${pageIds.map(i => i + ' 0 R').join(' ')}] /Count ${pageIds.length} >>`);
      obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      for (const { p, pid, cid, iids } of plan) {
        const xo = iids.map((id, i) => `/Im${i + 1} ${id} 0 R`).join(' ');
        obj(pid, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.W} ${this.H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${xo} >> >> /Contents ${cid} 0 R >>`);
        obj(cid, '', lat1(p.c.join('\n')));
        p.imgs.forEach((im, i) => obj(iids[i], `/Type /XObject /Subtype /Image /Width ${im.pw} /Height ${im.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, im.bytes));
      }
      const xref = off, n = nid;
      let x = `xref\n0 ${n}\n0000000000 65535 f \n`;
      for (let i = 1; i < n; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
      x += `trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
      push(lat1(x));
      const out = new Uint8Array(off);
      let p = 0;
      for (const c of chunks) { out.set(c, p); p += c.length; }
      return out;
    }
  }

  function wrap(text, maxW, size, bold, measure) {
    const lines = [];
    for (const para of String(text).split(/\r?\n/)) {
      let line = '';
      for (const w of para.split(/\s+/).filter(Boolean)) {
        const t = line ? line + ' ' + w : w;
        if (measure(t, size, bold) <= maxW) { line = t; continue; }
        if (line) lines.push(line);
        line = w;
        while (line.length > 1 && measure(line, size, bold) > maxW) {
          let k = line.length;
          while (k > 1 && measure(line.slice(0, k), size, bold) > maxW) k--;
          lines.push(line.slice(0, k));
          line = line.slice(k);
        }
      }
      lines.push(line);
    }
    return lines;
  }

  const GRADES = { 1: 'Neuware', 2: 'So gut wie neu', 3: 'Gebraucht', 4: 'Starke Gebrauchsspuren', 5: 'Defekt' };
  const GCOL = { 1: [0.18, 0.6, 0.3], 2: [0.5, 0.7, 0.2], 3: [0.95, 0.7, 0.1], 4: [0.95, 0.45, 0.1], 5: [0.8, 0.15, 0.15] };
  const ACC = [0.12, 0.31, 0.55];

  function fmtPrice(p) {
    if (p === '' || p == null || isNaN(p)) return '–';
    return Number(p).toFixed(2).replace('.', ',') + ' €';
  }

  function buildAuction(items, title, measure) {
    const doc = new Doc();
    const W = 595, M = 40, CW = 515, total = items.length;
    const today = new Date().toLocaleDateString('de-AT');

    function fit(photo, x, y, w, h) {
      doc.rect(x, y, w, h, [0.94, 0.94, 0.94]);
      if (!photo) return;
      const s = Math.min(w / photo.w, h / photo.h);
      const dw = photo.w * s, dh = photo.h * s;
      doc.image(b64bytes(photo.d), photo.w, photo.h, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    }

    items.forEach((it, idx) => {
      doc.addPage();
      doc.rect(0, 0, W, 56, ACC);
      doc.text(M, 37, 'Los ' + it.nr, 22, true, [1, 1, 1]);
      const tt = title || 'Versteigerung';
      doc.text(W - M - measure(tt, 10, false), 34, tt, 10, false, [1, 1, 1]);

      const nl = wrap(it.name || '(ohne Bezeichnung)', CW, 18, true, measure).slice(0, 2);
      nl.forEach((l, i) => doc.text(M, 84 + i * 22, l, 18, true, [0.1, 0.1, 0.1]));

      fit(it.photos[0], M, 122, CW, 310);
      for (let i = 0; i < 3; i++) fit(it.photos[i + 1], M + i * 176, 446, 163, 118);

      const g = it.grade || 0;
      const cells = [
        ['MENGE', String(it.qty || 1)],
        ['ZUSTAND', g ? `${g} – ${GRADES[g]}` : '–'],
        ['STARTPREIS', fmtPrice(it.price)]
      ];
      cells.forEach((c, i) => {
        const x = M + i * 176;
        doc.rect(x, 580, 163, 46, [0.96, 0.96, 0.97]);
        if (i === 1 && g) doc.rect(x, 580, 5, 46, GCOL[g]);
        doc.text(x + 14, 595, c[0], 8, true, [0.45, 0.45, 0.5]);
        let fs = 13;
        while (fs > 7 && measure(c[1], fs, true) > 163 - 14 - 8) fs -= 0.5;
        doc.text(x + 14, 615, c[1], fs, true, [0.1, 0.1, 0.1]);
      });

      doc.text(M, 652, 'BESCHREIBUNG', 8, true, [0.45, 0.45, 0.5]);
      let dl = wrap(it.desc || '', CW, 11, false, measure);
      const maxL = 9;
      if (dl.length > maxL) { dl = dl.slice(0, maxL); dl[maxL - 1] = dl[maxL - 1].replace(/\s*\S{0,3}$/, '') + ' …'; }
      dl.forEach((l, i) => doc.text(M, 670 + i * 15, l, 11, false, [0.15, 0.15, 0.15]));

      doc.text(M, 826, 'Erstellt am ' + today, 8, false, [0.5, 0.5, 0.5]);
      const pg = `Seite ${idx + 1} / ${total}`;
      doc.text(W - M - measure(pg, 8, false), 826, pg, 8, false, [0.5, 0.5, 0.5]);
    });
    return doc.output();
  }

  return { Doc, wrap, buildAuction, GRADES, GCOL, fmtPrice };
})();
if (typeof module !== 'undefined') module.exports = PDFGen;
