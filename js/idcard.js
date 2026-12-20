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
  async function read(dataUrl, onp) {
    const img = await prep(dataUrl), [w, n] = await Promise.all([getWorker(onp), getNum()]);
    const [a, b] = await Promise.all([w.recognize(img), n.recognize(img)]);
    const out = parse(a.data.text); out.id = findId(b.data.text) || out.id; return out;
  }
  window.IdCard = { read, parse, findId, okId };
})();
