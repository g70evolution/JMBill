// อ่านบัตรประชาชนจากรูป (ทำในเครื่อง ไม่ส่งรูปออกนอกเครื่อง) ด้วย Tesseract.js · โหลดตัวอ่านครั้งแรกเมื่อใช้
(function () {
  const CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@7/dist/tesseract.min.js';
  const LANG = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/';
  const okId = s => { if (!/^\d{13}$/.test(s)) return false; let n = 0; for (let i = 0; i < 12; i++) n += +s[i] * (13 - i); return (11 - n % 11) % 10 === +s[12]; };
  const PRE = ['นางสาว', 'น.ส.', 'นาย', 'นาง', 'ด.ช.', 'ด.ญ.', 'เด็กชาย', 'เด็กหญิง'];
  // เลขบัตร: เลข 13 หลักที่หลักตรวจสอบถูก · ดูทีละบรรทัด เลขพอดี 13 หลักก่อน แล้วค่อยหาในบรรทัดที่ยาวกว่า (ไม่ต่อข้ามบรรทัด กันเลขมั่ว)
  function findId(text) {
    const th = s => s.replace(/[๐-๙]/g, c => '๐๑๒๓๔๕๖๗๘๙'.indexOf(c)), lines = th(String(text || '')).split('\n').map(l => l.replace(/[Oo]/g, '0').replace(/[^\d]/g, '')).filter(d => d.length >= 13);
    // บัตรพิมพ์เป็นกลุ่ม 1 4 5 2 1 หลัก (เช่น 1 1037 01234 56 3) → หาแบบมีเว้นวรรคก่อน กันตัวหนังสือหน้าเลขที่ถูกอ่านเป็นตัวเลข
    const raw = th(String(text || '')).replace(/[Oo]/g, '0'), g = /(?:^|[^\d])(\d)[ -]{1,3}(\d{4})[ -]{1,3}(\d{5})[ -]{1,3}(\d{2})[ -]{1,3}(\d)(?![\d])/g;
    for (let mm; (mm = g.exec(raw));) { const d = mm.slice(1, 6).join(''); if (okId(d)) return d; }
    // ไม่พบแบบกลุ่ม: บรรทัดที่ยาวกว่า 13 หลัก ไล่จากท้ายบรรทัด (ตัวหนังสือที่อ่านผิดเป็นเลขมักอยู่หน้าเลขบัตร)
    return lines.find(d => d.length === 13 && okId(d)) || (() => { for (const d of lines) for (let i = d.length - 13; i >= 0; i--) if (okId(d.slice(i, i + 13))) return d.slice(i, i + 13); return ''; })();
  }
  // แยกข้อความจากบัตร → { id, pre, name, sur }
  function parse(text) {
    const out = { id: '', pre: '', name: '', sur: '', raw: text };
    const t = String(text || '').replace(/\r/g, '');
    out.id = findId(t);
    // ชื่อไทย: บรรทัด "ชื่อตัวและชื่อสกุล ..." (เทียบแบบไม่สนสระบน/วรรณยุกต์ เผื่อตัวอ่านตกหล่น) → บรรทัดที่มีคำนำหน้า → บรรทัดก่อน "Name"
    const lines = t.split('\n').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean), bare = s => s.replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, '');
    const M = '[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]*', LBL = new RegExp('^.*?(ช' + M + 'อ' + M + '\\s*ส' + M + 'ก' + M + 'ล' + M + '|ช' + M + 'อ' + M + 'ต' + M + 'ว' + M + '\\S*)');
    // คำนำหน้าแบบยอมให้มีสระบน/วรรณยุกต์แทรก (ตัวอ่านมักอ่าน "นาย" เป็น "นําย")
    const preRe = p => new RegExp('(^|\\s|[^ก-๙])(' + p.split('').map(c => c === '.' ? '\\.' : c + M).join('') + ')\\s*(?=[ก-๙])');
    const findPre = s => { for (const p of PRE) { const m = preRe(p).exec(s); if (m) return { p, i: m.index + m[1].length, n: m[2].length }; } return null; };
    const hasPre = s => !!findPre(s);
    let ln = (lines.find(s => /ชอตว|ชอสกล/.test(bare(s).replace(/\s/g, ''))) || '').replace(LBL, '').trim();
    if (!ln || !hasPre(ln)) ln = lines.find(hasPre) || ln;
    if (!ln) { const i = lines.findIndex(s => /^(name|mr|mrs|miss)\b/i.test(s)); if (i > 0) ln = lines[i - 1].replace(LBL, '').trim(); }
    const fp = findPre(ln);
    if (fp) { out.pre = fp.p; ln = ln.slice(fp.i + fp.n); }
    ln = ln.replace(/\u0E4D\u0E32/g, '\u0E33');   // "ํา" ที่ตัวอ่านแยก → "ำ"
    const ws = ln.replace(/[^ก-๙\s]/g, ' ').split(/\s+/).filter(w => w.length > 1);
    if (ws.length) { out.name = ws[0]; out.sur = ws[1] || ''; }   // นามสกุลไทยเป็นคำเดียว · คำต่อท้ายมักเป็นเศษที่อ่านผิด
    return out;
  }
  let worker = null, wnum = null;
  function loadLib() { return window.Tesseract ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement('script'); s.src = CDN; s.onload = res; s.onerror = () => rej(new Error('โหลดตัวอ่านบัตรไม่ได้ (ต้องต่อเน็ตครั้งแรก)')); document.head.appendChild(s); }); }
  async function getWorker(onp) {
    if (worker) return worker;
    await loadLib();
    worker = await window.Tesseract.createWorker('tha', 1, { langPath: LANG + 'tha/4.0.0_best_int', logger: m => onp && m.status && onp(m) });
    return worker;
  }
  // ย่อ/ทำเป็นขาวดำก่อนอ่าน (เร็วขึ้น อ่านแม่นขึ้น)
  function prep(dataUrl) {
    return new Promise(res => { const im = new Image(); im.onload = () => { const k = Math.min(1, 1600 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); const g = c.getContext('2d'); g.filter = 'grayscale(1) contrast(1.4)'; g.drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.92)); }; im.onerror = () => res(dataUrl); im.src = dataUrl; });
  }
  // ตัวอ่านตัวเลขอย่างเดียว (อังกฤษ) อ่านเลขบัตรแม่นกว่าตัวอ่านภาษาไทย
  async function getNum() {
    if (wnum) return wnum; await loadLib();
    wnum = await window.Tesseract.createWorker('eng', 1, { langPath: LANG + 'eng/4.0.0_best_int' });
    await wnum.setParameters({ tessedit_char_whitelist: '0123456789 ', tessedit_pageseg_mode: '11' });
    return wnum;
  }
  // ---- อ่านทีละกรอบ (v0.1.112) ----
  // กรอบ = [ซ้าย, บน, กว้าง, สูง] เป็นสัดส่วนของบัตร · แอดมินปรับได้ในหน้า กรอบอ่านบัตร (เก็บใน Apps Script ใช้ทุกเครื่อง)
  const FIELDS = [
    { k: 'id', label: 'เลขบัตรประชาชน', color: '#2563eb', z: [0.42, 0.11, 0.39, 0.10], on: 1, must: 1 },
    { k: 'name', label: 'ชื่อ - นามสกุล', color: '#16a34a', z: [0.275, 0.208, 0.70, 0.12], on: 1, must: 1 },
    { k: 'bd', label: 'วันเกิด', color: '#b45309', z: [0.33, 0.465, 0.33, 0.08], on: 0 },
    { k: 'exp', label: 'วันบัตรหมดอายุ', color: '#9333ea', z: [0.53, 0.79, 0.19, 0.08], on: 0 },
    { k: 'addr', label: 'ที่อยู่', color: '#0f766e', z: [0.10, 0.665, 0.62, 0.145], on: 0 }
  ];
  const ID_AT = [0.594, 0.158, 0.31];   // จุดกลางและความกว้างของตัวเลขบนบัตรที่วางตรงกรอบ ใช้คำนวณว่าบัตรเยื้อง/เอียง/ย่อเท่าไร
  const okZ = z => Array.isArray(z) && z.length === 4 && z.every(n => typeof n === 'number' && isFinite(n)) && z[2] >= 0.04 && z[3] >= 0.03 && z[0] >= -0.05 && z[1] >= -0.05 && z[0] + z[2] <= 1.05 && z[1] + z[3] <= 1.05;
  function zones(cfg) { const o = {}; FIELDS.forEach(f => { const c = cfg && cfg[f.k] || {}; o[f.k] = { z: (okZ(c.z) ? c.z : f.z).slice(), on: f.must ? 1 : c.on != null ? (c.on ? 1 : 0) : f.on }; }); return o; }
  const loadImg = u => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('เปิดรูปบัตรไม่ได้')); i.src = u; });
  const grow = (z, x, y) => [z[0] - x, z[1] - y, z[2] + 2 * x, z[3] + 2 * y];
  // ตัดตามกรอบ หมุนให้ตรง ขยายให้สูง H พิกเซล · light = ปรับแสงเฉพาะที่ (หารด้วยพื้นหลังเบลอ แก้เงา/แสงสะท้อน)
  function crop(im, z, H, ang, light) {
    const W = im.width, h = im.height, k = H / (z[3] * h), c = document.createElement('canvas'); c.width = Math.max(8, Math.round(z[2] * W * k)); c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.fillStyle = '#ccc'; g.fillRect(0, 0, c.width, H);
    g.translate(c.width / 2, H / 2); g.rotate(-(ang || 0)); g.scale(k, k); g.translate(-(z[0] + z[2] / 2) * W, -(z[1] + z[3] / 2) * h); g.drawImage(im, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);
    if (light == null) return c;
    const A = g.getImageData(0, 0, c.width, H), D = A.data, N = D.length / 4, L = new Float32Array(N);
    for (let i = 0; i < N; i++) L[i] = D[i * 4] * 0.299 + D[i * 4 + 1] * 0.587 + D[i * 4 + 2] * 0.114;
    if (light) { const bg = blur(L, c.width, H, Math.max(4, Math.round(H / 3))); for (let i = 0; i < N; i++) L[i] = Math.min(511, L[i] / Math.max(30, bg[i]) * 300); }
    const hs = new Uint32Array(512); for (let i = 0; i < N; i++) hs[L[i] | 0]++;
    let lo = 0, hi = 511, n = 0; for (; n < N * 0.01 && lo < 511; lo++) n += hs[lo]; n = 0; for (; n < N * 0.3 && hi > 0; hi--) n += hs[hi];
    const r = 255 / Math.max(20, hi - lo); for (let i = 0; i < N; i++) { const v = Math.max(0, Math.min(255, (L[i] - lo) * r)); D[i * 4] = D[i * 4 + 1] = D[i * 4 + 2] = v; D[i * 4 + 3] = 255; }
    g.putImageData(A, 0, 0); return c;
  }
  // เบลอแบบกล่อง 2 รอบ เขียนเอง เพราะ canvas filter ใช้ไม่ได้บน iPhone (Safari)
  function blur(src, w, h, r) {
    let a = src; for (let p = 0; p < 2; p++) {
      const b = new Float32Array(a.length), c = new Float32Array(a.length);
      for (let y = 0; y < h; y++) { let s = 0, n = 0; for (let x = 0; x < Math.min(r, w); x++) { s += a[y * w + x]; n++; } for (let x = 0; x < w; x++) { if (x + r < w) { s += a[y * w + x + r]; n++; } if (x - r - 1 >= 0) { s -= a[y * w + x - r - 1]; n--; } b[y * w + x] = s / n; } }
      for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = 0; y < Math.min(r, h); y++) { s += b[y * w + x]; n++; } for (let y = 0; y < h; y++) { if (y + r < h) { s += b[(y + r) * w + x]; n++; } if (y - r - 1 >= 0) { s -= b[(y - r - 1) * w + x]; n--; } c[y * w + x] = s / n; } }
      a = c;
    } return a;
  }
  // เลขบัตร: คืนเลข + ตำแหน่งจริงบนรูป (ใช้ขยับกรอบอื่นตาม)
  async function idIn(im, z) {
    // เลขที่อ่านผิดก็ผ่านหลักตรวจสอบได้ (ราว 1 ใน 10) → ต้องอ่านได้ตรงกัน 2 รอบ · ไม่ถึง 2 = sure:false ให้คนตรวจ
    const n = await getNum(), H0 = Math.max(110, Math.min(300, Math.round(z[3] * 1000))), got = {};
    const ALL = [[0, 1], [1, 1], [0, 1.35], [1, 0.8], [1, 1.35], [0, 0.8], [1, 1.7], [0, 0.6]];   // 4 รอบแรก · ยังไม่ได้เลยสักเลข = เพิ่มอีก 4 รอบ คนละขนาด/แสง
    for (let i = 0; i < ALL.length; i++) {
      if (i === 4 && Object.keys(got).length) break; const [light, k] = ALL[i];
      const H = Math.round(H0 * k), a = (await n.recognize(crop(im, z, H, 0, light), {}, { text: true, blocks: true })).data, id = findId(a.text); if (!id) continue;
      const l = [].concat(...(a.blocks || []).map(b => [].concat(...b.paragraphs.map(p => p.lines)))).find(x => x.text.replace(/\D/g, '') === id), r = got[id] = got[id] || { id, n: 0 };
      r.n++;
      if (l && r.x == null) {
        const cw = z[2] * im.width * H / (z[3] * im.height), b = l.bbox, f = l.words[0].bbox, e = l.words[l.words.length - 1].bbox;
        r.x = z[0] + (b.x0 + b.x1) / 2 / cw * z[2]; r.y = z[1] + (b.y0 + b.y1) / 2 / H * z[3];
        r.ang = l.words.length > 1 ? Math.atan2((e.y0 + e.y1 - f.y0 - f.y1) / 2, e.x0 - f.x0) : 0; if (Math.abs(r.ang) > 0.12) r.ang = 0;
        r.sc = Math.max(0.8, Math.min(1.12, (b.x1 - b.x0) / cw * z[2] / ID_AT[2]));
      }
      if (r.n > 1) break;
    }
    const R = Object.keys(got).map(k => got[k]).sort((a, b) => b.n - a.n)[0]; if (!R) return { id: '', sure: false, ids: [] }; R.sure = R.n > 1; R.ids = Object.keys(got).sort((a, b) => got[b].n - got[a].n); return R;
  }
  // กรอบ z บนบัตรมาตรฐาน → กรอบบนรูปจริง ตามตำแหน่งเลขบัตรที่เจอ
  function shift(im, z, a) {
    if (!a || a.x == null) return z.slice(); const W = im.width, h = im.height, ex = (z[0] + z[2] / 2 - ID_AT[0]) * W * a.sc, ey = (z[1] + z[3] / 2 - ID_AT[1]) * h * a.sc, c = Math.cos(a.ang), s = Math.sin(a.ang), w = z[2] * a.sc, H = z[3] * a.sc;
    return [a.x + (ex * c - ey * s) / W - w / 2, a.y + (ex * s + ey * c) / h - H / 2, w, H];
  }
  async function tha(cv, onp, psm) { const w = await getWorker(onp); await w.setParameters({ tessedit_pageseg_mode: psm || '6' }); return (await w.recognize(cv)).data; }
  // ชื่อ-นามสกุล: อ่านซ้ำหลายขนาด/หลายแสงแล้วโหวต · ทุกรอบตรงกัน = มั่นใจ · ไม่ตรง = ส่งตัวเลือกอื่นให้แตะเลือก
  async function nameIn(im, z, ang, onp) {
    // 5 รอบแรก · ชื่อหรือนามสกุลยังว่าง = เพิ่มอีก 5 รอบ คนละขนาด/แสง · เรียงตามจำนวนรอบที่ซ้ำ (เท่ากัน = ความชัด)
    const ALL = [[120, 1, 1], [95, 1, 1], [150, 0, 1], [120, 1, 1.25], [80, 0, 1.12], [105, 0, 1], [170, 1, 1.12], [70, 1, 1], [135, 0, 1.35], [200, 1, 1.25]];
    const pr = {}, fn = {}, sn = {}, add = (m, k, v) => { if (k) m[k] = (m[k] || 0) + 1 + v / 1000; }, rank = m => Object.keys(m).sort((a, b) => m[b] - m[a]); let raw = '', n = 0;
    for (let i = 0; i < ALL.length; i++) {
      if (i === 5 && rank(fn).length && rank(sn).length) break; const [H, light, p] = ALL[i];
      const d = await tha(crop(im, grow(z, 0, z[3] * (p - 1) / 2), H, ang, light), onp), q = parse(d.text); raw += d.text.trim() + '\n';
      if (!q.pre || !q.name) continue; add(pr, q.pre, 0); add(fn, q.name, d.confidence); add(sn, q.sur, d.confidence); n++;
    }
    const okTh = x => x && !/[\u0E31\u0E34-\u0E39]{2}|[\u0E48-\u0E4B]{2}/.test(x), top = m => { const r = rank(m), g = r.filter(okTh); return g.length ? g : r; };   // ตัดคำที่สระ/วรรณยุกต์ซ้อนกันผิดรูป
    const N = top(fn), S = top(sn); return { pre: rank(pr)[0] || '', name: N[0] || '', sur: S[0] || '', alt: { name: N.slice(1, 5), sur: S.slice(1, 5) }, sure: { name: n >= 3 && N.length === 1, sur: n >= 3 && S.length === 1 }, raw };
  }
  const MON = ['ม.ค', 'ก.พ', 'มี.ค', 'เม.ย', 'พ.ค', 'มิ.ย', 'ก.ค', 'ส.ค', 'ก.ย', 'ต.ค', 'พ.ย', 'ธ.ค'].map(m => m.replace('.', ''));
  // "9 ก.ค. 2536" → { iso: '1993-07-09', txt: '9/7/2536' } · อ่านไม่ครบ/ไม่ใช่วันที่จริง = ว่าง
  function dateOf(t) {
    const m = /(\d{1,2})\s*([ก-๙]{1,3}[.,\s]{0,2}[ก-๙]{1,2})[.,\s]*(\d{4})/.exec(String(t).replace(/[๐-๙]/g, c => '๐๑๒๓๔๕๖๗๘๙'.indexOf(c))); if (!m) return null;
    const mo = MON.indexOf(m[2].replace(/[.,\s]/g, '')) + 1, y = +m[3] - 543, d = new Date(Date.UTC(y, mo - 1, +m[1])); if (!mo || y < 1900 || y > 2100 || d.getUTCDate() !== +m[1]) return null;
    return { iso: d.toISOString().slice(0, 10), txt: +m[1] + '/' + mo + '/' + m[3] };
  }
  async function extraIn(im, k, z, ang, onp) {
    let raw = ''; for (const [H, light] of k === 'addr' ? [[190, 1], [230, 0], [160, 1], [270, 0]] : [[80, 1], [100, 0], [64, 1], [120, 1], [72, 0], [140, 0]]) {
      const t = (await tha(crop(im, z, H, ang, light), onp)).text.replace(/\u0E4D\u0E32/g, '\u0E33').trim(); raw = raw || t;
      if (k === 'addr') { const a = t.replace(/\s+/g, ' ').replace(/^.*?ท[ก-๙]*อย[ก-๙]*\s*/, '').trim(); if (a) return { txt: a, raw }; } else { const d = dateOf(t); if (d) return Object.assign({ raw }, d); }
    } return { txt: '', raw };
  }
  let chain = Promise.resolve();   // ตัวอ่านมีตัวเดียว ทำทีละงาน
  const queue = fn => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };
  // อ่านทั้งใบแบบเดิม ใช้เป็นตัวสำรองเมื่ออ่านจากกรอบไม่ได้ (เช่น รูปจากอัลบั้มที่ไม่ได้ครอบบัตร)
  async function readAll(dataUrl, onp) {
    const img = await prep(dataUrl), [d, n] = await Promise.all([tha(img, onp, '3'), getNum()]), b = await n.recognize(img), out = parse(d.text); out.id = findId(b.data.text) || out.id; return out;
  }
  // อ่านบัตร → { id, pre, name, sur, alt, sure, z:{กรอบบนรูปจริง}, ang, ex:{bd,exp,addr}, raw }
  function read(dataUrl, onp, cfg) {
    return queue(async () => {
      const im = await loadImg(dataUrl), Z = zones(cfg), T = Z.id.z; await Promise.all([getWorker(onp), getNum()]);
      let a = await idIn(im, grow(T, 0.03, 0.025)); if (!a.sure) { const w = await idIn(im, [T[0] - 0.08, T[1] - 0.08, T[2] + 0.23, T[3] + 0.17]); if (w.sure || !a.id) a = w; }
      const ang = a.ang || 0, z = {}; Object.keys(Z).forEach(k => { if (Z[k].on) z[k] = shift(im, Z[k].z, a); });
      const nm = await nameIn(im, z.name, ang, onp), out = { id: a.id, ids: a.ids || [], pre: nm.pre, name: nm.name, sur: nm.sur, alt: nm.alt, sure: Object.assign({ id: !!a.sure }, nm.sure), z, ang, ex: {}, raw: 'เลข: ' + (a.id || '-') + '\n' + nm.raw };
      if (!out.id || !out.name) { const f = await readAll(dataUrl, onp); out.raw += '— ทั้งใบ —\n' + f.raw; if (!out.id) out.id = f.id; if (!out.name) { out.pre = f.pre; out.name = f.name; out.sur = f.sur; } }
      for (const k of ['bd', 'exp', 'addr']) if (Z[k].on) { out.ex[k] = await extraIn(im, k, z[k], ang, onp); out.raw += '\n' + out.ex[k].raw; }
      return out;
    });
  }
  // อ่านใหม่เฉพาะกรอบเดียว ตรงตามที่ผู้ใช้วาง
  function readOne(dataUrl, k, z, ang, onp) {
    return queue(async () => { const im = await loadImg(dataUrl); return k === 'id' ? idIn(im, z) : k === 'name' ? nameIn(im, z, ang || 0, onp) : extraIn(im, k, z, ang || 0, onp); });
  }
  async function cut(dataUrl, z, ang) { return crop(await loadImg(dataUrl), z, 90, ang || 0).toDataURL('image/jpeg', 0.85); }   // ภาพตัดของกรอบ ไว้เทียบด้วยตา
  window.IdCard = { read, readOne, cut, zones, FIELDS, parse, findId, okId, dateOf };
})();
