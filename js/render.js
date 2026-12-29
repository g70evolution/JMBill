// ตัววาดบิล: วาดแต่ละแผ่นลง canvas (ใช้ทั้งดูตัวอย่าง ปริ้น และ PDF) หน่วยตำแหน่งเป็น มม.
(function () {
  const PX = 12;              // พิกเซลต่อ มม. (~300 dpi)
  const PAPER = { w: 105, h: 148 };   // A6
  const FONT = "'Sarabun', 'Noto Sans Thai', 'Loma', sans-serif";
  const PT = 0.3528;          // 1 pt = 0.3528 มม.
  const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const PALETTE = ['#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#0d9488', '#0284c7', '#2563eb', '#7c3aed', '#c026d3', '#db2777', '#0f172a', '#6b7280', '#65a30d', '#38bdf8', '#e11d48', '#a16207'];

  function hashColor(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) >>> 0; return 'hsl(' + (h % 360) + ',' + (55 + h % 25) + '%,' + (38 + (h >> 8) % 18) + '%)'; }
  const BRAND_C = { APPLE: '#6b7280', SAMSUNG: '#0f172a', OPPO: '#16a34a', VIVO: '#2563eb', XIAOMI: '#ea580c', REDMI: '#ea580c', REALME: '#ca8a04', HUAWEI: '#b91c1c', INFINIX: '#7c3aed', NOKIA: '#0284c7', TECNO: '#0d9488', HONOR: '#db2777' };
  function optColor(f, val) { const o = (f && f.opts || []).find(o => String(o.v).toUpperCase() === String(val).toUpperCase()); return o && o.c ? o.c : (f && f.type === 'model' && BRAND_C[String(val).toUpperCase()]) || hashColor(String(val).toUpperCase()); }
  // สีตามเลขบิล: ลำดับติดกันได้สีต่างกันชัดเจน (หมุนเฉดสีทีละมุมทองคำ + สลับความสว่าง)
  function seqOf(no) { const m = /-(\d+)$/.exec(String(no || '')); return m ? +m[1] : 0; }
  function noColor(no) { return numColor(seqOf(no)); }
  function qColor(q) { return numColor(+q || 0); }   // สีแถบเลขคิว (สูตรเดียวกับเลขบิล)
  function numColor(n) { if (!n) return '#9ca3af'; return 'hsl(' + Math.round((n * 137.508) % 360) + ',' + (62 + (n % 3) * 10) + '%,' + [40, 30, 50][n % 3] + '%)'; }
  // ช่องคำนวณ เช่น ค้างจ่าย = (ราคาจริง หรือ ราคาประเมิน) - มัดจำ · f.calc = { base: [id ที่ใช้ค่าแรกที่มี], minus: [id ที่หักออก] }
  // c.pct = คิดเป็น % ของยอดหลัก (เช่น ค่าต่อสัญญา 10%) · c.plus = บวกเพิ่ม · ช่องที่อ้างเป็นช่องคำนวณก็ได้
  function calcVal(t, f, v, depth) {
    const c = f.calc || {}, d = (depth || 0) + 1;
    const num = id => { const g = d < 5 && t.fields.find(x => x.id === id && x.type === 'calc'); const x = g ? calcVal(t, g, v, d) : v[id]; const n = Number(String(x == null ? '' : x).replace(/,/g, '')); return x === '' || x == null || isNaN(n) ? null : n; };
    const bid = (c.base || []).find(id => num(id) != null); if (bid == null) return '';
    const r = num(bid) * (+c.pct ? +c.pct / 100 : 1) + (c.plus || []).reduce((a, id) => a + (num(id) || 0), 0) - (c.minus || []).reduce((a, id) => a + (num(id) || 0), 0);
    return Math.round(r * 100) / 100;
  }
  function splitModel(v) { v = String(v || '').trim(); const i = v.indexOf(' '); return i < 0 ? { b: '', m: v } : { b: v.slice(0, i), m: v.slice(i + 1).trim() }; }
  // ชื่อรุ่นแบบย่อ: APPLE IPHONE 13 → i13 · APPLE IPAD AIR 5 → iPad AIR 5 · REALME 5i → R.5i · SAMSUNG A54 5G → S.A54 5G (ไม่มียี่ห้อ = รุ่นเดิม)
  function shortModel(v) {
    const p = splitModel(v); if (!p.b) return p.m;
    if (/^IPHONE$/i.test(p.b)) return 'i' + p.m; if (/^IPAD$/i.test(p.b)) return 'iPad ' + p.m;   // พิมพ์รุ่นโดยไม่มียี่ห้อ APPLE
    if (/^APPLE$/i.test(p.b)) { const m = /^IPHONE\s*(.*)$/i.exec(p.m); if (m) return 'i' + m[1].trim(); const d = /^IPAD\s*(.*)$/i.exec(p.m); if (d) return ('iPad ' + d[1]).trim(); return 'A.' + p.m; }
    return p.b.charAt(0).toUpperCase() + '.' + p.m;
  }
  function money(x) { const n = Number(String(x).replace(/,/g, '')); return isNaN(n) || x === '' || x == null ? String(x || '') : n.toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  function thDate(iso, short) {
    if (!iso) return ''; const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso); if (isNaN(d)) return String(iso);
    const y = d.getFullYear() + 543;
    return d.getDate() + ' ' + TH_M[d.getMonth()] + ' ' + (short ? String(y).slice(-2) : y);
  }
  function thDateTime(iso) { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return ''; return thDate(iso) + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function fmtVal(f, x, fmt) {
    if (x == null || x === '') return '';
    if (f && f.type === 'check') return x ? (fmt || 'ใช่') : '';
    if (f && f.type === 'calc' && !fmt) fmt = 'เงิน';
    if (f && f.type === 'model' && (fmt === 'ยี่ห้อ' || fmt === 'รุ่น')) { const p = splitModel(x); return fmt === 'ยี่ห้อ' ? p.b : p.m; }
    if (f && f.type === 'model' && fmt === 'ย่อ') return shortModel(x);
    if (Array.isArray(x)) x = x.join(', ');
    x = String(x);
    switch (fmt) {
      case 'เงิน': return money(x);
      case 'วันที่': return thDate(x);
      case 'วันที่ย่อ': return thDate(x, 1);
      case 'ว/ด/ป': { const d = new Date(String(x).slice(0, 10) + 'T00:00:00'); return isNaN(d) ? x : d.getDate() + '/' + (d.getMonth() + 1) + '/' + String(d.getFullYear() + 543).slice(-2); }
      case 'ปิดกลาง': { const d = x.replace(/\D/g, ''); return d.length >= 9 ? d.slice(0, 3) + '-xxx-' + d.slice(-4) : x; }
      case '4ท้าย': return x.replace(/\s/g, '').slice(-4);
      case '7ท้าย': return '...' + x.replace(/\s/g, '').slice(-7);
      case 'ตัวใหญ่': return x.toUpperCase();
    }
    if (f && f.type === 'money') return money(x);
    if (f && f.type === 'date') return thDate(x);
    return x;
  }
  // แทน {หัวข้อ} หรือ {หัวข้อ|รูปแบบ}
  // ค่าว่าง (รหัสปลดล็อก "ไม่มีรหัส" ก็นับว่าว่าง)
  function isEmpty(f, x) { if (f && f.type === 'calc') return false; if (x == null || x === '' || x === false || (Array.isArray(x) && !x.length)) return true; if (f && f.type === 'passcode') return !parsePass(x).c; return false; }
  function fill(tpl, bill, text, hideEmpty) {
    const byL = {}; tpl.fields.forEach(f => byL[f.label] = f);
    if (hideEmpty) text = String(text || '').split('\n').filter(line => { // ซ่อนบรรทัดที่หัวข้อในบรรทัดว่างทั้งหมด
      const ks = []; line.replace(/\{([^{}|]+)(?:\|[^{}]*)?\}/g, (m, k) => { const f = byL[k.trim()]; if (f) ks.push(f); return m; });
      return !ks.length || ks.some(f => !isEmpty(f, bill.v[f.id]));
    }).join('\n');
    const st = (bill.log || []).slice().reverse().find(l => l.to === bill.st && l.to !== l.from);
    return String(text || '').replace(/\{([^{}|]+)(?:\|([^{}]*))?\}/g, (m, k, fmt) => {
      k = k.trim();
      if (k === 'เลขบิล') return bill.no || 'JMB' + tpl.code + '????-???';
      if (k === 'คิว') return bill.q ? String(bill.q) : (bill.no ? '' : '#');
      if (k === 'วันที่ออกบิล') return thDate(bill.at || new Date().toISOString(), fmt === 'วันที่ย่อ');
      if (k === 'เวลาออกบิล') { const d = new Date(bill.at || Date.now()); return fmt === 'เวลา' ? String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') : thDateTime(bill.at || new Date().toISOString()); }   // {เวลาออกบิล|เวลา} = 14:05
      if (k === 'ผู้ออกบิล') return bill.by || '';
      if (k === 'สถานะ') return bill.st || '';
      if (k === 'วันเวลาสถานะ') return thDateTime(bill.sat || (st && st.at));
      if (k === 'ผู้เปลี่ยนสถานะ') return st ? st.by : '';
      if (k === 'แบบบิล') return tpl.name;
      const f = byL[k]; if (!f) return '';
      return fmtVal(f, f.type === 'calc' ? calcVal(tpl, f, bill.v) : bill.v[f.id], fmt);
    });
  }

  // ตัดบรรทัดภาษาไทย (ไม่มีช่องว่าง) ด้วย Intl.Segmenter
  const seg = (typeof Intl !== 'undefined' && Intl.Segmenter) ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
  function words(s) { return seg ? [...seg.segment(s)].map(x => x.segment) : s.split(/(\s+)/); }
  // ข้อความยาวเกิน: el.fit = 'auto' (ค่าเริ่ม: ย่อตัวอักษรให้อยู่ในจำนวนบรรทัดที่ออกแบบไว้ แล้วตัด …) | 'wrap' (ขึ้นบรรทัดใหม่ ดันลงล่าง) | 'cut' (ตัด …)
  // จำนวนบรรทัดที่ออกแบบ = บรรทัดของข้อความในแม่แบบเมื่อไม่มีค่าในช่อง · กรอบที่ตั้งความสูง = เท่าที่สูงพอ
  function fitLines(g, el, tpl, bill, size, maxW, maxL) {
    const font = s => (el.bold ? 'bold ' : '') + s + 'px ' + FONT, mode = el.fit || 'auto';
    let txt = el.text;
    if (el.mshort) { const ms = {}; tpl.fields.forEach(f => { if (f.type === 'model') ms[f.label] = 1; }); txt = String(txt || '').replace(/\{([^{}|]+)\}/g, (m, k) => ms[k.trim()] ? '{' + k + '|ย่อ}' : m);
      txt = txt.replace(/\{ยี่ห้อ\}\s*\{รุ่น\}/g, () => { const L = l => { const f = tpl.fields.find(x => x.label === l); return f ? String((bill.v || {})[f.id] || '').trim() : ''; }, b = L('ยี่ห้อ'), m = L('รุ่น'); return m ? shortModel((b ? b + ' ' : '') + m).replace(/[{}]/g, '') : ''; }); }   // แม่แบบที่แยกช่อง {ยี่ห้อ} {รุ่น}   // ติ๊ก ย่อชื่อรุ่น = ช่องยี่ห้อ-รุ่นในกล่องนี้แสดงแบบย่อ
    const filled = fill(tpl, bill, txt, el.hideEmpty).split('\n');
    if (mode === 'wrap') { const out = []; filled.forEach(p => wrap(g, p, maxW).forEach(t => out.push({ t, s: size }))); return out; }
    const design = String(el.text || '').split('\n'), out = [];
    filled.forEach((par, pi) => {
      const raw = el.hideEmpty ? '' : (design[pi] || '').replace(/\{[^{}]*\}/g, '');
      let want = Math.max(1, raw ? wrap(g, raw, maxW).length : 1), s = size, ls = wrap(g, par, maxW);
      if (ls.length > want && mode === 'auto') { while (ls.length > want && s > size * 0.62) { s *= 0.94; g.font = font(s); ls = wrap(g, par, maxW); } }
      if (ls.length > want) { ls = ls.slice(0, want); let t = ls[want - 1]; while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1); ls[want - 1] = t + '…'; }
      ls.forEach(t => out.push({ t, s })); g.font = font(size);
    });
    if (maxL && out.length > maxL) { const o = out.slice(0, maxL), L = o[maxL - 1]; g.font = font(L.s); let t = L.t.replace(/…$/, ''); while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1); L.t = t + '…'; g.font = font(size); return o; }
    return out;
  }
  function wrap(g, text, maxW) {
    const out = [];
    String(text).split('\n').forEach(par => {
      let line = '';
      words(par).forEach(w => {
        const t = line + w;
        if (g.measureText(t).width <= maxW || !line) {
          if (g.measureText(t).width > maxW && !line) { // คำเดียวยาวเกิน ตัดตามตัวอักษร
            let cur = ''; for (const ch of w) { if (g.measureText(cur + ch).width > maxW && cur) { out.push(cur); cur = ''; } cur += ch; } line = cur;
          } else line = t;
        } else { out.push(line.replace(/\s+$/, '')); line = w.replace(/^\s+/, ''); }
      });
      out.push(line);
    });
    return out;
  }
  function parsePass(v) { const m = /^(ตัวเลข|ตัวอักษร|วาด)\s*:\s*(.*)$/.exec(String(v || '').trim()); if (m) return { m: m[1], c: m[2].trim() }; if (String(v || '').trim() === 'ไม่มีรหัส') return { m: 'ไม่มีรหัส', c: '' }; return { m: v ? 'ตัวอักษร' : 'ตัวเลข', c: String(v || '') }; }
  function hexA(c, a) {
    if (/^#([0-9a-f]{6})$/i.test(c)) { const n = parseInt(c.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
    return c;
  }
  function stripeParts(tpl, bill, el) {
    const parts = [];
    (el.parts || []).forEach(p => {
      if (p === '@แบบบิล') { parts.push({ c: tpl.color || '#ea580c', t: 'บิล ' + tpl.code, w: 1.4 }); return; }
      if (p === '@คิว') { parts.push({ c: qColor(bill.q), t: bill.q ? 'คิว ' + bill.q : 'คิว #', w: 1 }); return; }
      if (p === '@เลขบิล') { const s = seqOf(bill.no); parts.push({ c: noColor(bill.no), t: s ? String(s).padStart(3, '0') : '###', w: 1 }); return; }
      const f = tpl.fields.find(f => f.label === p); if (!f) return;
      const x = bill.v[f.id]; if (x == null || x === '') return;
      if (f.type === 'model') { const b = splitModel(x).b || x; parts.push({ c: optColor(f, b), t: b, w: 1 }); return; }
      [].concat(x).slice(0, 3).forEach(v => parts.push({ c: optColor(f, v), t: v, w: 1 }));
    });
    return parts;
  }
  // แบบเส้น: el.dash = 'dash' (ประ) | 'dot' (จุดไข่ปลา) | ว่าง = ทึบ
  function dashOf(g, el, k) { const lw = g.lineWidth; if (el.dash === 'dash') { g.lineCap = 'butt'; g.setLineDash([Math.max(1.5 * k, lw * 4), Math.max(1 * k, lw * 2.5)]); } else if (el.dash === 'dot') { g.lineCap = 'round'; g.setLineDash([0.01, Math.max(0.9 * k, lw * 2.2)]); } else g.setLineDash([]); }
  function showFor(el, bill, tpl) {
    if (el.ifPaid && tpl) { const f = tpl.fields.find(f => f.label === el.ifPaid && f.type === 'calc'); const x = f ? calcVal(tpl, f, bill.v) : ''; if (x === '' || x > 0) return false; }
    if (el.ifField && tpl) { const f = tpl.fields.find(f => f.label === el.ifField); if (!f || isEmpty(f, bill.v[f.id])) return false; }
    if (el.t === 'fpattern' && el.hideEmpty !== false && tpl) { const f = tpl.fields.find(f => f.label === el.field); if (f && isEmpty(f, bill.v[f.id])) return false; }
    return !el.status || !el.status.length ? true : el.status.indexOf(bill.st) >= 0 && !!bill.no;
  }

  // วาด 1 แผ่น · imgs = { fieldId: [HTMLImageElement] } · cache = { src: HTMLImageElement }
  function drawPage(page, tpl, bill, imgs, cache, opt) {
    opt = opt || {};
    const k = opt.px || PX, c = opt.canvas || document.createElement('canvas');
    c.width = Math.round(PAPER.w * k); c.height = Math.round(PAPER.h * k);
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    const els = pageEls(tpl, page);
    const B = opt.bounds;
    els.forEach((el, i) => { if (el.t !== 'stamp') { const r = drawEl(g, el, tpl, bill, imgs, cache, k); if (B && r) B[i] = r; } });
    els.forEach((el, i) => { if (el.t === 'stamp') { const r = drawEl(g, el, tpl, bill, imgs, cache, k); if (B && r) B[i] = r; } });
    return c;
  }
  function pageEls(tpl, page) {
    if (page.same) { const p = tpl.pages.find(p => p.id === page.same); if (p && p !== page) return (p.els || []).map(e => page.title && e.role === 'title' ? Object.assign({}, e, { text: page.title }) : e); }
    return page.els || [];
  }
  const ROT_T = { text: 1, box: 1, table: 1, duetbl: 1, fpattern: 1, image: 1, fimage: 1 };
  function drawEl(g, el, tpl, bill, imgs, cache, k) {
    if (!showFor(el, bill, tpl)) return null;
    const x = el.x * k, y = el.y * k, w = (el.w || 10) * k, h = (el.h || 10) * k;
    let bnd = { x: el.x, y: el.y, w: el.w || 10, h: el.h || 10 };
    g.save();
    g.globalAlpha = el.t === 'stamp' ? 1 : (el.op == null ? 1 : el.op);
    if (+el.tr && el.h && ROT_T[el.t]) {   // หมุนชิ้น 90/180/270° (ข้อความ รหัส ตาราง รูป กล่อง · กรอบบนกระดาษคงเดิม · 90/270 = กว้าง↔สูง สลับตอนวาด)
      const tr = +el.tr, side = tr % 180 !== 0;
      g.translate(x + w / 2, y + h / 2); g.rotate(tr * Math.PI / 180);
      const e2 = Object.assign({}, el, { tr: 0, x: -(side ? el.h : el.w || 10) / 2, y: -(side ? el.w || 10 : el.h) / 2, w: side ? el.h : el.w, h: side ? el.w || 10 : el.h });
      drawEl(g, e2, tpl, bill, imgs, cache, k);
    } else if (el.t === 'text') {
      const size = (el.size || 9) * PT * k, lh = size * (el.lh || 1.35), pad = el.border || el.bg ? 1 * k : 0;
      g.font = (el.bold ? 'bold ' : '') + size + 'px ' + FONT; g.textBaseline = 'top';
      const lines = fitLines(g, el, tpl, bill, size, w - pad * 2, el.h ? Math.max(1, Math.floor((h - pad * 2) / lh + 0.01)) : 0);
      const hh = el.h ? h : lines.length * lh + pad * 2;
      if (el.bg) { g.fillStyle = el.bg; g.fillRect(x, y, w, hh); }
      if (el.border) { g.strokeStyle = el.color || '#111'; g.lineWidth = (el.bw || 0.35) * k; g.strokeRect(x, y, w, hh); }
      g.fillStyle = el.color || '#111'; g.textAlign = el.align === 'c' ? 'center' : el.align === 'r' ? 'right' : 'left';
      const tx = el.align === 'c' ? x + w / 2 : el.align === 'r' ? x + w - pad : x + pad;
      lines.forEach((ln, i) => { if (ln.s !== size) g.font = (el.bold ? 'bold ' : '') + ln.s + 'px ' + FONT; g.fillText(ln.t, tx, y + pad + i * lh + size * 0.08 + (size - ln.s) * 0.5); if (ln.s !== size) g.font = (el.bold ? 'bold ' : '') + size + 'px ' + FONT; });
      bnd.h = hh / k;
    } else if (el.t === 'line') {
      g.strokeStyle = el.color || '#111'; g.lineWidth = (el.bw || 0.3) * k;
      dashOf(g, el, k);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.stroke();
      bnd = { x: el.x, y: el.y - 1, w: el.w || 10, h: 2 };
    } else if (el.t === 'box') {
      if (el.bg) { g.fillStyle = el.bg; g.fillRect(x, y, w, h); }
      g.strokeStyle = el.color || '#111'; g.lineWidth = (el.bw || 0.35) * k; dashOf(g, el, k); g.strokeRect(x, y, w, h);
    } else if (el.t === 'table') { // ตาราง: หัวตาราง + หัวคอลัมน์ + rows แถว · คอลัมน์ k: 'n' รอบที่, 'due' วันครบกำหนด (วันที่ + step×รอบ), '' ว่างไว้เขียน, 'txt' ข้อความ (แทน {หัวข้อ} {รอบ})
      const cols = (el.cols && el.cols.length ? el.cols : [{ h: '', w: 1, k: '' }]), rows = Math.max(1, el.rows || 5), size = (el.size || 8) * PT * k, col = el.color || '#111';
      const f = tpl.fields.find(f => f.label === (el.field || 'วันที่')), base = new Date(((f && bill.v[f.id]) || bill.at || new Date().toISOString()).slice(0, 10) + 'T00:00:00'), step = Math.max(1, el.step || 15);
      const nHead = (el.title ? 1 : 0) + (el.head === false ? 0 : 1), rh = h / (rows + nHead), sw = cols.reduce((a, c) => a + (+c.w || 1), 0);
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = (el.bw || 0.2) * k; g.textBaseline = 'middle'; dashOf(g, el, k);
      const fit = (txt, maxW) => { txt = String(txt); while (txt.length > 1 && g.measureText(txt).width > maxW) txt = txt.slice(0, -1); return txt; };
      let yy = y;
      if (el.title) { g.font = 'bold ' + size + 'px ' + FONT; g.textAlign = 'center'; g.strokeRect(x, yy, w, rh); g.fillText(fit(fill(tpl, bill, el.title), w - 2 * k), x + w / 2, yy + rh / 2); yy += rh; }
      const xs = []; let ax = x; cols.forEach(c => { const cw = w * (+c.w || 1) / sw; xs.push([ax, cw]); ax += cw; });
      if (el.head !== false) { g.font = 'bold ' + size + 'px ' + FONT; g.textAlign = 'center'; if (el.hbg) { g.fillStyle = el.hbg; g.fillRect(x, yy, w, rh); g.fillStyle = col; } cols.forEach((c, i) => { g.strokeRect(xs[i][0], yy, xs[i][1], rh); g.fillText(fit(c.h || '', xs[i][1] - 1.5 * k), xs[i][0] + xs[i][1] / 2, yy + rh / 2); }); yy += rh; }
      const dfmt = d => d.getDate() + '/' + (d.getMonth() + 1) + '/' + String(d.getFullYear() + 543).slice(-2);
      for (let r = 0; r < rows; r++) {
        const n = (el.start || 1) + r;
        cols.forEach((c, i) => {
          g.strokeRect(xs[i][0], yy, xs[i][1], rh);
          let txt = '';
          if (c.k === 'n') txt = (c.pre || '') + n;
          else if (c.k === 'due' && !isNaN(base)) { const d = new Date(base.getTime()); d.setDate(d.getDate() + step * n); txt = dfmt(d); }
          else if (c.k === 'txt') txt = fill(tpl, bill, String(c.v || '').replace(/\{รอบ\}/g, n));
          if (txt) { g.font = (c.b ? 'bold ' : '') + size + 'px ' + FONT; g.textAlign = c.a === 'l' ? 'left' : c.a === 'r' ? 'right' : 'center'; g.fillText(fit(txt, xs[i][1] - 1.5 * k), c.a === 'l' ? xs[i][0] + 1 * k : c.a === 'r' ? xs[i][0] + xs[i][1] - 1 * k : xs[i][0] + xs[i][1] / 2, yy + rh / 2); }
        });
        yy += rh;
      }
    } else if (el.t === 'duetbl') { // ตารางวันครบกำหนด: บวกทีละ step วันจากวันที่ในหัวข้อ จนเต็มกรอบ (แสดงอย่างเดียว ไม่บันทึก)
      const f = tpl.fields.find(f => f.label === (el.field || 'วันที่')), base = new Date(((f && bill.v[f.id]) || bill.at || new Date().toISOString()).slice(0, 10) + 'T00:00:00');
      const size = (el.size || 8) * PT * k, rh = size * 1.75, cols = Math.max(1, el.cols || 2), step = Math.max(1, el.step || 15), col = el.color || '#111';
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 0.2 * k; g.textBaseline = 'middle';
      let top = y;
      if (el.title) { g.font = 'bold ' + size + 'px ' + FONT; g.textAlign = 'center'; g.strokeRect(x, y, w, rh); g.fillText(fill(tpl, bill, el.title), x + w / 2, y + rh / 2); top += rh; }
      const rows = Math.max(1, Math.floor((y + h - top) / rh + 0.01)), cw = w / cols, d2 = n => String(n).padStart(2, '0');
      if (!isNaN(base)) for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
        const n = c * rows + r + 1, d = new Date(base.getTime()); d.setDate(d.getDate() + step * n);
        const cx = x + c * cw, cy = top + r * rh; g.strokeRect(cx, cy, cw, rh);
        g.font = size + 'px ' + FONT; g.textAlign = 'left'; g.fillText((el.label || 'รอบที่') + ' ' + n, cx + 1 * k, cy + rh / 2);
        g.font = 'bold ' + size + 'px ' + FONT; g.textAlign = 'right'; g.fillText(d.getDate() + '-' + d2(d.getMonth() + 1) + '-' + String(d.getFullYear() + 543).slice(-2), cx + cw - 1 * k, cy + rh / 2);
      }
      bnd.h = el.h || 10;
    } else if (el.t === 'fpattern') {
      const f = tpl.fields.find(f => f.label === el.field), pc = parsePass(f ? bill.v[f.id] : ''), side = Math.min(w, h);
      g.strokeStyle = '#999'; g.lineWidth = 0.2 * k; if (el.border !== false && !(pc.c && pc.m !== 'วาด')) g.strokeRect(x, y, w, h);
      if (pc.m === 'วาด' && pc.c) {
        const seq = pc.c.split('-').map(Number).filter(n => n >= 1 && n <= 9), s = side / 3, ox = x + (w - side) / 2, oy = y + (h - side) / 2;
        const P = n => [ox + ((n - 1) % 3 + 0.5) * s, oy + (Math.floor((n - 1) / 3) + 0.5) * s];
        g.strokeStyle = el.color || '#111'; g.lineWidth = Math.max(0.35 * k, s * 0.07); g.lineCap = g.lineJoin = 'round';
        g.beginPath(); seq.forEach((n, i) => { const p = P(n); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.stroke();
        for (let n = 1; n <= 9; n++) { const p = P(n), i = seq.indexOf(n); g.beginPath(); g.arc(p[0], p[1], s * (i === 0 ? 0.17 : 0.09), 0, 7); g.fillStyle = i === 0 ? '#16a34a' : i > 0 ? (el.color || '#111') : '#bbb'; g.fill(); }
        g.fillStyle = '#fff'; g.font = 'bold ' + s * 0.2 + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; const p0 = P(seq[0]); if (seq.length) g.fillText('1', p0[0], p0[1] + s * 0.01);
      } else if (pc.c) {
        // ตัวเลข/ตัวอักษร: ไม่มีกรอบ แสดง "รหัส : 1234"
        const txt = (el.pre == null ? 'รหัส : ' : el.pre) + pc.c; let fs = 3.6 * k; g.font = 'bold ' + fs + 'px ' + FONT; const tw = g.measureText(txt).width; if (tw > w) { fs *= w / tw; g.font = 'bold ' + fs + 'px ' + FONT; }
        g.fillStyle = el.color || '#111'; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(txt, x, y);
      } else { // ไม่มีรหัส = จุดว่าง 9 จุด ให้ลูกค้าวาดลงกระดาษเองได้
        const s = side / 3, ox = x + (w - side) / 2, oy = y + (h - side) / 2;
        g.fillStyle = el.color || '#111';
        for (let n = 0; n < 9; n++) { g.beginPath(); g.arc(ox + (n % 3 + 0.5) * s, oy + (Math.floor(n / 3) + 0.5) * s, Math.max(0.5 * k, s * 0.08), 0, 7); g.fill(); }
      }
    } else if (el.t === 'image' || el.t === 'fimage') {
      let im = null;
      if (el.t === 'image') im = el.src && cache[el.src];
      else { const f = tpl.fields.find(f => f.label === el.field); im = f && imgs && imgs[f.id] && imgs[f.id][el.idx || 0]; }
      if (im && im.naturalWidth) {
        // rot:'auto' = รูปแนวตั้งในกรอบแนวนอน (หรือกลับกัน) หมุน 90° ให้ตรงกรอบ · fit:'cover' = เต็มกรอบ ตัดส่วนเกิน (ค่าเดิม = ทั้งรูปอยู่ในกรอบ)
        const turn = el.rot === 'auto' && (im.naturalWidth > im.naturalHeight) !== (w > h), nw = turn ? im.naturalHeight : im.naturalWidth, nh = turn ? im.naturalWidth : im.naturalHeight;
        const r = (el.fit === 'cover' ? Math.max : Math.min)(w / nw, h / nh), iw = nw * r, ih = nh * r;
        g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x + w / 2, y + h / 2); if (turn) g.rotate(-Math.PI / 2);
        if (turn) g.drawImage(im, -ih / 2, -iw / 2, ih, iw); else g.drawImage(im, -iw / 2, -ih / 2, iw, ih);
        g.restore();
        if (el.border) { g.strokeStyle = '#9ca3af'; g.lineWidth = 0.3 * k; g.strokeRect(x, y, w, h); }
      } else if (el.t === 'fimage' && !bill.no) {
        g.strokeStyle = '#bbb'; g.setLineDash([1 * k, 1 * k]); g.strokeRect(x, y, w, h); g.setLineDash([]);
        g.fillStyle = '#999'; g.font = (2.5 * k) + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(el.field || 'รูป', x + w / 2, y + h / 2);
      }
    } else if (el.t === 'stripe') {
      const parts = stripeParts(tpl, bill, el), th = (el.thick || 8) * k, side = el.side || 'r';
      const W = g.canvas.width, H = g.canvas.height, vert = side !== 't';
      bnd = vert ? { x: side === 'r' ? PAPER.w - (el.thick || 8) : 0, y: 0, w: el.thick || 8, h: PAPER.h } : { x: 0, y: 0, w: PAPER.w, h: el.thick || 8 };
      const len = vert ? H : W, tot = parts.reduce((a, p) => a + p.w, 0) || 1, gap = 0.5 * k;
      let pos = 0;
      parts.forEach(p => {
        const L = len * p.w / tot;
        const rx = vert ? (side === 'r' ? W - th : 0) : pos, ry = vert ? pos : 0, rw = vert ? th : L - gap, rh = vert ? L - gap : th;
        g.fillStyle = p.c; g.fillRect(rx, ry, rw, rh);
        if (el.label !== false) {
          g.save(); g.fillStyle = '#fff'; g.font = 'bold ' + Math.min(th * 0.55, 3.2 * k) + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 0.4 * k;
          g.translate(rx + rw / 2, ry + rh / 2); if (vert) g.rotate(Math.PI / 2); g.fillText(p.t, 0, 0); g.restore();
        }
        pos += L;
      });
    } else if (el.t === 'stamp' && el.clip && el.w && el.h) {   // แถบคาดเฉพาะในกรอบ (เช่น คาดสำเนาบัตร): เส้นคู่ + ตัวหนังสือสี แนวทแยงมุมกรอบ ไม่ทึบ
      g.beginPath(); g.rect(x, y, w, h); g.clip();
      const ang = el.angle == null ? -Math.atan2(h, w) : el.angle * Math.PI / 180, D = Math.hypot(w, h), lines = fill(tpl, bill, el.text).split('\n');
      let size = (el.size || 8) * PT * k; g.font = 'bold ' + size + 'px ' + FONT;
      const widest = () => Math.max(...lines.map(l => g.measureText(l).width)); while (widest() > D * 0.9 && size > 3 * k) { size *= 0.94; g.font = 'bold ' + size + 'px ' + FONT; }
      const lh = size * (el.lh || 1.3), bandH = lines.length * lh + 2.4 * k, col = el.color || '#1d4ed8';
      g.translate(x + w / 2, y + h / 2); g.rotate(ang);
      g.fillStyle = 'rgba(255,255,255,' + (el.op == null ? 0.45 : el.op) + ')'; g.fillRect(-D / 2, -bandH / 2, D, bandH);
      g.strokeStyle = col; g.lineWidth = 0.35 * k; [-bandH / 2, bandH / 2].forEach(yy => { g.beginPath(); g.moveTo(-D / 2, yy); g.lineTo(D / 2, yy); g.stroke(); });
      g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((ln, i) => g.fillText(ln, 0, -bandH / 2 + 1.2 * k + lh * (i + 0.5)));
    } else if (el.t === 'stamp') {
      const W = g.canvas.width, size = (el.size || 14) * PT * k, ang = (el.angle == null ? -28 : el.angle) * Math.PI / 180;
      const lines = fill(tpl, bill, el.text).split('\n');
      const cy = (el.y || 60) * k, pad = 1.6 * k, hs = lines.map((ln, i) => i ? size * 0.6 * (el.lh || 1.3) : size * 1.2), bandH = hs.reduce((x, y) => x + y, 0) + pad * 2;
      bnd = { x: 8, y: (cy - bandH / 2) / k, w: PAPER.w - 16, h: bandH / k };
      const op = el.op == null ? 0.85 : el.op;
      g.translate(W / 2, cy); g.rotate(ang);
      g.fillStyle = hexA(el.color || '#16a34a', op); g.fillRect(-W, -bandH / 2, W * 2, bandH);
      g.strokeStyle = 'rgba(255,255,255,' + Math.min(1, op + 0.1) + ')'; g.lineWidth = 0.4 * k;
      [-bandH / 2 + 0.7 * k, bandH / 2 - 0.7 * k].forEach(yy => { g.beginPath(); g.moveTo(-W, yy); g.lineTo(W, yy); g.stroke(); });
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      let yy = -bandH / 2 + pad;
      lines.forEach((ln, i) => { const s = i ? size * 0.6 : size; g.font = (i ? '' : 'bold ') + s + 'px ' + FONT; g.fillText(ln, 0, yy + hs[i] / 2); yy += hs[i]; });
    }
    g.restore();
    return bnd;
  }

  // โหลดรูปที่แม่แบบใช้ (โลโก้) เข้าคลัง
  function loadImg(src) { return new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }
  async function prepare(tpl, cache) {
    const srcs = new Set(); tpl.pages.forEach(p => (p.els || []).forEach(e => { if (e.t === 'image' && e.src) srcs.add(e.src); }));
    await Promise.all([...srcs].filter(s => !cache[s]).map(async s => { cache[s] = await loadImg(s); }));
    try { await document.fonts.load('16px Sarabun'); await document.fonts.load('bold 16px Sarabun'); } catch (e) {}
  }

  // ---------- ปริ้น ----------
  const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function method(pref) { return pref === 'dialog' || pref === 'pdf' ? pref : (IS_IOS ? 'pdf' : 'dialog'); }
  function b64ToBytes(b64) { const bin = atob(b64), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
  function buildPdf(jpegs, PW, PH) {
    const pt = v => (v * 72 / 25.4).toFixed(2), enc = new TextEncoder(), parts = [], offs = [];
    let len = 0; const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const n = jpegs.length, o0 = 3;
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    offs[1] = len; put('1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n');
    const kids = []; for (let i = 0; i < n; i++) kids.push((o0 + i * 3) + ' 0 R');
    offs[2] = len; put('2 0 obj<</Type/Pages/Count ' + n + '/Kids[' + kids.join(' ') + ']>>endobj\n');
    jpegs.forEach((j, i) => {
      const po = o0 + i * 3, co = po + 1, io = po + 2, content = 'q ' + pt(PW) + ' 0 0 ' + pt(PH) + ' 0 0 cm /Im0 Do Q';
      offs[po] = len; put(po + ' 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 ' + pt(PW) + ' ' + pt(PH) + ']/Resources<</XObject<</Im0 ' + io + ' 0 R>>>>/Contents ' + co + ' 0 R>>endobj\n');
      offs[co] = len; put(co + ' 0 obj<</Length ' + content.length + '>>stream\n' + content + '\nendstream endobj\n');
      offs[io] = len; put(io + ' 0 obj<</Type/XObject/Subtype/Image/Width ' + j.w + '/Height ' + j.h + '/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ' + j.bytes.length + '>>stream\n');
      put(j.bytes); put('\nendstream endobj\n');
    });
    const total = o0 + n * 3, xref = len;
    let x = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
    for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
    put(x + 'trailer<</Size ' + total + '/Root 1 0 R>>\nstartxref\n' + xref + '\n%%EOF');
    return new Blob(parts, { type: 'application/pdf' });
  }
  // ต้องเรียกทันทีตอนกดปุ่ม (ห้าม await ก่อน) เพื่อให้ iPhone เปิดหน้าแชร์ได้
  function print(canvases, name, pref) {
    if (!canvases.length) { alert('ไม่มีแผ่นที่จะปริ้น'); return; }
    if (method(pref) === 'dialog') {
      const box = document.getElementById('printArea'); box.innerHTML = '';
      canvases.forEach(c => { const im = new Image(); im.src = c.toDataURL('image/png'); box.appendChild(im); });
      setTimeout(() => window.print(), 60); return;
    }
    const jpegs = canvases.map(c => ({ w: c.width, h: c.height, bytes: b64ToBytes(c.toDataURL('image/jpeg', 0.92).split(',')[1]) }));
    const blob = buildPdf(jpegs, PAPER.w, PAPER.h), file = new File([blob], (name || 'bill') + '.pdf', { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file], title: name }).catch(err => { if (err && err.name !== 'AbortError') openPdf(blob); });
    else openPdf(blob);
  }
  function openPdf(blob) { const url = URL.createObjectURL(blob), w = window.open(url, '_blank'); if (!w) location.href = url; setTimeout(() => URL.revokeObjectURL(url), 60000); }

  function toIsoDate(x) {
    x = String(x == null ? '' : x).trim(); let m;
    if (/^\d{8}$/.test(x)) { let y = +x.slice(0, 4); if (y > 2400) y -= 543; return y + '-' + x.slice(4, 6) + '-' + x.slice(6, 8); }   // 25691219 (พ.ศ. แบบแอปหลัก)
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(x))) { let y = +m[3]; if (y < 100) y += 2500; if (y > 2400) y -= 543; return y + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); }
    if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(x))) { let y = +m[1]; if (y > 2400) y -= 543; return y + '-' + m[2] + '-' + m[3]; }
    return x;
  }
  // ข้อมูลตามชื่อหัวข้อ (เช่นจากแอปหลัก) → บิลสำหรับวาด · d = { no, at, by, v: { 'ชื่อหัวข้อ': ค่า } } · แอปหลักใช้ฟังก์ชันนี้ด้วย
  function fromRaw(t, d) {
    const raw = d.v || {}, v = {};
    t.fields.forEach(f => {
      let x = raw[f.label];
      if (f.type === 'model' && raw['ยี่ห้อ'] != null && raw['รุ่น'] != null && (x == null || x === raw['ยี่ห้อ'] || x === raw['รุ่น'])) x = (String(raw['ยี่ห้อ'] || '') + ' ' + String(raw['รุ่น'] || '')).trim();   // แอปหลักส่ง ยี่ห้อ/รุ่น แยก แต่แม่แบบใช้ช่อง ยี่ห้อ-รุ่น ช่องเดียว
      if (x == null || x === '') return;
      if (f.type === 'date') x = toIsoDate(x);
      else if (f.type === 'multi') x = Array.isArray(x) ? x : String(x).split(/\s*,\s*/).filter(Boolean);
      else if (f.type === 'money' || f.type === 'number') x = String(x).replace(/,/g, '');
      else if (Array.isArray(x)) x = x.join(', ');
      v[f.id] = x;
    });
    const at = d.at && !isNaN(new Date(d.at)) ? new Date(d.at).toISOString() : new Date().toISOString(), s0 = (t.statuses[0] || {}).name || '';
    return { no: String(d.no || raw['เลขที่สัญญา'] || ''), tpl: t.code, at, sat: at, by: String(d.by || raw['ผู้บันทึก'] || ''), st: s0, done: false, ref: '', v, img: {}, log: [] };
  }
  window.BillRender = { shortModel, fromRaw, toIsoDate, calcVal, noColor, qColor, hexA, parsePass, splitModel, BRAND_C, PX, PAPER, PALETTE, hashColor, optColor, money, thDate, thDateTime, fill, fmtVal, drawPage, pageEls, prepare, loadImg, print, method, IS_IOS };
})();
