// หน้าแก้แม่แบบ (เข้าด้วยรหัส) : ทั่วไป / ฟอร์ม / สถานะ / หน้าปริ้น / ส่งแอปหลัก
(function () {
  const R = window.BillRender;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = o => JSON.parse(JSON.stringify(o));
  const uid = p => (p || 'f') + Math.random().toString(36).slice(2, 8);
  const TYPES = [['text', 'ข้อความสั้น'], ['textarea', 'ข้อความยาว'], ['number', 'ตัวเลข'], ['money', 'จำนวนเงิน'], ['phone', 'เบอร์โทร'], ['date', 'วันที่'], ['select', 'ตัวเลือกเดียว'], ['multi', 'หลายตัวเลือก'], ['image', 'รูปภาพ'], ['signature', 'ลายเซ็น'], ['imei', 'IMEI'], ['passcode', 'รหัสปลดล็อก'], ['model', 'ยี่ห้อ-รุ่น'], ['check', 'ติ้กเลือก'], ['calc', 'คำนวณ (เช่น ค้างจ่าย)']];
  const TNAME = Object.fromEntries(TYPES);
  const FMTS = ['', 'เงิน', 'วันที่', 'วันที่ย่อ', 'ว/ด/ป', 'ปิดกลาง', '4ท้าย', '7ท้าย', 'ตัวใหญ่', 'ย่อ'];
  const SPECIAL = ['เลขบิล', 'คิว', 'วันที่ออกบิล', 'เวลาออกบิล', 'ผู้ออกบิล', 'สถานะ', 'วันเวลาสถานะ', 'ผู้เปลี่ยนสถานะ', 'แบบบิล'];
  const SYNC_KEYS = {
    pawn: ['ชื่อ', 'นามสกุล', 'เลขบัตรประชาชน', 'เบอร์โทร', 'ยี่ห้อ', 'รุ่น', 'ตำหนิ', 'ยอดจำนำ', 'หมายเหตุ'],
    member: ['ชื่อจริง', 'นามสกุล', 'ชื่อเล่น', 'วันเกิด', 'เบอร์ 1', 'เบอร์ 2', 'ไลน์', 'ความยินยอม'],
    stock: ['วันที่รับเครื่อง', 'ยี่ห้อ', 'รุ่น', 'IMEI', 'สเปค', 'ราคารับซื้อ', 'ราคาตั้งขาย', 'หมายเหตุ'],
    repair: ['วันที่', 'คนซ่อม', 'ชื่อลูกค้า', 'เบอร์โทร', 'ยี่ห้อ', 'รุ่น', 'ประเภทเครื่อง', 'อาการ', 'ทุน', 'ราคาซ่อม', 'รูปเครื่อง(ไฟล์)', 'หมายเหตุ']
  };
  let E = null; // สถานะของหน้าแก้

  function open(o) {
    E = { o, hist: {}, list: clone(o.tpls), code: o.cur, tab: 'form', sel: -1, page: 0, pvst: '', dirty: false, isNew: {}, stRen: {} };
    if (!E.list.find(t => t.code === E.code)) E.code = (E.list[0] || {}).code;
    let el = document.getElementById('ed'); if (el) el.remove();
    el = document.createElement('div'); el.id = 'ed'; document.body.appendChild(el);
    document.addEventListener('keydown', onKey);
    draw();
  }
  function T() { return E.list.find(t => t.code === E.code); }
  function closeEd(force) {
    if (E.dirty && !force && !confirm('มีการแก้ไขที่ยังไม่บันทึก ปิดเลยไหม?')) return;
    document.removeEventListener('keydown', onKey); document.getElementById('ed').remove(); E = null;
  }
  function dirty() { E.dirty = true; const b = document.getElementById('esave'); if (b) b.classList.add('p'); snap(); }
  // ---------- ย้อนกลับ / ไปข้างหน้า (เก็บสำเนาแม่แบบทุกครั้งที่แก้ แยกตามแบบบิล) ----------
  function hist() { const c = E.code; if (!E.hist[c]) E.hist[c] = { stack: [JSON.stringify(T())], i: 0 }; return E.hist[c]; }
  function pushSnap() {
    E._st = null; if (!T()) return; const h = hist(), j = JSON.stringify(T());
    if (h.stack[h.i] === j) return;
    h.stack = h.stack.slice(0, h.i + 1); h.stack.push(j); if (h.stack.length > 100) h.stack.shift(); h.i = h.stack.length - 1; updUR();
  }
  function snap() { clearTimeout(E._st); E._st = setTimeout(pushSnap, 350); }
  function undoRedo(d) {
    if (E._st) { clearTimeout(E._st); pushSnap(); }
    const h = hist(), j = h.i + d; if (j < 0 || j >= h.stack.length) return;
    h.i = j; const t = JSON.parse(h.stack[j]), k = E.list.findIndex(x => x.code === E.code); E.list[k] = t;
    E.dirty = true; const p = t.pages[E.page]; if (!p || E.sel >= ((p.els || []).length)) E.sel = -1; if (E.page >= t.pages.length) E.page = 0;
    draw(); toast(d < 0 ? 'ย้อนกลับ' : 'ไปข้างหน้า', 900);
  }
  function updUR() { const h = hist(), u = document.getElementById('eundo'), r = document.getElementById('eredo'); if (u) u.disabled = h.i <= 0; if (r) r.disabled = h.i >= h.stack.length - 1; }
  function toast(m, ms) { window.App.toast(m, ms); }

  function draw() {
    const ed = document.getElementById('ed'), t = T();
    const tabs = [['gen', 'ทั่วไป'], ['form', 'ฟอร์ม'], ['st', 'สถานะ'], ['card', 'การ์ด'], ['print', 'หน้าปริ้น'], ['sync', 'ส่งแอปหลัก']];
    ed.innerHTML = '<div class="etop"><b>⚙ แม่แบบ</b><select id="etpl" class="tsel" style="border:0">' + E.list.map(x => '<option value="' + x.code + '"' + (x.code === E.code ? ' selected' : '') + '>' + x.code + ' ' + esc(x.name) + '</option>').join('') + '</select>' +
      '<div class="tabs">' + tabs.map(x => '<button data-tab="' + x[0] + '" class="' + (E.tab === x[0] ? 'on' : '') + '">' + x[1] + '</button>').join('') + '</div><span style="flex:1"></span>' +
      '<button class="btn sm" id="eundo" title="ย้อนกลับ (Ctrl+Z)">↶ ย้อนกลับ</button><button class="btn sm" id="eredo" title="ไปข้างหน้า (Ctrl+Y)">↷ ไปข้างหน้า</button><button class="btn sm" id="enew">+ แม่แบบใหม่</button><button class="btn sm' + (E.dirty ? ' p' : '') + '" id="esave">บันทึกแม่แบบ</button><button class="btn sm" id="eclose">ปิด</button></div><div class="ebody" id="ebody"></div>';
    ed.querySelector('#etpl').onchange = e => { if (E.dirty && !confirm('ยังไม่ได้บันทึกแม่แบบนี้ เปลี่ยนแบบเลยไหม? (การแก้ไขจะยังค้างอยู่จนกว่าจะปิด)')) { e.target.value = E.code; return; } E.code = e.target.value; E.sel = -1; E.page = 0; draw(); };
    ed.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { E.tab = b.dataset.tab; E.sel = -1; draw(); });
    ed.querySelector('#eclose').onclick = () => closeEd();
    ed.querySelector('#esave').onclick = save;
    ed.querySelector('#enew').onclick = newTpl;
    ed.querySelector('#eundo').onclick = () => undoRedo(-1); ed.querySelector('#eredo').onclick = () => undoRedo(1);
    if (T()) { hist(); updUR(); }
    const body = ed.querySelector('#ebody');
    if (!t) { body.innerHTML = '<div class="empty">ยังไม่มีแม่แบบ กด + แม่แบบใหม่</div>'; return; }
    ({ gen: drawGen, form: drawForm, st: drawSt, card: drawCard, print: drawPrint, sync: drawSync })[E.tab](body, t);
  }

  // ---------- บันทึก ----------
  function check(t) {
    const labs = t.fields.map(f => f.label.trim());
    if (labs.some(l => !l)) return 'มีหัวข้อที่ยังไม่มีชื่อ';
    const dup = labs.find((l, i) => labs.indexOf(l) !== i); if (dup) return 'ชื่อหัวข้อซ้ำ: ' + dup;
    if (!t.statuses.length) return 'ต้องมีสถานะอย่างน้อย 1 อัน';
    const sn = t.statuses.map(s => s.name.trim()); const d2 = sn.find((l, i) => !l || sn.indexOf(l) !== i); if (d2 !== undefined) return 'ชื่อสถานะว่างหรือซ้ำ';
    const ab = t.fields.filter(f => f.type === 'image' || f.type === 'signature').map(f => (f.abbr || '').trim().toUpperCase());
    const d3 = ab.find((a, i) => a && ab.indexOf(a) !== i); if (d3) return 'ตัวย่อรูปซ้ำ: ' + d3;
    if (!t.pages.length) return 'ต้องมีหน้าปริ้นอย่างน้อย 1 แผ่น';
    return '';
  }
  async function save() {
    const t = T(), err = check(t); if (err) { toast(err, 3500); return; }
    t.fields.forEach(f => { if (f.abbr) f.abbr = f.abbr.trim().toUpperCase(); });
    const b = document.getElementById('esave'); window.App.busy(b, 1, 'กำลังบันทึก…');
    try {
      const ren = E.stRen[t.code] || {};
      const r = await API.call('tplSave', { pin: E.o.pin, tpl: t, by: window.App.S.user, ren });
      if (Object.keys(ren).length) { window.App.S.bills.forEach(b => { if (b.tpl === t.code && ren[b.st]) b.st = ren[b.st]; }); delete E.stRen[t.code]; }
      E.list = E.list.map(x => x.code === r.code ? r : x); E.dirty = false; delete E.isNew[t.code];
      E.o.onSaved(r); toast('บันทึกแม่แบบ ' + r.code + ' แล้ว (ชีทปรับคอลัมน์ตามแล้ว)'); draw();
    } catch (e) { window.App.busy(b, 0); toast('บันทึกไม่สำเร็จ: ' + e.message, 5000); }
  }
  function newTpl() {
    const used = E.list.map(t => t.code), free = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').filter(c => used.indexOf(c) < 0);
    const o = window.App.ov('<h3>สร้างแม่แบบบิลใหม่ <button class="x" data-close>✕</button></h3>' +
      '<div class="grid2"><div class="f"><label>ตัวอักษร (ในเลขบิล)</label><select id="nc">' + free.map(c => '<option>' + c + '</option>').join('') + '</select></div><div class="f"><label>สี</label><input type="color" id="ncol" value="' + R.PALETTE[used.length % R.PALETTE.length] + '"></div></div>' +
      '<div class="f"><label>ชื่อแบบบิล</label><input type="text" id="nn" placeholder="เช่น ขายเครื่อง"></div>' +
      '<div class="f"><label>เริ่มจาก</label><select id="ncp"><option value="">ว่าง (มีหัวข้อพื้นฐาน)</option>' + (window.BILL_DEFAULTS || []).filter(d => !E.list.some(x => x.code === d.code)).map(d => '<option value="d:' + d.code + '">แม่แบบสำเร็จรูป: ' + esc(d.name) + '</option>').join('') + E.list.map(t => '<option value="' + t.code + '">คัดลอกจาก ' + t.code + ' ' + esc(t.name) + '</option>').join('') + '</select></div>' +
      '<div class="hint">เลขบิลจะเป็น JMB<ตัวอักษร>ปีเดือน-ลำดับ</div><div class="row" style="margin-top:10px"><button class="btn" data-close>ยกเลิก</button><button class="btn p" id="nok">สร้าง</button></div>');
    o.querySelector('#ncp').onchange = e => { const m = /^d:(.)$/.exec(e.target.value), sel = o.querySelector('#nc'); if (m && [...sel.options].some(x => x.value === m[1])) sel.value = m[1]; };
    o.querySelector('#nok').onclick = () => {
      const code = o.querySelector('#nc').value, name = o.querySelector('#nn').value.trim(), cp = o.querySelector('#ncp').value;
      const dt = /^d:/.test(cp) && (window.BILL_DEFAULTS || []).find(d => 'd:' + d.code === cp);
      if (!name && !dt) { toast('ใส่ชื่อแบบบิล'); return; }
      let t;
      if (dt) { t = clone(dt); Object.assign(t, { code, name: name || dt.name, color: dt.color }); E.list.push(t); E.list.sort((a, b) => a.code < b.code ? -1 : 1); E.code = code; E.isNew[code] = 1; E.tab = 'gen'; window.App.close(o); dirty(); draw(); toast('สร้างแบบ ' + code + ' ' + t.name + ' แล้ว อย่าลืมกดบันทึกแม่แบบ'); return; }
      if (cp) { t = clone(E.list.find(x => x.code === cp)); delete t.updated; }
      else t = { fields: [{ id: uid(), label: 'วันที่', type: 'date', def: 'today', req: true, at: ['@issue'] }, { id: uid(), label: 'ชื่อลูกค้า', type: 'text', req: true, at: ['@issue'] }, { id: uid(), label: 'เบอร์โทร', type: 'phone', at: ['@issue'] }],
        statuses: [{ name: 'เปิดบิล', color: '#f59e0b' }, { name: 'ปิดบิล', color: '#16a34a', done: true }], sync: { to: 'none', when: 'issue', map: {} },
        pages: [{ id: 'p_cust', name: 'ลูกค้า', at: ['@issue'], els: [{ t: 'text', x: 6, y: 5, w: 85, text: 'หัวบิล', size: 15, bold: true, role: 'head' }, { t: 'text', x: 0, y: 16, w: 97, text: 'ใบ' + name, size: 11, bold: true, align: 'c', role: 'title' }, { t: 'line', x: 0, y: 23, w: 97, bw: 0.35 },
          { t: 'text', x: 6, y: 26, w: 85, text: 'เลขที่ {เลขบิล}\nวันที่ {วันที่}\nลูกค้า {ชื่อลูกค้า} โทร {เบอร์โทร}', size: 9.5, lh: 1.5 }, { t: 'stripe', side: 'r', thick: 8, parts: ['@แบบบิล'], label: true, x: 97, y: 0, w: 8, h: 148 }] }] };
      Object.assign(t, { code, name, color: o.querySelector('#ncol').value, manage: cp ? t.manage : false });
      E.list.push(t); E.list.sort((a, b) => a.code < b.code ? -1 : 1); E.code = code; E.isNew[code] = 1; E.tab = 'gen'; window.App.close(o); dirty(); draw();
      toast('สร้างแบบ ' + code + ' แล้ว อย่าลืมกดบันทึกแม่แบบ');
    };
  }

  // ---------- ทั่วไป ----------
  function drawGen(body, t) {
    body.innerHTML = '<div class="panel" style="max-width:520px"><div class="grid2"><div class="f"><label>ตัวอักษร</label><input type="text" value="' + t.code + '" disabled></div><div class="f"><label>สีของแบบบิล (แถบสี/ป้าย)</label><input type="color" id="gc" value="' + esc(t.color || '#ea580c') + '"></div></div>' +
      '<div class="f"><label>ชื่อแบบบิล</label><input type="text" id="gn" value="' + esc(t.name) + '"></div>' +
      '<label class="chip" style="margin-bottom:10px"><input type="checkbox" id="gm"' + (t.manage ? ' checked' : '') + '> แสดงในหน้า "จัดการบิล"</label>' +
      '<label class="chip" style="margin-bottom:6px"><input type="checkbox" id="gmp"' + (t.mainPrint ? ' checked' : '') + '> ปริ้นจากแอปหลักได้ (ใช้แม่แบบนี้)</label>' +
      (t.mainPrint ? '<div class="f"><label>หัวข้อที่แอปหลักส่งมาได้ (คั่นด้วย ,)</label><input type="text" id="gmpf" value="' + esc((t.mainPrint.fields || []).join(', ')) + '"><div class="hint">หัวข้อนอกจากนี้จะว่างเมื่อปริ้นจากแอปหลัก หน้าปริ้นจะขึ้น ⚠ ที่ชิ้นที่ใช้ช่องเหล่านั้น · "เลขที่สัญญา" ใช้เป็นเลขบิล "ผู้บันทึก" ใช้เป็นผู้ออกบิล</div></div>' : '') +
      '<div class="hint">เลขบิล: JMB' + t.code + 'ปีเดือน-ลำดับ เช่น JMB' + t.code + '6912-001 (นับใหม่ทุกเดือน แยกแต่ละแบบ)</div>' +
      (t.updated ? '<div class="hint">แก้ล่าสุด ' + esc(R.thDateTime(t.updated)) + '</div>' : '') +
      ((window.BILL_DEFAULTS || []).some(d => d.code === t.code) ? '<div style="margin-top:16px"><button class="btn sm" id="greset">↺ ใช้แม่แบบเริ่มต้นของ ' + t.code + '</button> <span class="hint">แทนที่ฟอร์ม/สถานะ/หน้าปริ้นทั้งหมดของแบบนี้ (กดบันทึกถึงจะมีผล)</span></div>' : '') +
      (t.sync && t.sync.to === 'pawn' ? '<div style="margin-top:16px"><button class="btn sm" id="gcln">🗑 ลบรูปบัตรในบิลที่เก่ากว่า 1 ปี</button> <span class="hint">ลบเฉพาะรูปบัตร (ย้ายลงถังขยะ Drive กู้ได้ 30 วัน) ข้อมูลบิลอื่นๆ เก็บไว้ · ไม่ลบรูปบัตรล่าสุดของลูกค้า</span></div>' : '') +
      '<div style="margin-top:16px"><button class="btn sm r" id="gdel">ลบแม่แบบนี้</button> <span class="hint">ข้อมูลบิลเดิมในชีทยังอยู่</span></div></div>';
    body.querySelector('#gc').oninput = e => { t.color = e.target.value; dirty(); };
    body.querySelector('#gn').oninput = e => { t.name = e.target.value.trim(); dirty(); };
    body.querySelector('#gm').onchange = e => { t.manage = e.target.checked; dirty(); };
    body.querySelector('#gmp').onchange = e => { if (e.target.checked) t.mainPrint = { fields: MAIN_DEF.slice() }; else delete t.mainPrint; dirty(); drawGen(body, t); };
    const gmpf = body.querySelector('#gmpf'); if (gmpf) gmpf.oninput = () => { t.mainPrint.fields = gmpf.value.split(',').map(x => x.trim()).filter(Boolean); dirty(); };
    const gcl = body.querySelector('#gcln');
    if (gcl) gcl.onclick = async () => {
      const lbl = gcl.textContent; gcl.disabled = true; gcl.textContent = 'กำลังนับรูป…';
      try {
        const c = await window.API.call('cleanIdPics', { pin: E.o.pin, dry: true });
        if (!c.found) { toast('ไม่มีรูปบัตรที่เก่ากว่า 1 ปี' + (c.kept ? ' (เก็บรูปล่าสุดของลูกค้าไว้ ' + c.kept + ' รูป)' : ''), 3500); return; }
        if (!confirm('พบรูปบัตรในบิลที่เก่ากว่า 1 ปี ' + c.found + ' รูป' + (c.kept ? ' (ไม่นับรูปล่าสุดของลูกค้า ' + c.kept + ' รูป)' : '') + '\nลบเฉพาะรูป ข้อมูลบิลยังอยู่ · กู้จากถังขยะ Drive ได้ภายใน 30 วัน\nลบเลยไหม?')) return;
        gcl.textContent = 'กำลังลบ…'; let tot = 0, r;
        do { r = await window.API.call('cleanIdPics', { pin: E.o.pin, by: E.o.S && E.o.S.user }); tot += r.done; gcl.textContent = 'กำลังลบ… ' + tot; } while (r.more && r.done);
        toast('ลบรูปบัตรแล้ว ' + tot + ' รูป', 3500);
      } catch (e) { toast(e.message, 3500); } finally { gcl.disabled = false; gcl.textContent = lbl; }
    };
    const gr = body.querySelector('#greset');
    if (gr) gr.onclick = () => {
      if (!confirm('แทนที่แม่แบบ ' + t.code + ' ด้วยแม่แบบเริ่มต้น? (ฟอร์ม สถานะ หน้าปริ้น การส่งแอปหลัก) กดย้อนกลับได้ถ้ายังไม่บันทึก')) return;
      const d = clone(window.BILL_DEFAULTS.find(x => x.code === t.code));
      ['fields', 'statuses', 'pages', 'sync', 'name', 'color', 'manage', 'mainPrint'].forEach(k => { t[k] = d[k]; });
      E.sel = -1; E.page = 0; dirty(); draw(); toast('ใช้แม่แบบเริ่มต้นแล้ว ตรวจดูแล้วกดบันทึก');
    };
    body.querySelector('#gdel').onclick = async () => {
      if (prompt('พิมพ์ชื่อแบบบิล "' + t.name + '" เพื่อยืนยันการลบแม่แบบ') !== t.name) return;
      try { if (!E.isNew[t.code]) await API.call('tplDel', { pin: E.o.pin, code: t.code, by: window.App.S.user }); E.o.onSaved(null, t.code); E.list = E.list.filter(x => x !== t); E.code = (E.list[0] || {}).code; E.dirty = false; draw(); toast('ลบแม่แบบแล้ว'); }
      catch (e) { toast(e.message); }
    };
  }

  // ---------- ฟอร์ม ----------
  function atText(t, f) { return f.at.map(a => a === '@issue' ? 'ออกบิล' : a).join(', ') || '(ไม่ได้กรอก)'; }
  function drawForm(body, t) {
    body.innerHTML = '<div class="ecol"><div class="panel" style="width:560px"><h4>หัวข้อในฟอร์ม (ลาก ⋮⋮ หรือกด ▲▼ เพื่อเรียง · แตะเพื่อแก้)</h4><div id="flist">' +
      (() => { let ln = 0; const rows = []; t.fields.forEach((f, i) => { if (!i || !f.inl) { ln++; rows.push([]); } rows[rows.length - 1].push(i); }); return t.fields.map((f, i) => { const r = rows.find(r => r.indexOf(i) >= 0), multi = r.length > 1, first = r[0] === i;
        return (first ? '<div class="flrow"><span class="ln">บรรทัด ' + (rows.indexOf(r) + 1) + (multi ? ' · ' + r.length + ' ช่อง' : '') + '</span>' : '') + '<div class="fl' + (multi ? ' inrow' : '') + '" draggable="true" data-i="' + i + '"><span class="h">⋮⋮</span><span>' + esc(f.label) + (f.req ? ' <b style="color:#dc2626">*</b>' : '') + '</span><span class="t">' + esc(TNAME[f.type] || f.type) + (f.abbr ? ' · ' + esc(f.abbr) : '') + '</span><span class="at">' + esc(atText(t, f)) + '</span><span class="sp"></span>' + (i ? '<button class="ib' + (f.inl ? ' on' : '') + '" data-inl="' + i + '" title="ให้อยู่บรรทัดเดียวกับหัวข้อข้างบน">⤴ บรรทัดเดียวกัน</button>' : '') + (multi ? '<span class="fw"><button class="mv" data-fw="' + i + '" data-d="-1">−</button><b>' + (f.fw || 1) + '</b><button class="mv" data-fw="' + i + '" data-d="1">+</button><span class="hint">ส่วน</span></span>' : '') + '<button class="mv" data-up="' + i + '">▲</button><button class="mv" data-dn="' + i + '">▼</button></div>' + (r[r.length - 1] === i ? '</div>' : ''); }).join(''); })() +
      '</div><button class="btn p" id="fadd" style="margin-top:6px;width:100%">+ เพิ่มหัวข้อ</button></div>' +
      '<div class="panel ecside" style="flex:1;min-width:0;background:#d9dee6"><h4>ตัวอย่างฟอร์มบนมือถือ <span class="hint">(ลองกดได้ ไม่บันทึก)</span></h4>' +
      '<div class="chips" style="margin-bottom:8px">' + ['@issue'].concat(t.statuses.map(s => s.name)).filter(a => a === '@issue' || t.fields.some(f => f.at.indexOf(a) >= 0)).map(a => '<button class="chip sm' + ((E.fpv || '@issue') === a ? ' on' : '') + '" data-fpv="' + esc(a) + '">' + esc(a === '@issue' ? 'ตอนออกบิล' : 'เปลี่ยนเป็น ' + a) + '</button>').join('') + '</div>' +
      (() => { const stg = E.fpv || '@issue', sto = t.statuses.find(x => x.name === stg) || {}, def = t.pages.filter(p => stg === '@issue' ? (p.at || []).indexOf('@issue') >= 0 : (sto.print || []).indexOf(p.id) >= 0).map(p => p.id);
        if (!E.fpp || E.fpp.stg !== stg) E.fpp = { stg, sel: def.length ? def : [t.pages[0] && t.pages[0].id].filter(Boolean) };
        return '<div class="fpwrap"><div class="phone"><div id="fpv"></div></div><div class="fppr"><div class="hint" style="margin-bottom:4px">ตัวอย่างหน้าปริ้น (ใช้ข้อมูลที่กรอกในฟอร์มซ้าย)</div><div class="chips" style="margin-bottom:6px">' +
          t.pages.map(p => '<button class="chip sm' + (E.fpp.sel.indexOf(p.id) >= 0 ? ' on' : '') + '" data-fpp="' + p.id + '">' + esc(p.name) + (def.indexOf(p.id) >= 0 ? ' 🖨' : '') + '</button>').join('') + '</div><div id="fppc"></div></div></div>'; })() +
      '<details style="margin-top:10px"><summary class="hint">ชีทเปลี่ยนตามฟอร์มอย่างไร</summary><div class="hint" style="line-height:1.8">• เพิ่มหัวข้อ = เพิ่มคอลัมน์ในแท็บ บิล_' + t.code + '<br>• เปลี่ยนชื่อ = เปลี่ยนหัวคอลัมน์ (ข้อมูลเดิมอยู่ครบ)<br>• เรียงใหม่ = ย้ายคอลัมน์ตาม<br>• ลบหัวข้อ = หัวคอลัมน์ขึ้น (เลิกใช้) ข้อมูลเก่ายังอยู่<br>• "กรอกตอน" เลือกได้ว่ากรอกตอนออกบิล หรือตอนเปลี่ยนเป็นสถานะไหน</div></details></div></div>';
    const drawPP = async st => {
      const box = body.querySelector('#fppc'); if (!box) return; const stg = E.fpv || '@issue';
      const b = sample(t, stg === '@issue' ? t.statuses[0].name : stg); if (stg === '@issue') b.v = {};
      Object.keys(st.v).forEach(k => { const x = st.v[k]; if (x != null && x !== '' && !(Array.isArray(x) && !x.length)) b.v[k] = x; else if (stg !== '@issue') b.v[k] = x; });
      const imgs = {}; b.img = {};
      await Promise.all(Object.keys(st.img || {}).map(async fid => { const a = (st.img[fid] || []).filter(p => p.data); if (!a.length) return; b.img[fid] = a.map((p, i) => 'pv' + i); imgs[fid] = await Promise.all(a.map(p => R.loadImg(p.data))); }));
      await R.prepare(t, CACHE);
      if (!body.contains(box)) return; box.innerHTML = '';
      t.pages.filter(p => E.fpp.sel.indexOf(p.id) >= 0).forEach(p => { const c = R.drawPage(p, t, b, imgs, CACHE); c.className = 'fppcv'; box.appendChild(c); });
      if (!box.children.length) box.innerHTML = '<div class="hint">เลือกแผ่นที่จะดู</div>';
    };
    body.querySelectorAll('[data-fpp]').forEach(c => c.onclick = () => { const id = c.dataset.fpp, a = E.fpp.sel, i = a.indexOf(id); i >= 0 ? a.splice(i, 1) : a.push(id); c.classList.toggle('on', i < 0); drawPP(E.fppSt || { v: {}, img: {} }); });
    try { window.App.formPreview(body.querySelector('#fpv'), t, E.fpv || '@issue', st => { E.fppSt = st; drawPP(st); }); } catch (e) { body.querySelector('#fpv').innerHTML = '<div class="hint">แสดงตัวอย่างไม่ได้: ' + esc(e.message) + '</div>'; }
    body.querySelectorAll('[data-fpv]').forEach(b => b.onclick = () => { E.fpv = b.dataset.fpv; drawForm(body, t); });
    const move = (i, j) => { if (j < 0 || j >= t.fields.length) return; const [f] = t.fields.splice(i, 1); t.fields.splice(j, 0, f); dirty(); drawForm(body, t); };
    body.querySelectorAll('[data-inl]').forEach(b => b.onclick = e => { e.stopPropagation(); const f = t.fields[+b.dataset.inl]; if (f.inl) { delete f.inl; delete f.fw; } else f.inl = true; dirty(); drawForm(body, t); });
    body.querySelectorAll('[data-fw]').forEach(b => b.onclick = e => { e.stopPropagation(); const f = t.fields[+b.dataset.fw], n = Math.max(1, Math.min(6, (f.fw || 1) + +b.dataset.d)); if (n === 1) delete f.fw; else f.fw = n; dirty(); drawForm(body, t); });
    body.querySelectorAll('[data-up]').forEach(b => b.onclick = e => { e.stopPropagation(); move(+b.dataset.up, +b.dataset.up - 1); });
    body.querySelectorAll('[data-dn]').forEach(b => b.onclick = e => { e.stopPropagation(); move(+b.dataset.dn, +b.dataset.dn + 1); });
    let from = -1;
    body.querySelectorAll('.fl').forEach(r => {
      r.onclick = () => fieldPop(t, t.fields[+r.dataset.i], () => drawForm(body, t));
      r.ondragstart = () => { from = +r.dataset.i; r.classList.add('drag'); };
      r.ondragend = () => r.classList.remove('drag');
      r.ondragover = e => e.preventDefault();
      r.ondrop = e => { e.preventDefault(); if (from >= 0) move(from, +r.dataset.i); from = -1; };
    });
    body.querySelector('#fadd').onclick = () => { const f = { id: uid(), label: '', type: 'text', at: ['@issue'] }; fieldPop(t, f, () => drawForm(body, t), true); };
  }
  function renameRefs(t, a, b) {
    if (!a || a === b) return;
    const rx = new RegExp('\\{' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\|[^{}]*)?\\}', 'g');
    const fix = s => String(s).replace(rx, (m, f) => '{' + b + (f || '') + '}');
    t.pages.forEach(p => (p.els || []).forEach(e => { if (e.text) e.text = fix(e.text); if (e.field === a) e.field = b; if (e.parts) e.parts = e.parts.map(x => x === a ? b : x); }));
    if (t.sync && t.sync.map) Object.keys(t.sync.map).forEach(k => { t.sync.map[k] = t.sync.map[k] === a ? b : fix(t.sync.map[k]); });
  }
  // สถิติอาการ (จากแท็บ ประวัติซ่อม ของแอปหลัก) ใช้เรียงปุ่มตัวเลือก
  const symOf = v => E.symOn && (E.sym || []).find(o => String(o.s).replace(/\s/g, '').toUpperCase() === String(v).replace(/\s/g, '').toUpperCase());
  const symCnt = v => { if (!E.symOn) return ''; const o = symOf(v); return '<span class="scnt" title="3 เดือน / 6 เดือน / ทั้งหมด">' + (o ? o.m3 + ' · <b>' + o.m6 + '</b> · ' + o.all : 'ไม่พบ') + '</span>'; };
  function symPanel() {
    if (!E.symOn || !E.sym) return '';
    const top = E.sym.slice(0, 40);
    return '<div class="sympan"><div class="row" style="align-items:center;margin-bottom:6px"><b style="font-size:13px">อาการที่ซ่อมบ่อย (จากแอปซ่อม)</b><span class="sp" style="flex:1"></span><button class="btn sm" id="osort">เรียงตัวเลือกตาม 6 เดือน</button></div>' +
      '<table class="symt"><tr><th>#</th><th>อาการ</th><th>3 ด.</th><th>6 ด.</th><th>12 ด.</th><th>ทั้งหมด</th><th></th></tr>' +
      top.map((o, i) => '<tr><td>' + (i + 1) + '</td><td>' + esc(o.s) + '</td><td>' + o.m3 + '</td><td><b>' + o.m6 + '</b></td><td>' + o.m12 + '</td><td>' + o.all + '</td><td>' + (symInOpts(o.s) ? '✓' : '<button class="mv" data-sadd="' + esc(o.s) + '" title="เพิ่มเป็นตัวเลือก">＋</button>') + '</td></tr>').join('') + '</table>' +
      '<div class="hint">ตัวเลขข้างตัวเลือก = 3 เดือน · 6 เดือน · ทั้งหมด · ชื่อต้องตรงกับในแอปซ่อมถึงจะนับได้</div></div>';
  }
  let symInOpts = () => false;
  // ตัวเลือกของหัวข้อเดียวกันในแม่แบบเริ่มต้น (เช่น ตำหนิ ให้ตรงแอปหลัก) · ไม่มี/เหมือนเดิม = null
  function defOpts(t, f) { const d = (window.BILL_DEFAULTS || []).find(x => x.code === t.code), df = d && d.fields.find(x => x.id === f.id || x.label === f.label); if (!df || !df.opts || !df.opts.length) return null; return JSON.stringify(df.opts.map(o => o.v)) === JSON.stringify((f.opts || []).map(o => o.v)) ? null : df.opts; }
  function fieldPop(t, f0, redraw, isNew) {
    const f = clone(f0), stNames = t.statuses.map(s => s.name);
    const o = window.App.ov('<h3>' + (isNew ? 'เพิ่มหัวข้อ' : 'แก้หัวข้อ') + '<button class="x" data-close>✕</button></h3><div id="fp"></div>', 'prop');
    const box = o.querySelector('#fp');
    const render = () => {
      const isImg = f.type === 'image' || f.type === 'signature', isOpt = f.type === 'select' || f.type === 'multi';
      symInOpts = v => (f.opts || []).some(o => String(o.v).replace(/\s/g, '').toUpperCase() === String(v).replace(/\s/g, '').toUpperCase());
      const others = t.fields.filter(x => x.id !== f.id);
      box.innerHTML = '<div class="f"><label>ชื่อหัวข้อ (= หัวคอลัมน์ในชีท)</label><div style="display:flex;gap:6px;align-items:center"><input type="text" id="pl" value="' + esc(f.label) + '" style="flex:1"><label class="chip sm" style="white-space:nowrap"><input type="checkbox" id="pnl"' + (f.noLabel ? '' : ' checked') + '> แสดงชื่อในฟอร์ม</label></div></div>' +
        (f.type === 'money' || f.type === 'number' ? '<div class="grid2"><div class="f"><label class="chip sm" style="margin-top:18px"><input type="checkbox" id="ppm"' + ((f.pm == null ? f.type === 'money' : f.pm) ? ' checked' : '') + '> ปุ่ม − / + ปรับค่า</label></div><div class="f"><label>ปรับทีละ (step)</label><input type="number" id="pstp" min="0.01" step="any" value="' + (+f.step || (f.type === 'money' ? 100 : 1)) + '"></div></div>' : '') +
        '<div class="f"><label>ชนิดข้อมูล</label><div class="chips">' + TYPES.map(x => '<button class="chip sm' + (f.type === x[0] ? ' on' : '') + '" data-ty="' + x[0] + '">' + x[1] + '</button>').join('') + '</div></div>' +
        (isImg ? '<div class="grid2"><div class="f"><label>ตัวย่อในชื่อไฟล์</label><input type="text" id="pab" maxlength="4" value="' + esc(f.abbr || (f.type === 'signature' ? 'SG' : '')) + '" style="text-transform:uppercase"></div>' +
          (f.type === 'image' ? '<div class="f"><label>จำนวนรูปสูงสุด</label><input type="number" id="pmax" min="1" max="8" value="' + (f.max || 2) + '"></div>' : '<div></div>') + '</div>' +
          '<div class="hint" style="margin:-4px 0 8px">ชื่อไฟล์: JMB' + t.code + '6912-001_' + esc((f.abbr || 'XX').toUpperCase()) + '1_691219.' + (f.type === 'signature' ? 'png' : 'jpg') + '</div>' : '') +
        (f.type === 'image' ? (() => { const m = f.idcard, txt = others.filter(x => x.type === 'text' || x.type === 'phone' || x.type === 'number'), sel = (k, lb) => '<div class="f"><label>' + lb + '</label><select data-idm="' + k + '"><option value="">ไม่กรอก</option>' + txt.map(x => '<option value="' + x.id + '"' + (m && m[k] === x.id ? ' selected' : '') + '>' + esc(x.label) + '</option>').join('') + '</select></div>';
          return '<label class="chip sm" style="margin-bottom:8px"><input type="checkbox" id="pidc"' + (m ? ' checked' : '') + '> 🪪 รูปบัตรประชาชน (อ่านเลขบัตร/ชื่อให้อัตโนมัติ)</label>' +
            (m ? '<div class="grid2">' + sel('id', 'เลขบัตร → ช่อง') + sel('name', 'ชื่อ → ช่อง') + sel('sur', 'นามสกุล → ช่อง') + sel('tel', 'เบอร์ (จากลูกค้าเดิม) → ช่อง') + '</div><div class="hint" style="margin:-4px 0 8px">อ่านในเครื่อง ไม่ส่งรูปออกไป · ได้เลขบัตรแล้วค้นในชีทลูกค้าจำนำของแอปหลัก ถ้าเคยมาแล้วใช้ชื่อเดิม ถ้าไม่เคยใช้ชื่อจากรูป (ชื่อไทยอาจอ่านพลาด ให้ผู้ใช้แก้เอง) · ไม่ทับช่องที่พิมพ์เองแล้ว</div>' : ''); })() : '') +
        (isOpt ? '<div class="f"><label>ตัวเลือก + สีประจำ (ใช้ในแถบสี)</label><div id="opts">' + (f.opts || []).map((op, i) => '<div class="optrow"><input type="color" data-oc="' + i + '" value="' + esc(op.c || '#888888') + '"><input type="text" data-ov="' + i + '" value="' + esc(op.v) + '">' + symCnt(op.v) + '<button class="mv" data-oup="' + i + '">▲</button><button class="mv" data-odel="' + i + '">✕</button></div>').join('') + '</div>' +
          '<div class="row"><button class="btn sm" id="oadd">+ ตัวเลือก</button><button class="btn sm" id="ornd">🎲 สุ่มสีใหม่</button><button class="btn sm" id="osym">📊 สถิติจากแอปซ่อม</button>' + (defOpts(t, f) ? '<button class="btn sm" id="odef">↺ ใช้ตัวเลือกจากแม่แบบเริ่มต้น (' + defOpts(t, f).length + ')</button>' : '') + '</div><div id="owarn"></div>' + symPanel() +
          '<label class="chip sm" style="margin-top:6px"><input type="checkbox" id="poth"' + (f.other ? ' checked' : '') + '> ให้พิมพ์ค่าอื่นเองได้ (สีสุ่มคงที่ตามชื่อ)</label></div>' : '') +
        (f.type === 'model' ? '<div class="hint" style="margin:-4px 0 8px">ช่องยี่ห้อ + ช่องรุ่น มีชิปให้เลือกจากแท็บ "รุ่น" ของแอปซ่อมหลัก (เรียงตามที่ใช้บ่อย) รุ่นใหม่จะถูกเพิ่มเข้าแท็บนั้นให้อัตโนมัติ · ในหน้าปริ้นใช้ {' + esc(f.label) + '|ยี่ห้อ} หรือ {' + esc(f.label) + '|รุ่น} แยกได้</div>' : '') +
        (f.type === 'money' ? '<div class="grid2"><div class="f"><label>ราคาแนะนำจากรุ่น</label><select id="psm"><option value="">ไม่ใช้ราคาแนะนำ</option>' + others.filter(x => x.type === 'model').map(x => '<option value="' + x.id + '"' + (f.sug && f.sug.m === x.id ? ' selected' : '') + '>' + esc(x.label) + '</option>').join('') + '</select></div>' +
          '<div class="f"><label>+ อาการจากหัวข้อ</label><select id="pss">' + others.filter(x => x.type === 'multi' || x.type === 'select').map(x => '<option value="' + x.id + '"' + (f.sug && f.sug.s === x.id ? ' selected' : '') + '>' + esc(x.label) + '</option>').join('') + '</select></div></div>' +
          '<div class="f"><label>ดึงค่า</label><select id="psk"><option value="">ราคาซ่อมแนะนำ</option><option value="c"' + (f.sug && f.sug.k === 'c' ? ' selected' : '') + '>ทุนอะไหล่แนะนำ</option></select></div>' +
          '<div class="hint" style="margin:-4px 0 8px">ดึงราคาจากชีทสรุปค่าซ่อม (ราคาที่ใช้บ่อย) หลายอาการจะรวมกัน พนักงานกด − / + ปรับทีละ 100 ได้ · ชื่ออาการในตัวเลือกต้องตรงกับชื่ออาการในแอปซ่อมหลัก</div>' : '') +
        (f.type === 'calc' ? (() => { const nums = others.filter(x => x.type === 'money' || x.type === 'number' || x.type === 'calc'), c = f.calc = f.calc || { base: [], minus: [] }; c.plus = c.plus || [];
          return '<div class="f"><label>ยอดหลัก (ใช้ช่องแรกที่มีค่า เรียงตามที่กด)</label><div class="chips">' + nums.map(x => '<button class="chip sm' + (c.base.indexOf(x.id) >= 0 ? ' on' : '') + '" data-cb="' + x.id + '">' + (c.base.indexOf(x.id) >= 0 ? (c.base.indexOf(x.id) + 1) + '. ' : '') + esc(x.label) + '</button>').join('') + '</div></div>' +
            '<div class="f"><label>คิดเป็น % ของยอดหลัก (ว่าง = เต็มจำนวน)</label><input type="number" id="pcpct" min="0" step="any" value="' + (c.pct || '') + '" placeholder="เช่น 10"></div>' +
            '<div class="f"><label>บวกเพิ่ม</label><div class="chips">' + nums.map(x => '<button class="chip sm' + (c.plus.indexOf(x.id) >= 0 ? ' on' : '') + '" data-cp="' + x.id + '">+ ' + esc(x.label) + '</button>').join('') + '</div></div>' +
            '<div class="f"><label>หักออก</label><div class="chips">' + nums.map(x => '<button class="chip sm' + (c.minus.indexOf(x.id) >= 0 ? ' on' : '') + '" data-cm="' + x.id + '">− ' + esc(x.label) + '</button>').join('') + '</div></div>' +
            '<div class="hint" style="margin:-4px 0 8px">ตัวอย่าง ค้างจ่าย: ยอดหลัก 1. ราคาจริง 2. ราคาประเมิน · หักออก มัดจำ → ถ้ายังไม่มีราคาจริงจะใช้ราคาประเมิน · ช่องนี้กรอกเองไม่ได้ คำนวณให้และบันทึกลงชีท</div>'; })() : '') +
        (f.type === 'check' ? '<div class="f"><label>ข้อความข้างช่องติ้ก</label><input type="text" id="phint" value="' + esc(f.hint || '') + '" placeholder="ใช่"></div><div class="hint" style="margin:-4px 0 8px">ติ้กแล้วเก็บในชีทเป็น "ใช่" · ในหน้าปริ้นใช้ข้อความที่ตั้ง "แสดงเมื่อหัวข้อนี้มีค่า" เพื่อโชว์เฉพาะตอนติ้ก</div>' : '') +
        '<div class="f"><label>กรอกตอน</label><div class="chips">' + ['@issue'].concat(stNames).map(a => '<button class="chip sm' + (f.at.indexOf(a) >= 0 ? ' on' : '') + '" data-at="' + esc(a) + '">' + esc(a === '@issue' ? 'ออกบิล' : 'สถานะ: ' + a) + '</button>').join('') + '</div></div>' +
        '<div class="chips" style="margin-bottom:8px"><label class="chip sm"><input type="checkbox" id="preq"' + (f.req ? ' checked' : '') + '> บังคับกรอก</label>' +
        (f.type === 'text' || isOpt ? '<label class="chip sm"><input type="checkbox" id="prem"' + (f.remember ? ' checked' : '') + '> จำค่าที่เคยกรอก</label>' : '') +
        (f.type === 'date' ? '<label class="chip sm"><input type="checkbox" id="plock"' + (f.lock ? ' checked' : '') + '> ล็อก (แก้ไม่ได้)</label>' : '') + '</div>' +
        (() => { const c = f.showIf || {}; return '<div class="grid2"><div class="f"><label>แสดงช่องนี้เมื่อ</label><select id="pshf"><option value="">แสดงเสมอ</option><option value="@hide"' + (c.f === '@hide' ? ' selected' : '') + '>ซ่อนเสมอ</option>' + others.filter(x => x.type !== 'image' && x.type !== 'signature').map(x => '<option value="' + x.id + '"' + (c.f === x.id ? ' selected' : '') + '>' + esc(x.label) + '</option>').join('') + '</select></div>' +
          '<div class="f"><label>เงื่อนไข</label><div style="display:flex;gap:6px"><select id="psho" style="flex:1"' + (c.f && c.f !== '@hide' ? '' : ' disabled') + '>' + [['has', 'มีค่า (ไม่ว่าง ไม่ใช่ 0)'], ['eq', 'เท่ากับ'], ['ne', 'ไม่เท่ากับ']].map(o => '<option value="' + o[0] + '"' + ((c.op || 'has') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>' +
          '<input type="text" id="pshv" style="flex:1" value="' + esc(c.v == null ? '' : c.v) + '"' + (c.f && c.op && c.op !== 'has' ? '' : ' hidden') + ' placeholder="ค่า"></div></div></div><div class="hint" style="margin:-4px 0 8px">เช่น ค้างจ่าย: แสดงเมื่อ มัดจำ มีค่า → ไม่มีมัดจำหรือมัดจำ 0 จะซ่อนช่องนี้ · ช่องที่ซ่อนอยู่ไม่บังคับกรอก</div>'; })() +
        '<div class="grid2"><div class="f"><label>บังคับกรอกเมื่อ (ถ้า)</label><select id="prif"><option value="">-</option>' + others.filter(x => x.type === 'select' || x.type === 'multi').map(x => '<option value="' + x.id + '"' + (f.reqIf && f.reqIf.f === x.id ? ' selected' : '') + '>' + esc(x.label) + '</option>').join('') + '</select></div>' +
        '<div class="f"><label>มีค่าเป็น</label><input type="text" id="prifv" value="' + esc(f.reqIf ? f.reqIf.v : '') + '"></div></div>' +
        (f.type === 'date' ? '<div class="f"><label>ค่าเริ่มต้น</label><select id="pdef"><option value="">ว่าง</option><option value="today"' + (f.def === 'today' ? ' selected' : '') + '>วันนี้เสมอ</option>' + [1, 3, 7, 14, 30, 60].map(n => '<option value="today+' + n + '"' + (f.def === 'today+' + n ? ' selected' : '') + '>วันนี้ + ' + n + ' วัน</option>').join('') + '</select></div>'
          : isImg ? '' : '<div class="grid2"><div class="f"><label>ค่าเริ่มต้น</label><input type="text" id="pdef" value="' + esc(f.def || '') + '"></div><div class="f"><label>ดึงค่าเริ่มจากหัวข้อ</label><select id="pcp"><option value="">-</option>' + others.filter(x => !(x.type === 'image' || x.type === 'signature')).map(x => '<option value="' + x.id + '"' + (f.copyFrom === x.id ? ' selected' : '') + '>' + esc(x.label) + '</option>').join('') + '</select></div></div>') +
        '<div class="row" style="margin-top:8px">' + (isNew ? '' : '<button class="btn r" id="pdel">ลบหัวข้อ</button>') + '<button class="btn" data-close>ยกเลิก</button><button class="btn p" id="pok">ตกลง</button></div>';
      const $q = s => box.querySelector(s);
      $q('#pl').oninput = e => f.label = e.target.value;
      $q('#pnl').onchange = e => { if (e.target.checked) delete f.noLabel; else f.noLabel = true; };
      if ($q('#ppm')) { $q('#ppm').onchange = e => { f.pm = e.target.checked; }; $q('#pstp').oninput = e => { const n = +e.target.value; if (n > 0) f.step = n; else delete f.step; }; }
      box.querySelectorAll('[data-ty]').forEach(b => b.onclick = () => { f.type = b.dataset.ty; if ((f.type === 'select' || f.type === 'multi') && !f.opts) f.opts = []; render(); });
      box.querySelectorAll('[data-at]').forEach(b => b.onclick = () => { const a = b.dataset.at, i = f.at.indexOf(a); i >= 0 ? f.at.splice(i, 1) : f.at.push(a); b.classList.toggle('on'); });
      if ($q('#pab')) $q('#pab').oninput = e => { f.abbr = e.target.value.toUpperCase(); };
      if ($q('#pidc')) $q('#pidc').onchange = e => { if (e.target.checked) { const g = re => (others.find(x => re.test(x.label)) || {}).id || ''; f.idcard = { id: g(/บัตร/), name: g(/^ชื่อ(?!.*สกุล)/), sur: g(/นามสกุล|สกุล/), tel: g(/เบอร์|โทร/) }; } else delete f.idcard; render(); };
      box.querySelectorAll('[data-idm]').forEach(x => x.onchange = () => { f.idcard[x.dataset.idm] = x.value; });
      if ($q('#pmax')) $q('#pmax').oninput = e => f.max = Math.max(1, Math.min(8, +e.target.value || 1));
      if (isOpt) {
        const warn = () => { const near = []; const cs = (f.opts || []).map(o => o.c); cs.forEach((c, i) => cs.forEach((d, j) => { if (j > i && cdist(c, d) < 35) near.push(f.opts[i].v + ' / ' + f.opts[j].v); })); $q('#owarn').innerHTML = near.length ? '<div class="warn">สีใกล้กัน: ' + esc(near.join(', ')) + '</div>' : ''; };
        box.querySelectorAll('[data-oc]').forEach(x => x.oninput = () => { f.opts[+x.dataset.oc].c = x.value; warn(); });
        box.querySelectorAll('[data-ov]').forEach(x => x.oninput = () => { f.opts[+x.dataset.ov].v = x.value.trim(); });
        box.querySelectorAll('[data-odel]').forEach(x => x.onclick = () => { f.opts.splice(+x.dataset.odel, 1); render(); });
        box.querySelectorAll('[data-oup]').forEach(x => x.onclick = () => { const i = +x.dataset.oup; if (i > 0) { const [a] = f.opts.splice(i, 1); f.opts.splice(i - 1, 0, a); render(); } });
        if ($q('#odef')) $q('#odef').onclick = () => { if (f.opts.length && !confirm('แทนตัวเลือกเดิม ' + f.opts.length + ' ตัว ด้วยตัวเลือกจากแม่แบบเริ่มต้น?')) return; f.opts = JSON.parse(JSON.stringify(defOpts(t, f))); render(); };
        $q('#oadd').onclick = () => { f.opts.push({ v: '', c: freeColor(f.opts.map(o => o.c)) }); render(); const ins = box.querySelectorAll('[data-ov]'); ins[ins.length - 1].focus(); };
        $q('#osym').onclick = async () => { if (!E.sym) { const b = $q('#osym'); b.textContent = 'กำลังโหลด…'; try { E.sym = await API.call('symStats'); } catch (e) { toast('โหลดสถิติไม่ได้: ' + e.message, 4000); b.textContent = '📊 สถิติจากแอปซ่อม'; return; } } E.symOn = !E.symOn; render(); };
        if ($q('#osort')) $q('#osort').onclick = () => { const n = v => (symOf(v) || {}).m6 || 0; f.opts.sort((x, y) => n(y.v) - n(x.v) || ((symOf(y.v) || {}).all || 0) - ((symOf(x.v) || {}).all || 0)); render(); };
        box.querySelectorAll('[data-sadd]').forEach(b => b.onclick = () => { f.opts.push({ v: b.dataset.sadd, c: freeColor(f.opts.map(o => o.c)) }); render(); });
        $q('#ornd').onclick = () => { const used = []; f.opts.forEach(o => { o.c = freeColor(used, true); used.push(o.c); }); render(); };
        $q('#poth').onchange = e => f.other = e.target.checked;
        warn();
      }
      $q('#preq').onchange = e => f.req = e.target.checked;
      if ($q('#prem')) $q('#prem').onchange = e => f.remember = e.target.checked;
      if ($q('#plock')) $q('#plock').onchange = e => f.lock = e.target.checked;
      const shUpd = () => { const fid = $q('#pshf').value, op = $q('#psho').value; f.showIf = fid ? (fid === '@hide' ? { f: '@hide' } : { f: fid, op }) : undefined; if (f.showIf && op !== 'has') f.showIf.v = $q('#pshv').value.trim(); $q('#psho').disabled = !fid || fid === '@hide'; $q('#pshv').hidden = !fid || fid === '@hide' || op === 'has'; if (!f.showIf) delete f.showIf; };
      $q('#pshf').onchange = shUpd; $q('#psho').onchange = shUpd; $q('#pshv').oninput = shUpd;
      $q('#prif').onchange = e => { f.reqIf = e.target.value ? { f: e.target.value, v: $q('#prifv').value.trim() } : null; };
      $q('#prifv').oninput = e => { if (f.reqIf) f.reqIf.v = e.target.value.trim(); };
      if ($q('#pdef')) $q('#pdef').oninput = $q('#pdef').onchange = e => f.def = e.target.value;
      if ($q('#pcp')) $q('#pcp').onchange = e => f.copyFrom = e.target.value || undefined;
      box.querySelectorAll('[data-close]').forEach(b => b.onclick = () => window.App.close(o));
      if ($q('#pdel')) $q('#pdel').onclick = () => {
        if (!confirm('ลบหัวข้อ "' + f0.label + '"? (คอลัมน์ในชีทจะขึ้น (เลิกใช้) ข้อมูลเก่ายังอยู่)')) return;
        t.fields = t.fields.filter(x => x.id !== f0.id); dirty(); window.App.close(o); redraw();
      };
      const sugUpd = () => { const m = $q('#psm').value, x = $q('#pss').value, k = $q('#psk').value; f.sug = m && x ? Object.assign({ m, s: x }, k ? { k } : {}) : undefined; };
      if ($q('#psm')) { $q('#psm').onchange = sugUpd; $q('#pss').onchange = sugUpd; $q('#psk').onchange = sugUpd; }
      box.querySelectorAll('[data-cb]').forEach(b => b.onclick = () => { const a = f.calc.base, i = a.indexOf(b.dataset.cb); i >= 0 ? a.splice(i, 1) : a.push(b.dataset.cb); render(); });
      box.querySelectorAll('[data-cp]').forEach(b => b.onclick = () => { const a = f.calc.plus, i = a.indexOf(b.dataset.cp); i >= 0 ? a.splice(i, 1) : a.push(b.dataset.cp); render(); });
      if ($q('#pcpct')) $q('#pcpct').oninput = e => { const n = +e.target.value; if (n > 0) f.calc.pct = n; else delete f.calc.pct; };
      box.querySelectorAll('[data-cm]').forEach(b => b.onclick = () => { const a = f.calc.minus, i = a.indexOf(b.dataset.cm); i >= 0 ? a.splice(i, 1) : a.push(b.dataset.cm); render(); });
      if ($q('#phint')) $q('#phint').oninput = e => { f.hint = e.target.value.trim() || undefined; };
      $q('#pok').onclick = () => {
        f.label = f.label.trim(); if (!f.label) { toast('ใส่ชื่อหัวข้อ'); return; }
        if (SPECIAL.indexOf(f.label) >= 0) { toast('ชื่อนี้ใช้เป็นข้อมูลพิเศษอยู่แล้ว'); return; }
        if (t.fields.some(x => x.id !== f.id && x.label === f.label)) { toast('ชื่อหัวข้อซ้ำ'); return; }
        if (!f.at.length) { toast('เลือก "กรอกตอน" อย่างน้อย 1 อย่าง'); return; }
        if ((f.type === 'image' || f.type === 'signature') && !f.abbr) f.abbr = f.type === 'signature' ? 'SG' : 'IMG';
        if (f.opts) f.opts = f.opts.filter(o => o.v);
        if (f.type !== 'select' && f.type !== 'multi') { delete f.opts; delete f.other; }
        if (f.type !== 'money') delete f.sug;
        if (f.type !== 'calc') delete f.calc; else { delete f.req; delete f.reqIf; }
        if (!isNew) renameRefs(t, f0.label, f.label);
        if (isNew) t.fields.push(f); else t.fields[t.fields.findIndex(x => x.id === f.id)] = f;
        dirty(); window.App.close(o); redraw();
      };
    };
    render();
  }
  function hex(c) { const n = parseInt(String(c).slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function cdist(a, b) { if (!/^#/.test(a) || !/^#/.test(b)) return 999; const x = hex(a), y = hex(b); return Math.sqrt((x[0] - y[0]) ** 2 * 0.3 + (x[1] - y[1]) ** 2 * 0.59 + (x[2] - y[2]) ** 2 * 0.11); }
  function freeColor(used, shuffle) {
    const P = R.PALETTE.slice(); if (shuffle) P.sort(() => Math.random() - 0.5);
    let best = P[0], bd = -1; P.forEach(c => { const d = Math.min(...used.map(u => cdist(c, u)).concat([999])); if (d > bd) { bd = d; best = c; } }); return best;
  }

  // ---------- สถานะ ----------
  function drawSt(body, t) {
    body.innerHTML = '<div class="panel" style="max-width:760px"><h4>สถานะของบิล (อันแรก = สถานะตอนออกบิล)</h4>' + t.statuses.map((s, i) => '<div class="fl" style="flex-wrap:wrap"><input type="color" data-sc="' + i + '" value="' + esc(s.color || '#888888') + '"><input type="text" data-sn="' + i + '" value="' + esc(s.name) + '" style="flex:1;min-width:140px;border:1px solid #cfd5df;border-radius:8px;padding:6px 8px">' +
      '<label class="chip sm"><input type="checkbox" data-sd="' + i + '"' + (s.done ? ' checked' : '') + '> จบงาน</label>' +
      '<span class="hint">ปริ้นเมื่อเปลี่ยน:</span>' + t.pages.map(p => '<label class="chip sm"><input type="checkbox" data-sp="' + i + '" value="' + p.id + '"' + ((s.print || []).indexOf(p.id) >= 0 ? ' checked' : '') + '> ' + esc(p.name) + '</label>').join('') +
      '<button class="mv" data-sup="' + i + '">▲</button><button class="mv" data-sdel="' + i + '">✕</button></div>').join('') +
      '<button class="btn p" id="sadd" style="margin-top:6px">+ เพิ่มสถานะ</button><div class="hint" style="margin-top:10px;line-height:1.7">สถานะที่ติ๊ก "จบงาน" จะหายจากหน้าจัดการบิล ไปอยู่ในประวัติอย่างเดียว · หัวข้อที่ต้องกรอกตอนเปลี่ยนสถานะ ตั้งได้ที่แท็บฟอร์ม > "กรอกตอน" · ทุกการเปลี่ยนสถานะจดเวลาและผู้ทำในแท็บ ประวัติสถานะ</div></div>';
    body.querySelectorAll('[data-sc]').forEach(x => x.oninput = () => { t.statuses[+x.dataset.sc].color = x.value; dirty(); });
    body.querySelectorAll('[data-sn]').forEach(x => x.onchange = () => {
      const s = t.statuses[+x.dataset.sn], a = s.name, b = x.value.trim(); if (!b) { x.value = a; return; }
      s.name = b; t.fields.forEach(f => f.at = f.at.map(z => z === a ? b : z)); t.pages.forEach(p => { p.at = (p.at || []).map(z => z === a ? b : z); (p.els || []).forEach(e => { if (e.status) e.status = e.status.map(z => z === a ? b : z); }); });
      if (t.card) { const cq = t.card.quick; if (cq) { if (cq[a]) { cq[b] = cq[a]; delete cq[a]; } Object.keys(cq).forEach(k => cq[k] = cq[k].map(z => z === a ? b : z)); } (t.card.tags || []).forEach(r => { if (r.f === '@สถานะ' && r.v === a) r.v = b; }); }   // การ์ด: ปุ่มลัด/ป้ายตามชื่อสถานะ
      if (t.sync && t.sync.result && t.sync.result[a] != null) { t.sync.result[b] = t.sync.result[a]; delete t.sync.result[a]; }
      if (a !== b) { const R0 = E.stRen[t.code] = E.stRen[t.code] || {}, k = Object.keys(R0).find(o => R0[o] === a) || a; R0[k] = b; if (k === b) delete R0[k]; }   // จำไว้ให้บิลเดิมในชีทเปลี่ยนชื่อสถานะตาม
      dirty();
    });
    body.querySelectorAll('[data-sd]').forEach(x => x.onchange = () => { t.statuses[+x.dataset.sd].done = x.checked; dirty(); });
    body.querySelectorAll('[data-sp]').forEach(x => x.onchange = () => { const s = t.statuses[+x.dataset.sp]; s.print = s.print || []; const i = s.print.indexOf(x.value); x.checked ? i < 0 && s.print.push(x.value) : i >= 0 && s.print.splice(i, 1); dirty(); });
    body.querySelectorAll('[data-sup]').forEach(x => x.onclick = () => { const i = +x.dataset.sup; if (i > 0) { const [s] = t.statuses.splice(i, 1); t.statuses.splice(i - 1, 0, s); dirty(); drawSt(body, t); } });
    body.querySelectorAll('[data-sdel]').forEach(x => x.onclick = () => { const s = t.statuses[+x.dataset.sdel]; if (!confirm('ลบสถานะ "' + s.name + '"? บิลที่อยู่ในสถานะนี้ยังแสดงชื่อเดิม')) return; t.statuses.splice(+x.dataset.sdel, 1); t.fields.forEach(f => f.at = f.at.filter(z => z !== s.name)); dirty(); drawSt(body, t); });
    body.querySelector('#sadd').onclick = () => { let n = 'สถานะใหม่', k = 2; while (t.statuses.some(s => s.name === n)) n = 'สถานะใหม่ ' + k++; t.statuses.push({ name: n, color: freeColor(t.statuses.map(s => s.color)) }); dirty(); drawSt(body, t); };
  }

  // ---------- การ์ดบิล (หน้าจัดการบิล/ประวัติบิล) ----------
  function drawCard(body, t) {
    const c = t.card = t.card || {}; c.tags = c.tags || []; c.show = c.show || {};
    const SH = [['q', 'ป้ายคิว', 1], ['strip', 'แถบสีซ้าย', 1], ['st', 'สถานะ', 1], ['by', 'ผู้ออกบิล', 0], ['quick', 'ปุ่มเปลี่ยนสถานะลัด', 1], ['tel', 'ปุ่มโทร (ชิดขวา)', 1]];
    const on = k => c.show[k] != null ? !!c.show[k] : SH.find(x => x[0] === k)[2];
    const tf = t.fields.filter(f => ['select', 'multi', 'check', 'text', 'model', 'phone'].indexOf(f.type) >= 0);
    const fOpts = (sel) => '<option value="@สถานะ"' + (sel === '@สถานะ' ? ' selected' : '') + '>สถานะ</option>' + tf.map(f => '<option' + (sel === f.label ? ' selected' : '') + '>' + esc(f.label) + '</option>').join('');
    const vBox = (r, i) => { const f = t.fields.find(f => f.label === r.f), ops = r.f === '@สถานะ' ? t.statuses.map(x => x.name) : f && f.opts ? f.opts.map(o => o.v) : null;
      if (f && f.type === 'check') return '<span class="hint" style="flex:1">(ติ๊ก)</span>';
      return ops ? '<select data-tv="' + i + '" style="flex:1">' + (r.f === '@สถานะ' ? '' : '<option value="">(มีค่าอะไรก็ได้)</option>') + ops.map(v => '<option' + (v === r.v ? ' selected' : '') + '>' + esc(v) + '</option>').join('') + '</select>'
        : '<input data-tv="' + i + '" placeholder="ค่าที่ตรงกัน (ว่าง = มีค่าอะไรก็ได้)" value="' + esc(r.v || '') + '" style="flex:1">'; };
    const bills = window.App.S.bills.filter(b => b.tpl === t.code).slice(-40).reverse();
    E.cardNo = E.cardNo && bills.some(b => b.no === E.cardNo) ? E.cardNo : '';
    const q = c.quick || {}, qOf = st => q[st.name] || null, idx = t.statuses.map(x => x.name);
    body.innerHTML = '<div class="panel" style="max-width:760px"><h4>หน้าตาการ์ดบิล (หน้าจัดการบิล / ประวัติบิล)</h4>' +
      '<div class="f"><label>บรรทัดหลัก <span class="hint">ว่าง = ชื่อ · รุ่น · อาการ · ยอด แบบเดิม</span></label><input id="cl1" style="width:100%" value="' + esc(c.l1 || '') + '" placeholder="{ชื่อลูกค้า} · {ยี่ห้อ-รุ่น} · {อาการที่ต้องการซ่อม}"></div>' +
      '<div class="f"><label>บรรทัดเล็ก (สีเทา) <span class="hint">ว่าง = วันเวลาออกบิล · เบอร์</span></label><input id="cl2" style="width:100%" value="' + esc(c.l2 || '') + '" placeholder="{วันที่ออกบิล} · {เบอร์โทร|ปิดกลาง}"></div>' +
      '<div class="hint" style="margin:-4px 0 10px">ใช้ {หัวข้อ} ได้เหมือนบนบิล คั่นแต่ละส่วนด้วย " · " ส่วนที่ไม่มีค่าจะหายไปเอง · หัวข้อที่มี: ' + t.fields.filter(f => f.type !== 'image' && f.type !== 'signature').map(f => '{' + esc(f.label) + '}').join(' ') + ' {เลขบิล} {คิว} {ผู้ออกบิล}</div>' +
      '<div class="f"><label>ป้ายเด่น (เมื่อหัวข้อมีค่านี้ ให้ขึ้นป้ายบนการ์ด)</label>' + c.tags.map((r, i) => '<div class="optrow"><select data-tf="' + i + '" style="flex:1">' + fOpts(r.f) + '</select>' + vBox(r, i) +
        '<input data-tt="' + i + '" value="' + esc(r.t || '') + '" placeholder="ข้อความป้าย" style="width:110px"><input type="color" data-tc="' + i + '" value="' + esc(r.c || '#dc2626') + '"><button class="mv" data-tdel="' + i + '">✕</button></div>').join('') +
        '<button class="btn sm" id="tadd">+ เพิ่มป้าย</button> <label class="chip sm"><input type="checkbox" id="chl"' + (c.hl !== false ? ' checked' : '') + '> ไฮไลต์กรอบการ์ดเป็นสีป้าย</label></div>' +
      '<div class="f"><label>แสดงบนการ์ด</label><div class="chips">' + SH.map(x => '<label class="chip sm"><input type="checkbox" data-sh="' + x[0] + '"' + (on(x[0]) ? ' checked' : '') + '> ' + x[1] + '</label>').join('') + '</div></div>' +
      '<div class="f"><label>ปุ่มเปลี่ยนสถานะลัด (ติ๊กสถานะที่จะขึ้นเป็นปุ่ม · ไม่ได้ตั้ง = สถานะถัดไป)</label>' + t.statuses.map((st, i) => { const cur = qOf(st), def = cur == null;
        return '<div class="optrow" style="flex-wrap:wrap"><b style="min-width:130px">' + esc(st.name) + '</b>' + t.statuses.filter(x => x.name !== st.name).map(x => { const ck = def ? window.BILL_QUICK(Object.assign({}, t, { card: {} }), { st: st.name, done: !!st.done, v: {} }).indexOf(x.name) >= 0 : cur.indexOf(x.name) >= 0;
          return '<label class="chip sm"' + (def ? ' style="opacity:.6"' : '') + '><input type="checkbox" data-qf="' + i + '" value="' + esc(x.name) + '"' + (ck ? ' checked' : '') + '> ' + esc(x.name) + '</label>'; }).join('') + '</div>'; }).join('') + '</div>' +
      '<div class="f"><label>ตัวอย่างสด <select id="cbill" style="margin-left:8px"><option value="">บิลสมมติ</option>' + bills.map(b => '<option' + (b.no === E.cardNo ? ' selected' : '') + '>' + esc(b.no) + '</option>').join('') + '</select></label><div class="cprev" id="cpv"></div></div></div>';
    const pv = () => { const S0 = window.App.S, real = E.cardNo && S0.bills.find(b => b.no === E.cardNo), b = real ? clone(real) : Object.assign(sample(t), { no: 'JMB' + t.code + '????-???', at: new Date().toISOString(), q: 3, log: [] });
      if (!real) { b.st = b.st || (t.statuses[0] || {}).name; b.sat = b.at; } body.querySelector('#cpv').innerHTML = window.App.cardHtml(t, b); };
    const ch = () => { dirty(); pv(); }, redraw = () => { dirty(); drawCard(body, t); };
    body.querySelector('#cl1').oninput = e => { c.l1 = e.target.value; ch(); }; body.querySelector('#cl2').oninput = e => { c.l2 = e.target.value; ch(); };
    body.querySelectorAll('[data-tf]').forEach(x => x.onchange = () => { const r = c.tags[+x.dataset.tf]; r.f = x.value; r.v = ''; redraw(); });
    body.querySelectorAll('[data-tv]').forEach(x => x[x.tagName === 'SELECT' ? 'onchange' : 'oninput'] = () => { const r = c.tags[+x.dataset.tv]; const was = r.t === (r.v || ''); r.v = x.value; if (!r.t || was) { r.t = r.v; const tt = body.querySelector('[data-tt="' + x.dataset.tv + '"]'); if (tt) tt.value = r.t; } ch(); });
    body.querySelectorAll('[data-tt]').forEach(x => x.oninput = () => { c.tags[+x.dataset.tt].t = x.value; ch(); });
    body.querySelectorAll('[data-tc]').forEach(x => x.oninput = () => { c.tags[+x.dataset.tc].c = x.value; ch(); });
    body.querySelectorAll('[data-tdel]').forEach(x => x.onclick = () => { c.tags.splice(+x.dataset.tdel, 1); redraw(); });
    body.querySelector('#tadd').onclick = () => { const f = tf.find(f => f.type === 'select' || f.type === 'multi'); c.tags.push({ f: f ? f.label : '@สถานะ', v: '', t: '', c: '#dc2626' }); redraw(); };
    body.querySelector('#chl').onchange = e => { c.hl = e.target.checked; ch(); };
    body.querySelectorAll('[data-sh]').forEach(x => x.onchange = () => { c.show[x.dataset.sh] = x.checked ? 1 : 0; ch(); });
    body.querySelectorAll('[data-qf]').forEach(x => x.onchange = () => { const st = t.statuses[+x.dataset.qf]; c.quick = c.quick || {};
      c.quick[st.name] = [...body.querySelectorAll('[data-qf="' + x.dataset.qf + '"]')].filter(y => y.checked).map(y => y.value); redraw(); });
    body.querySelector('#cbill').onchange = e => { E.cardNo = e.target.value; pv(); };
    pv();
  }

  // ---------- หน้าปริ้น ----------
  const ELN = { text: 'ข้อความ', image: 'รูป/โลโก้', fimage: 'รูปจากฟอร์ม', fpattern: 'ลายวาดรหัส', table: 'ตาราง', stripe: 'แถบสี', stamp: 'แถบคาดสถานะ', line: 'เส้น', box: 'กรอบ' };
  function sample(t, st) {
    const S = window.App.S, real = S.bills.filter(b => b.tpl === t.code).slice(-1)[0];
    if (E.useReal && real) return Object.assign(clone(real), { st: st || real.st });
    const v = {};
    t.fields.forEach(f => {
      const L = f.label;
      v[f.id] = f.type === 'date' ? new Date().toISOString().slice(0, 10) : f.type === 'money' ? 1500 : f.type === 'number' ? 1 : f.type === 'phone' ? '081-234-5678' :
        f.type === 'passcode' ? 'วาด: 1-2-3-5-7-8-9' : f.type === 'model' ? 'APPLE IPHONE 13' : f.type === 'check' ? 'ใช่' : f.type === 'calc' ? undefined : f.type === 'select' ? ((f.opts || [])[0] || {}).v || L : f.type === 'multi' ? (f.opts || []).slice(0, 2).map(o => o.v) : f.type === 'imei' ? '354892101234567' :
        f.type === 'image' || f.type === 'signature' ? undefined : /ชื่อ/.test(L) ? 'สมชาย ใจดี' : /รุ่น/.test(L) ? 'Galaxy A54' : '(' + L + ')';
    });
    const now = new Date().toISOString(), s0 = st || t.statuses[0].name;
    return { no: 'JMB' + t.code + '6912-001', tpl: t.code, at: now, sat: now, by: S.user || 'ผู้ใช้', st: s0, v, img: {}, log: [{ at: now, from: '', to: s0, by: S.user || 'ผู้ใช้' }] };
  }
  // ปริ้นจากแอปหลัก: หัวข้อที่แอปหลักส่งมาได้ (ชื่อหัวข้อ) · ช่องอื่นจะว่างเมื่อปริ้นจากแอปหลัก
  const MAIN_DEF = ['เลขที่สัญญา', 'วันที่', 'ชื่อ', 'นามสกุล', 'เลขบัตรประชาชน', 'เบอร์โทร', 'ยี่ห้อ', 'รุ่น', 'ตำหนิ', 'ยอดจำนำ', 'หมายเหตุ', 'ผู้บันทึก', 'รหัสปลดล็อก'];
  function mainMiss(t, e) {
    if (!t.mainPrint || !e) return [];
    const ok = t.mainPrint.fields || [], labels = t.fields.map(f => f.label), refs = [];
    String((e.t === 'text' || e.t === 'stamp') ? e.text || '' : '').replace(/\{([^{}|]+)(?:\|[^{}]*)?\}/g, (m, k) => { refs.push(k.trim()); return m; });
    if (e.field) refs.push(e.field); if (e.ifField) refs.push(e.ifField); if (e.ifPaid) refs.push(e.ifPaid); (e.parts || []).forEach(x => refs.push(x));
    return [...new Set(refs.filter(k => labels.indexOf(k) >= 0 && ok.indexOf(k) < 0 && (t.fields.find(f => f.label === k) || {}).type !== 'calc'))];
  }
  function drawPrint(body, t) {
    if (E.page >= t.pages.length) E.page = 0;
    const p = t.pages[E.page], els = p.same ? [] : p.els, el = els[E.sel];
    const labels = t.fields.map(f => f.label);
    const ICON = { text: 'T', image: '🖼', fimage: '📷', fpattern: '⣿', table: '▦', duetbl: '▦', stripe: '▌', stamp: '⧄', line: '—', box: '▢' };
    const elName = e => e.t === 'text' ? (e.role === 'head' ? 'หัวบิล: ' : e.role === 'title' ? 'หัวเรื่อง: ' : '') + String(e.text || '').split('\n')[0] : e.t === 'stripe' ? 'แถบสี ' + (e.parts || []).map(x => x === '@แบบบิล' ? 'แบบบิล' : x === '@เลขบิล' ? 'เลขบิล' : x === '@คิว' ? 'คิว' : x).join(' · ') : e.t === 'stamp' ? 'แถบคาด ' + ((e.status || []).join(', ') || String(e.text || '').split('\n')[0]) : ELN[e.t] + (e.field ? ' ' + e.field : '');
    body.innerHTML = '<div class="ecol">' +
      '<div class="panel ecside" style="width:240px"><h4>ชิ้นในแผ่น <span class="hint">(' + els.length + ')</span></h4>' +
        (p.same ? '<div class="hint">แผ่นนี้ใช้แบบเดียวกับแผ่น "' + esc((t.pages.find(q => q.id === p.same) || {}).name || '') + '" แก้ที่แผ่นนั้น</div>' :
        els.map((e, i) => '<div class="lyr' + (i === E.sel ? ' on' : '') + '" data-el="' + i + '"><span class="ic">' + ICON[e.t] + '</span><span class="nm">' + esc(elName(e)) + '</span>' + (mainMiss(t, e).length ? '<span title="มีช่องที่แอปหลักส่งมาไม่ได้" style="color:#dc2626">⚠</span>' : '') + '</div>').join('') || '<div class="hint">ยังไม่มีชิ้น กดเพิ่มจากแถบด้านบน</div>') +
      '</div>' +
      '<div class="panel" style="flex:1;background:#d9dee6;min-width:0">' +
        '<div class="ptabs">' + t.pages.map((q, i) => '<button class="ptab' + (i === E.page ? ' on' : '') + '" data-pg="' + i + '">' + esc(q.name) + ((q.at || []).indexOf('@issue') >= 0 ? ' <small>ออกบิล</small>' : '') + '</button>').join('') +
          '<button class="ptab add" id="padd" title="เพิ่มแผ่น">+ แผ่น</button>' + (E.list.some(x => x !== t && x.pages && x.pages.length) ? '<button class="ptab add" id="pimp" title="คัดลอกแผ่นจากแม่แบบบิลอื่นมาใส่">+ แผ่นจากแม่แบบอื่น</button>' : '') + (defPages(t).length ? '<button class="ptab add" id="paddd" title="เพิ่มแผ่นที่มีในแม่แบบเริ่มต้นแต่แม่แบบนี้ยังไม่มี">+ แผ่นจากแม่แบบเริ่มต้น</button>' : '') + '<span class="sp"></span><button class="btn sm" id="pset">⚙ ตั้งค่าแผ่นนี้</button></div>' +
        (p.same ? '' : '<div class="tbar"><span class="hint">เพิ่ม</span>' + Object.keys(ELN).map(k => '<button class="tb" data-add="' + k + '" title="เพิ่ม' + ELN[k] + '"><b>' + ICON[k] + '</b>' + ELN[k] + '</button>').join('') + '</div><input type="file" id="pimg" accept="image/*" hidden>') +
        '<div class="zbar"><button class="btn sm" id="zout" title="ซูมออก (Ctrl+เลื่อนเมาส์)">−</button><button class="btn sm" id="zfit" title="พอดีหน้าจอ">' + Math.round((E.zoom || 1) * 100) + '%</button><button class="btn sm" id="zin" title="ซูมเข้า (Ctrl+เลื่อนเมาส์)">+</button></div>' +
        '<div class="stwrap" id="stwrap"><div class="stage' + (E.grid !== false ? ' grid' : '') + '" id="stage"></div></div>' +
        '<div class="srow" style="justify-content:center;margin-top:8px"><span class="hint">ดูเป็นสถานะ</span><select id="pvst"><option value="">' + esc(t.statuses[0].name) + ' (ออกบิล)</option>' + t.statuses.slice(1).map(s => '<option' + (E.pvst === s.name ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('') + '</select>' +
        '<label class="chip sm"><input type="checkbox" id="pvreal"' + (E.useReal ? ' checked' : '') + '> ข้อมูลบิลล่าสุด</label><label class="chip sm"><input type="checkbox" id="pvgrid"' + (E.grid !== false ? ' checked' : '') + '> เส้นตาราง</label><button class="btn sm" id="ptest">🖨 ปริ้นทดสอบ</button></div>' +
        '<div class="hint" style="text-align:center;margin-top:6px">A6 105×148 มม. · ลากเพื่อย้าย · มุมขวาล่างเพื่อย่อขยาย · ปุ่มลูกศรเลื่อนทีละ 0.5 มม. · Delete ลบชิ้น</div></div>' +
      '<div class="panel prop ecside" style="width:300px" id="props"></div></div>';
    const $q = s => body.querySelector(s);
    body.querySelectorAll('[data-pg]').forEach(x => x.onclick = () => { E.page = +x.dataset.pg; E.sel = -1; drawPrint(body, t); });
    body.querySelectorAll('[data-el]').forEach(x => x.onclick = () => { E.sel = +x.dataset.el; const e = els[E.sel]; if (e.t === 'stamp' && e.status && e.status.length && e.status.indexOf(E.pvst) < 0) E.pvst = e.status[0]; drawPrint(body, t); });
    $q('#padd').onclick = () => { t.pages.push({ id: uid('p'), name: 'แผ่นใหม่', at: [], els: [] }); E.page = t.pages.length - 1; E.sel = -1; dirty(); drawPrint(body, t); };
    $q('#pset').onclick = () => pageSet(t, p, body);
    if ($q('#pimp')) $q('#pimp').onclick = () => pageImport(t, body);
    if ($q('#paddd')) $q('#paddd').onclick = () => {
      const list = defPages(t), pick = list.length === 1 ? list[0] : list[(+prompt('เลือกแผ่น\n' + list.map((q, i) => (i + 1) + '. ' + q.name).join('\n'), '1') || 0) - 1]; if (!pick) return;
      t.pages.push(adaptPage(t, clone(pick))); E.page = t.pages.length - 1; E.sel = -1; dirty(); drawPrint(body, t); toast('เพิ่มแผ่น "' + pick.name + '" แล้ว · ตรวจชื่อหัวข้อใน {…} ให้ตรงกับฟอร์ม แล้วกดบันทึกแม่แบบ', 4000);
    };
    const zoom = z => { E.zoom = Math.max(0.5, Math.min(4, Math.round(z * 4) / 4)); $q('#zfit').textContent = Math.round(E.zoom * 100) + '%'; drawStage(body, t, p); };
    $q('#zin').onclick = () => zoom((E.zoom || 1) + 0.25); $q('#zout').onclick = () => zoom((E.zoom || 1) - 0.25); $q('#zfit').onclick = () => zoom(1);
    $q('#stwrap').addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom((E.zoom || 1) + (e.deltaY < 0 ? 0.25 : -0.25)); }, { passive: false });
    $q('#pvst').onchange = e => { E.pvst = e.target.value; paint(); };
    $q('#pvreal').onchange = e => { E.useReal = e.target.checked; paint(); };
    $q('#pvgrid').onchange = e => { E.grid = e.target.checked; $q('#stage').classList.toggle('grid', E.grid); };
    $q('#ptest').onclick = () => R.print([lastCanvas()], 'test-' + t.code, (window.JMB_CONFIG || {}).PRINT);
    body.querySelectorAll('[data-add]').forEach(b => b.onclick = () => addEl(t, p, b.dataset.add, body));
    if ($q('#pimg')) $q('#pimg').onchange = async e => { const file = e.target.files[0]; if (!file) return; const src = await shrinkLogo(file); const cur = els[E.sel]; if (cur && cur.t === 'image' && E.replaceImg) { cur.src = src; } else { els.push({ t: 'image', x: 6, y: 4, w: 30, h: 12, src }); E.sel = els.length - 1; } E.replaceImg = false; dirty(); await R.prepare(t, CACHE); drawPrint(body, t); };
    drawStage(body, t, p);
    drawProps(body, t, p);
  }
  // แผ่นในแม่แบบเริ่มต้นของตัวอักษรเดียวกันที่แม่แบบนี้ยังไม่มี (ไม่รวมแผ่นที่ "เหมือนแผ่นอื่น")
  function defPages(t) { const d = (window.BILL_DEFAULTS || []).find(x => x.code === t.code); return d ? d.pages.filter(q => !q.same && !t.pages.some(x => x.id === q.id)) : []; }
  // ชื่อหัวข้อรูปในแผ่นเริ่มต้นไม่มีในแม่แบบนี้ → ใช้ช่องรูปที่ชื่อมีคำว่า "บัตร" หรือช่องรูปแรก
  function adaptPage(t, q) {
    const imgs = t.fields.filter(f => f.type === 'image'), has = l => t.fields.some(f => f.label === l), alt = l => ((/บัตร/.test(l) && imgs.find(f => /บัตร/.test(f.label))) || imgs[0] || {}).label;
    q.els.forEach(e => { if (e.t === 'fimage' && !has(e.field) && alt(e.field)) e.field = alt(e.field); });
    if (q.ifField && !has(q.ifField)) { const a = alt(q.ifField); if (a) q.ifField = a; else delete q.ifField; }
    return q;
  }
  // นำเข้าแผ่นจากแม่แบบอื่น เลือกได้หลายแผ่น
  function pageImport(t, body) {
    const src = E.list.filter(x => x !== t && x.pages && x.pages.length);
    let cur = src[0];
    const o = window.App.ov('<h3>นำเข้าแผ่นจากแม่แบบอื่น <button class="x" data-close>✕</button></h3>' +
      '<div class="f"><label>จากแม่แบบ</label><select id="pis">' + src.map((x, i) => '<option value="' + i + '">' + esc(x.name || x.code) + '</option>').join('') + '</select></div>' +
      '<div class="f"><label>เลือกแผ่น</label><div id="pil"></div></div>' +
      '<div class="hint" id="pih"></div>' +
      '<div class="row" style="margin-top:10px"><span class="sp" style="flex:1"></span><button class="btn" data-close>ยกเลิก</button><button class="btn p" id="pigo">นำเข้า</button></div>', 'prop');
    const $o = s => o.querySelector(s);
    const list = () => { $o('#pil').innerHTML = cur.pages.map((q, i) => '<label class="chip" style="margin:0 6px 6px 0"><input type="checkbox" data-pi="' + i + '"> ' + (i + 1) + '. ' + esc(q.name) + '</label>').join(''); };
    list();
    $o('#pis').onchange = e => { cur = src[+e.target.value]; list(); };
    $o('#pigo').onclick = () => {
      const picks = [...o.querySelectorAll('[data-pi]:checked')].map(x => cur.pages[+x.dataset.pi]);
      if (!picks.length) { $o('#pih').textContent = 'ยังไม่ได้เลือกแผ่น'; return; }
      const idMap = {}, out = picks.map(q => { const c = clone(q); c.id = uid('p'); idMap[q.id] = c.id; c.at = []; return c; });
      out.forEach((c, i) => { if (c.same) { if (idMap[c.same]) c.same = idMap[c.same]; else { c.els = clone(R.pageEls(cur, picks[i])); delete c.same; delete c.title; } } adaptPage(t, c); });
      const has = l => t.fields.some(f => f.label === l), miss = {};
      out.forEach(c => (c.els || []).forEach(e => { String(e.text || '').replace(/\{([^{}|]+)(?:\|[^{}]*)?\}/g, (m, l) => { l = l.trim(); if (!/^(เลขบิล|วันที่ออกบิล|เวลาออกบิล|ผู้ออกบิล|สถานะ|วันเวลาสถานะ|ผู้เปลี่ยนสถานะ|แบบบิล)$/.test(l) && !has(l)) miss[l] = 1; }); if (e.field && !has(e.field)) miss[e.field] = 1; }));
      out.forEach(c => t.pages.push(c)); E.page = t.pages.length - out.length; E.sel = -1; dirty(); window.App.close(o); drawPrint(body, t);
      const m = Object.keys(miss);
      toast('นำเข้า ' + out.length + ' แผ่นแล้ว' + (m.length ? ' · หัวข้อที่แม่แบบนี้ไม่มี: ' + m.slice(0, 6).join(', ') + ' ตรวจแก้แล้วกดบันทึกแม่แบบ' : ' · กดบันทึกแม่แบบ'), m.length ? 6000 : 3000);
    };
  }
  function pageSet(t, p, body) {
    const o = window.App.ov('<h3>ตั้งค่าแผ่น <button class="x" data-close>✕</button></h3>' +
      '<div class="f"><label>ชื่อแผ่น</label><input type="text" id="pgn" value="' + esc(p.name) + '"></div>' +
      (t.pages.length > 1 ? '<div class="f"><label>ลำดับการปริ้น</label><div class="row" style="align-items:center;gap:8px"><button class="btn sm" id="pup">◀ ปริ้นก่อน</button><b id="pord"></b><button class="btn sm" id="pdn">ปริ้นทีหลัง ▶</button></div><div class="hint">ปริ้นเรียงตามลำดับแผ่น (แท็บซ้าย → ขวา) ทั้งตอนออกบิล เปลี่ยนสถานะ และส่งเครื่องปริ้นกลาง</div></div>' : '') +
      '<label class="chip" style="margin-bottom:10px"><input type="checkbox" id="pgi"' + ((p.at || []).indexOf('@issue') >= 0 ? ' checked' : '') + '> ปริ้นอัตโนมัติตอนออกบิล</label>' +
      '<div class="f"><label>ปริ้นแผ่นนี้เฉพาะเมื่อ</label><select id="pgif"><option value="">ปริ้นทุกครั้ง</option>' + t.fields.filter(f => f.type !== 'calc').map(f => '<option' + (p.ifField === f.label ? ' selected' : '') + ' value="' + esc(f.label) + '">' + esc(f.label) + (f.type === 'image' ? ' มีรูป' : ' มีค่า') + '</option>').join('') + '</select><div class="hint">เช่น เลือก "บัตรประชาชน มีรูป" = ถ่ายรูปบัตรแล้วจึงปริ้นแผ่นนี้ (ตอนกดปริ้นยังเลือกเพิ่ม/เอาออกเองได้)</div></div>' +
      '<div class="f"><label>รูปแบบแผ่น</label><select id="pgs"><option value="">ออกแบบเอง</option>' + t.pages.filter(q => q !== p && !q.same).map(q => '<option value="' + q.id + '"' + (p.same === q.id ? ' selected' : '') + '>เหมือนแผ่น ' + esc(q.name) + '</option>').join('') + '</select></div>' +
      '<div class="f" id="pgtw"' + (p.same ? '' : ' hidden') + '><label>เปลี่ยนหัวเรื่องเป็น</label><input type="text" id="pgt" value="' + esc(p.title || '') + '"><div class="hint">ข้อความที่ตั้งเป็น "หัวเรื่อง" ในแผ่นต้นแบบจะถูกแทนด้วยข้อความนี้</div></div>' +
      '<div class="row" style="margin-top:10px"><button class="btn sm" id="pdup">คัดลอกแผ่น</button>' + (t.pages.length > 1 ? '<button class="btn sm r" id="pdel">ลบแผ่น</button>' : '') + '<span class="sp" style="flex:1"></span><button class="btn p" data-close>เสร็จ</button></div>', 'prop');
    const $o = s => o.querySelector(s), close = () => { window.App.close(o); drawPrint(body, t); };
    $o('#pgn').oninput = e => { p.name = e.target.value; dirty(); };
    const ord = () => { const i = t.pages.indexOf(p); if ($o('#pord')) { $o('#pord').textContent = 'แผ่นที่ ' + (i + 1) + ' จาก ' + t.pages.length; $o('#pup').disabled = i <= 0; $o('#pdn').disabled = i >= t.pages.length - 1; } };
    const mvPg = d => { const i = t.pages.indexOf(p), k = i + d; if (k < 0 || k >= t.pages.length) return; t.pages.splice(i, 1); t.pages.splice(k, 0, p); E.page = k; dirty(); ord(); };
    if ($o('#pup')) { $o('#pup').onclick = () => mvPg(-1); $o('#pdn').onclick = () => mvPg(1); ord(); }
    $o('#pgif').onchange = e => { if (e.target.value) p.ifField = e.target.value; else delete p.ifField; dirty(); };
    $o('#pgi').onchange = e => { p.at = (p.at || []).filter(a => a !== '@issue'); if (e.target.checked) p.at.push('@issue'); dirty(); };
    $o('#pgs').onchange = e => { if (e.target.value) { if (p.els && p.els.length && !confirm('แผ่นนี้จะใช้แบบของแผ่นอื่น ชิ้นที่วางไว้จะถูกลบ ตกลงไหม?')) { e.target.value = ''; return; } p.same = e.target.value; p.els = []; } else { const src = t.pages.find(q => q.id === p.same); p.els = src ? clone(R.pageEls(t, p)) : []; delete p.same; delete p.title; } E.sel = -1; dirty(); $o('#pgtw').hidden = !p.same; };
    $o('#pgt').oninput = e => { p.title = e.target.value; dirty(); };
    $o('#pdup').onclick = () => { const c = clone(p); c.id = uid('p'); c.name += ' (สำเนา)'; c.at = []; if (c.same) { c.els = clone(R.pageEls(t, p)); delete c.same; delete c.title; } t.pages.push(c); E.page = t.pages.length - 1; dirty(); close(); };
    if ($o('#pdel')) $o('#pdel').onclick = () => { if (!confirm('ลบแผ่น "' + p.name + '"?')) return; t.pages.forEach(q => { if (q.same === p.id) { q.els = clone(R.pageEls(t, q)); delete q.same; } }); t.statuses.forEach(s => s.print = (s.print || []).filter(x => x !== p.id)); t.pages.splice(E.page, 1); E.page = 0; E.sel = -1; dirty(); close(); };
    o.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => setTimeout(() => drawPrint(body, t))));
  }
  // พื้นที่วางของบนกระดาษ (หักแถบสีที่ขอบ) ใช้จัดชิดซ้าย/กลาง/ขวา
  function area(p, t) {
    const M = 6; let l = 0, r = R.PAPER.w, tp = 0;
    R.pageEls(t, p).forEach(e => { if (e.t !== 'stripe') return; const k = e.thick || 8; if ((e.side || 'r') === 'r') r = Math.min(r, R.PAPER.w - k); else if (e.side === 'l') l = Math.max(l, k); else tp = Math.max(tp, k); });
    return { l: l + M, r: r - M, t: tp + 4, b: R.PAPER.h - 4 };
  }
  const CACHE = {};
  let _lastCanvas = null;
  function lastCanvas() { return _lastCanvas; }
  function shrinkLogo(file) {
    return new Promise(res => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => { const M = 600, r = Math.min(1, M / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * r); c.height = Math.round(im.height * r); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL(/png/.test(file.type) ? 'image/png' : 'image/jpeg', 0.85)); }; im.src = u; });
  }
  function addEl(t, p, k, body) {
    const firstOpt = t.fields.filter(f => f.type === 'select' || f.type === 'multi').map(f => f.label);
    if (k === 'image') { E.replaceImg = false; body.querySelector('#pimg').click(); return; }
    const e = { text: { t: 'text', x: 6, y: 40, w: 60, text: 'ข้อความ', size: 9 }, table: { t: 'table', x: 6, y: 80, w: 85, h: 40, rows: 6, size: 8, title: '', field: (t.fields.find(f => f.type === 'date') || {}).label || 'วันที่', step: 15, cols: [{ h: 'รอบที่', w: 1, k: 'n' }, { h: 'วันที่กำหนด', w: 2, k: 'due' }, { h: 'วันที่ชำระ', w: 2, k: '' }, { h: 'ผู้รับเงิน', w: 2, k: '' }] }, duetbl: { t: 'duetbl', x: 6, y: 84, w: 85, h: 26, field: (t.fields.find(f => f.type === 'date') || {}).label || 'วันที่', step: 15, cols: 2, size: 8, title: 'วันครบกำหนดต่อดอก (ทุก 15 วัน)' }, fimage: { t: 'fimage', x: 6, y: 80, w: 40, h: 30, field: (t.fields.find(f => f.type === 'image' || f.type === 'signature') || {}).label || '', idx: 0 },
      stripe: { t: 'stripe', side: 'r', thick: 8, parts: ['@แบบบิล'].concat(firstOpt.slice(0, 2)), label: true, x: 97, y: 0, w: 8, h: 148 },
      stamp: { t: 'stamp', status: [t.statuses.filter(s => s.done)[0] ? t.statuses.filter(s => s.done)[0].name : t.statuses[0].name], text: 'รับเครื่องแล้ว\n{วันเวลาสถานะ}', color: '#16a34a', op: 0.85, angle: -28, size: 16, x: 0, y: 72, w: 105, h: 18 },
      fpattern: { t: 'fpattern', x: 66, y: 60, w: 24, h: 24, field: (t.fields.find(f => f.type === 'passcode') || {}).label || '' },
      line: { t: 'line', x: 6, y: 60, w: 85, bw: 0.3 }, box: { t: 'box', x: 6, y: 60, w: 85, h: 20, bw: 0.35 } }[k];
    p.els.push(e); E.sel = p.els.length - 1; if (k === 'stamp') E.pvst = e.status[0]; dirty(); drawPrint(body, t);
  }
  function drawStage(body, t, p) {
    const st = body.querySelector('#stage'), wrapW = Math.min(st.parentNode.clientWidth - 24, 520), sc = Math.max(2.2, Math.min(4.6, wrapW / 105)) * (E.zoom || 1);
    st.style.width = 105 * sc + 'px'; st.style.height = 148 * sc + 'px'; st.style.backgroundSize = 5 * sc + 'px ' + 5 * sc + 'px';
    E.sc = sc; E.stage = st;
    // คลิกที่ว่าง (บนกระดาษหรือพื้นเทารอบๆ) = ยกเลิกการเลือก
    st.parentNode.onpointerdown = e => { if (E.sel < 0 || e.target.closest('.hit,button,select,input,label,.ptabs,.tbar')) return; E.sel = -1; document.querySelectorAll('.stage .hit').forEach(x => x.classList.remove('sel')); refreshProps(); refreshList(); };
    paint();
  }
  async function paint() {
    if (!E || !E.stage) return;
    const t = T(), p = t.pages[E.page], st = E.stage, sc = E.sc;
    await R.prepare(t, CACHE);
    const b = sample(t, E.pvst || t.statuses[0].name), bounds = [];
    const c = R.drawPage(p, t, b, {}, CACHE, { px: Math.min(8, sc * 2), bounds }); E.bounds = bounds;
    _lastCanvas = R.drawPage(p, t, b, {}, CACHE);
    c.style.opacity = E.grid !== false ? 0.93 : 1;
    st.innerHTML = ''; st.appendChild(c);
    if (p.same) return;
    p.els.forEach((el, i) => {
      const r = bounds[i]; if (!r) return;
      const h = document.createElement('div'); h.className = 'hit' + (i === E.sel ? ' sel' : '');
      Object.assign(h.style, { left: r.x * sc + 'px', top: r.y * sc + 'px', width: Math.max(4, r.w * sc) + 'px', height: Math.max(4, r.h * sc) + 'px' });
      h.innerHTML = el.t === 'stripe' || el.t === 'stamp' ? '' : '<div class="rs"></div>'; h.style.zIndex = i === E.sel ? 3 : (el.t === 'stripe' || el.t === 'stamp' ? 1 : 2);
      st.appendChild(h); dragable(h, el, i);
    });
  }
  function dragable(h, el, i) {
    h.onpointerdown = e => {
      e.preventDefault(); const rs = e.target.classList.contains('rs');
      if (E.sel !== i) { E.sel = i; document.querySelectorAll('.stage .hit').forEach(x => x.classList.remove('sel')); h.classList.add('sel'); refreshProps(); refreshList(); }
      const x0 = e.clientX, y0 = e.clientY, ox = el.x, oy = el.y, ow = el.w, oh = el.h || 0, sc = E.sc; let moved = false;
      h.setPointerCapture(e.pointerId);
      h.onpointermove = ev => {
        const dx = (ev.clientX - x0) / sc, dy = (ev.clientY - y0) / sc; if (Math.abs(dx) + Math.abs(dy) > 0.3) moved = true;
        const sn = v => Math.round(v * 2) / 2;
        if (rs) { el.w = Math.max(3, sn(ow + dx)); if (el.t !== 'text' || oh) el.h = Math.max(2, sn((oh || 10) + dy)); h.style.width = el.w * sc + 'px'; if (el.h) h.style.height = el.h * sc + 'px'; }
        else if (el.t === 'stamp') { el.y = sn(oy + dy); h.style.top = (parseFloat(h.style.top) + 0) + 'px'; h.style.transform = 'translateY(' + dy * sc + 'px)'; }
        else if (el.t !== 'stripe') { el.x = sn(ox + dx); el.y = sn(oy + dy); h.style.transform = 'translate(' + (el.x - ox) * sc + 'px,' + (el.y - oy) * sc + 'px)'; }
      };
      h.onpointerup = () => { h.onpointermove = null; if (moved) { dirty(); paint(); refreshProps(); } };
    };
  }
  function refreshProps() { const body = document.getElementById('ebody'), t = T(); drawProps(body, t, t.pages[E.page]); }
  function refreshList() { document.querySelectorAll('[data-el]').forEach(x => x.classList.toggle('on', +x.dataset.el === E.sel)); }
  function onKey(e) {
    if (E && (e.ctrlKey || e.metaKey) && !/INPUT|TEXTAREA/.test(document.activeElement.tagName) && !document.querySelector('#layer .ov')) {
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undoRedo(-1); return; }
      if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); undoRedo(1); return; }
    }
    if (!E || E.tab !== 'print' || E.sel < 0 || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    const t = T(), p = t.pages[E.page], el = (p.els || [])[E.sel]; if (!el) return;
    const d = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] }[e.key];
    if (d) { e.preventDefault(); el.x += d[0]; el.y += d[1]; dirty(); paint(); refreshProps(); }
    if (e.key === 'Delete') { p.els.splice(E.sel, 1); E.sel = -1; dirty(); draw(); }
  }
  function drawProps(body, t, p) {
    const box = body.querySelector('#props'); if (!box) return;
    const el = p.same ? null : p.els[E.sel];
    const labels = SPECIAL.concat(t.fields.map(f => f.label));
    const phChips = '<details class="phd"' + (el ? '' : ' open') + '><summary>ใส่ข้อมูลจากบิล {…}</summary><div class="chips">' + labels.map(l => '<button class="chip sm" data-ph="' + esc(l) + '">' + esc(l) + '</button>').join('') + '</div></details>';
    const bindPh = () => box.querySelectorAll('[data-ph]').forEach(b => b.onclick = () => {
      const ph = '{' + b.dataset.ph + '}', e = p.els[E.sel];
      if (e && (e.t === 'text' || e.t === 'stamp')) {
        const ta = box.querySelector('textarea[data-k=text]'), v = e.text || '';
        if (ta && document.activeElement === ta || (ta && ta.dataset.cur)) { const i = +(ta.dataset.cur || ta.selectionStart); e.text = v.slice(0, i) + ph + v.slice(i); }
        else e.text = v + (v && !/\s$/.test(v) ? ' ' : '') + ph;
      } else { p.els.push({ t: 'text', x: 6, y: 40, w: 60, text: ph, size: 9 }); E.sel = p.els.length - 1; }
      dirty(); drawPrint(document.getElementById('ebody'), t);
    });
    if (!el) { box.innerHTML = '<h4>คุณสมบัติ</h4><div class="hint">แตะชิ้นบนบิล หรือเลือกจาก "ชิ้นในแผ่น" ทางซ้ายเพื่อแก้</div>' + (p.same ? '' : '<div class="hint" style="margin-top:8px">แตะข้อมูลด้านล่าง = เพิ่มข้อความใหม่</div>' + phChips) + '<div class="hint" style="margin-top:10px">รูปแบบข้อมูลในข้อความ: {หัวข้อ|รูปแบบ}<br>' + FMTS.filter(Boolean).map(f => '<span class="mono">|' + f + '</span>').join(' ') + '<br>เช่น {เบอร์โทร|ปิดกลาง} → 081-xxx-5678</div>'; bindPh(); return; }
    const num = (k, label, step, min, max) => '<div class="f"><label>' + label + '</label><input type="number" data-k="' + k + '" step="' + (step || 0.5) + '"' + (min != null ? ' min="' + min + '"' : '') + (max != null ? ' max="' + max + '"' : '') + ' value="' + (el[k] == null ? '' : el[k]) + '"></div>';
    const trChips = lb => '<div class="f"><label>' + lb + '</label><div class="chips">' + [0, 90, 180, 270].map(d => '<button class="chip sm' + ((+el.tr || 0) === d ? ' on' : '') + '" data-tr="' + d + '">' + (d ? '↻ ' + d + '°' : 'แนวปกติ') + '</button>').join('') + '</div></div>';
    const chk = (k, label, def) => '<label class="chip sm"><input type="checkbox" data-c="' + k + '"' + ((el[k] == null ? def : el[k]) ? ' checked' : '') + '> ' + label + '</label>';
    const col = (k, label, def) => '<div class="f"><label>' + label + '</label><input type="color" data-k="' + k + '" value="' + esc(el[k] || def) + '"></div>';
    const rng = (k, label, min, max, step, def, unit) => '<div class="f"><label>' + label + ' <b id="rv_' + k + '">' + (el[k] == null ? def : el[k]) + (unit || '') + '</b></label><input type="range" data-r="' + k + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + (el[k] == null ? def : el[k]) + '"></div>';
    let h = '<h4>ชิ้นที่เลือก: ' + ELN[el.t] + '</h4>';
    { const mm = mainMiss(t, el); if (mm.length) h += '<div class="mwarn">⚠ ช่องนี้ส่งจากแอปหลักไม่ได้: <b>' + esc(mm.join(', ')) + '</b><br>ปริ้นจากแอปหลักจะเว้นว่าง (ปริ้นจากแอปบิลแสดงปกติ)</div>'; }
    if (el.t === 'text') h += '<div class="f"><label>ข้อความ (Enter = ขึ้นบรรทัด)</label><textarea data-k="text" rows="4">' + esc(el.text) + '</textarea></div>' + phChips + '<div class="grid2">' + num('size', 'ขนาดอักษร (pt)', 0.5, 4, 40) + '<div></div></div>' + rng('lh', 'ระยะห่างระหว่างบรรทัด', 0.9, 2.5, 0.05, 1.35, ' เท่า') +
      '<div class="f"><label>ถ้าข้อความยาวเกิน</label><select data-k="fit"><option value="">ย่อตัวอักษรให้พอดีบรรทัด (แนะนำ)</option><option value="wrap"' + (el.fit === 'wrap' ? ' selected' : '') + '>ขึ้นบรรทัดใหม่ (ดันลงล่าง)</option><option value="cut"' + (el.fit === 'cut' ? ' selected' : '') + '>ตัดท้ายเป็น …</option></select></div>' +
      '<div class="f"><label>ตัวอักษรในกล่อง</label><div class="chips">' + chk('bold', 'ตัวหนา') + chk('border', 'กรอบ') + ['l', 'c', 'r'].map(a => '<button class="chip sm' + ((el.align || 'l') === a ? ' on' : '') + '" data-al="' + a + '">' + { l: '⫷ ซ้าย', c: '☰ กลาง', r: '⫸ ขวา' }[a] + '</button>').join('') + '</div></div>' +
      trChips('หมุนข้อความ') +
      '<div class="grid2">' + col('color', 'สีตัวอักษร', '#111111') + '<div class="f"><label>สีพื้น</label><input type="color" data-k="bg" value="' + esc(el.bg || '#ffffff') + '"> <button class="btn sm" data-nobg="1">ไม่มี</button></div></div>' +
      '<div class="f"><label>บทบาท</label><select data-k="role"><option value="">ทั่วไป</option><option value="title"' + (el.role === 'title' ? ' selected' : '') + '>หัวเรื่อง (แผ่นที่ "เหมือนแผ่นนี้" เปลี่ยนข้อความได้)</option><option value="head"' + (el.role === 'head' ? ' selected' : '') + '>หัวบิล</option></select></div>' +
      '<div class="chips" style="margin-bottom:8px">' + chk('hideEmpty', 'ซ่อนบรรทัดที่ข้อมูลว่าง (เช่น ไม่มีรหัส)') + (t.fields.some(f => f.type === 'model' && String(el.text || '').indexOf('{' + f.label) >= 0) || /\{ยี่ห้อ\}\s*\{รุ่น\}/.test(el.text || '') ? chk('mshort', 'ย่อชื่อรุ่น (i13 · R.5i · S.A54 5G)') : '') + '</div>';
    if (el.t === 'image') h += '<button class="btn sm" id="rimg">เปลี่ยนรูป</button>';
    if (el.t === 'fimage') h += '<div class="f"><label>รูปจากหัวข้อ</label><select data-k="field">' + t.fields.filter(f => f.type === 'image' || f.type === 'signature').map(f => '<option' + (el.field === f.label ? ' selected' : '') + '>' + esc(f.label) + '</option>').join('') + '</select></div>' + num('idx', 'รูปที่ (เริ่ม 0)', 1, 0, 7) +
      '<div class="grid2"><div class="f"><label>การวางรูป</label><select data-k="fit"><option value="">ทั้งรูปอยู่ในกรอบ</option><option value="cover"' + (el.fit === 'cover' ? ' selected' : '') + '>เต็มกรอบ (ตัดขอบเกิน)</option></select></div>' +
      '<div class="f"><label>หมุนรูป</label><select data-k="rot"><option value="">ไม่หมุน</option><option value="auto"' + (el.rot === 'auto' ? ' selected' : '') + '>ให้ตรงแนวกรอบ</option></select></div></div>' +
      '<div class="chips" style="margin-bottom:8px">' + chk('border', 'เส้นกรอบรูป') + '</div>';
    if (el.t === 'stripe') {
      const opts = ['@แบบบิล', '@เลขบิล', '@คิว'].concat(t.fields.filter(f => f.type === 'select' || f.type === 'multi' || f.type === 'text' || f.type === 'model').map(f => f.label));
      h += '<div class="f"><label>ตำแหน่ง</label><div class="chips">' + [['r', 'ขอบขวา'], ['l', 'ขอบซ้าย'], ['t', 'ขอบบน']].map(s => '<button class="chip sm' + ((el.side || 'r') === s[0] ? ' on' : '') + '" data-side="' + s[0] + '">' + s[1] + '</button>').join('') + '</div></div>' +
        rng('thick', 'ความหนาแถบ', 3, 25, 0.5, 8, ' มม.') + '<div class="chips" style="margin-bottom:8px">' + chk('label', 'แสดงชื่อในแถบ', true) + '</div>' +
        '<div class="f"><label>ข้อมูลในแถบ (เรียงตามลำดับ)</label>' + (el.parts || []).map((x, i) => '<div class="optrow"><span style="flex:1">' + esc(x === '@แบบบิล' ? 'แบบบิล (สีแม่แบบ)' : x === '@เลขบิล' ? 'เลขบิล (สีสุ่มตามเลข)' : x === '@คิว' ? 'คิวประจำวัน (สีตามเลขคิว)' : x) + '</span><button class="mv" data-pup="' + i + '">▲</button><button class="mv" data-pdel="' + i + '">✕</button></div>').join('') +
        '<select id="padd2"><option value="">+ เพิ่มข้อมูลในแถบ</option>' + opts.filter(o => (el.parts || []).indexOf(o) < 0).map(o => '<option value="' + esc(o) + '">' + esc(o === '@แบบบิล' ? 'แบบบิล' : o === '@เลขบิล' ? 'เลขบิล (สีสุ่มตามเลข)' : o === '@คิว' ? 'คิวประจำวัน (สีตามเลขคิว)' : o) + '</option>').join('') + '</select></div>' +
        '<div class="hint">หลายตัวเลือก = แบ่งเป็นหลายช่อง (สูงสุด 3) · สีของแต่ละตัวเลือกตั้งที่แท็บฟอร์ม · ค่าที่พิมพ์เองได้สีสุ่มคงที่ตามชื่อ</div>';
    }
    if (el.t === 'stamp') h += '<div class="f"><label>แสดงเมื่อสถานะเป็น</label><div class="chips">' + t.statuses.map(s => '<button class="chip sm' + ((el.status || []).indexOf(s.name) >= 0 ? ' on' : '') + '" data-sst="' + esc(s.name) + '">' + esc(s.name) + '</button>').join('') + '</div></div>' +
      '<div class="f"><label>ข้อความ (บรรทัดแรกตัวใหญ่)</label><textarea data-k="text" rows="3">' + esc(el.text) + '</textarea></div>' +
      col('color', 'สีแถบ', '#16a34a') + rng('op', 'ความเข้ม-ใส', 0.1, 1, 0.05, 0.85) + rng('angle', 'มุมเอียง', -60, 60, 1, -28, '°') + rng('size', 'ขนาดอักษร', 8, 30, 0.5, 16, ' pt') + rng('lh', 'ระยะห่างระหว่างบรรทัด', 1, 2.2, 0.05, 1.3, ' เท่า') + rng('y', 'ตำแหน่งแนวตั้ง', 10, 140, 0.5, 72, ' มม.');
    if (el.t === 'table') { const CK = [['n', 'เลขรอบ 1,2,3…'], ['due', 'วันครบกำหนด'], ['', 'ว่าง (เว้นเขียน)'], ['txt', 'ข้อความ']];
      h += '<div class="f"><label>หัวตาราง (ว่าง = ไม่มี)</label><input type="text" data-k="title" value="' + esc(el.title || '') + '"></div>' +
        '<div class="grid2">' + num('rows', 'จำนวนแถว', 1, 1, 40) + num('size', 'ขนาดตัวอักษร (pt)', 0.5, 5, 20) + '</div>' +
        '<div class="chips" style="margin-bottom:8px">' + chk('head', 'แถวหัวคอลัมน์', true) + '</div>' +
        '<div class="f"><label>คอลัมน์ (หัวคอลัมน์ · ความกว้างเป็นส่วน · เนื้อหา)</label>' + (el.cols || []).map((c, i) => '<div class="tcol"><input type="text" data-tc="' + i + '" data-tk="h" value="' + esc(c.h || '') + '" placeholder="หัวคอลัมน์"><input type="number" data-tc="' + i + '" data-tk="w" min="0.5" step="0.5" value="' + (c.w || 1) + '" title="ความกว้าง (ส่วน)"><select data-tc="' + i + '" data-tk="k" style="grid-column:1/3;grid-row:2">' + CK.map(o => '<option value="' + o[0] + '"' + ((c.k || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select><button class="mv" data-tcm="' + i + '" data-d="-1" title="เลื่อนซ้าย">◀</button><button class="mv" data-tcm="' + i + '" data-d="1" title="เลื่อนขวา">▶</button><button class="mv" data-tcx="' + i + '" title="ลบคอลัมน์" style="color:#dc2626">✕</button>' + (c.k === 'txt' ? '<input type="text" data-tc="' + i + '" data-tk="v" value="' + esc(c.v || '') + '" placeholder="เช่น {ยอดจำนำ} ใช้ {รอบ} = เลขรอบ" style="grid-column:1/-1">' : '') + '</div>').join('') +
        '<button class="btn sm" id="tcadd">+ เพิ่มคอลัมน์</button></div>';
      if ((el.cols || []).some(c => c.k === 'due')) h += '<div class="grid2"><div class="f"><label>วันครบกำหนด นับจากหัวข้อ</label><select data-k="field">' + t.fields.filter(f => f.type === 'date').map(f => '<option' + ((el.field || 'วันที่') === f.label ? ' selected' : '') + '>' + esc(f.label) + '</option>').join('') + '</select></div>' + num('step', 'บวกทีละ (วัน)', 1, 1, 365) + '</div>';
      h += col('color', 'สีเส้น/ตัวอักษร', '#111111') + '<div class="hint">ความสูงแถว = ความสูงกรอบ ÷ จำนวนแถว (ลากมุมกรอบเพื่อขยาย) · วันครบกำหนดคิดตอนปริ้น ไม่บันทึก</div>'; }
    if (el.t === 'duetbl') h += '<div class="f"><label>นับจากวันที่ในหัวข้อ</label><select data-k="field">' + t.fields.filter(f => f.type === 'date').map(f => '<option' + ((el.field || 'วันที่') === f.label ? ' selected' : '') + '>' + esc(f.label) + '</option>').join('') + '</select></div>' +
      '<div class="grid2">' + num('step', 'บวกทีละ (วัน)', 1, 1, 365) + num('cols', 'จำนวนคอลัมน์', 1, 1, 4) + num('size', 'ขนาดตัวอักษร (pt)', 0.5, 5, 20) + '<div class="f"><label>คำนำหน้า</label><input type="text" data-k="label" value="' + esc(el.label || 'รอบที่') + '"></div></div>' +
      '<div class="f"><label>หัวตาราง (ว่าง = ไม่มี)</label><input type="text" data-k="title" value="' + esc(el.title || '') + '"></div>' + col('color', 'สี', '#111111') +
      '<div class="hint">จำนวนรอบเพิ่มเองตามความสูงกรอบ (ลากขยายได้) · ใช้แสดงอย่างเดียว ไม่บันทึก · ปริ้นจากแอปหลักก็คำนวณจากวันที่ได้</div>';
    if (el.t === 'fpattern') h += '<div class="f"><label>รหัสจากหัวข้อ</label><select data-k="field">' + t.fields.filter(f => f.type === 'passcode').map(f => '<option' + (el.field === f.label ? ' selected' : '') + '>' + esc(f.label) + '</option>').join('') + '</select></div>' + col('color', 'สีเส้น', '#111111') + '<div class="chips" style="margin-bottom:8px">' + chk('border', 'กรอบ', true) + chk('hideEmpty', 'ซ่อนเมื่อไม่มีรหัส', true) + '</div><div class="f"><label>คำนำหน้ารหัสตัวเลข/ตัวอักษร</label><input type="text" data-k="pre" value="' + esc(el.pre == null ? 'รหัส : ' : el.pre) + '"></div><div class="hint">รหัสตัวเลข/ตัวอักษร = พิมพ์เป็นข้อความ · ไม่มีรหัสและไม่ติ้กซ่อน = จุดว่าง 9 จุด ให้ลูกค้าวาดเอง</div>';
    if (el.t === 'line' || el.t === 'box') h += col('color', 'สีเส้น', '#111111') + '<div class="f"><label>แบบเส้น</label><div class="chips">' + [['', '━ ทึบ'], ['dash', '╍ ประ'], ['dot', '┈ จุดไข่ปลา']].map(d => '<button class="chip sm' + ((el.dash || '') === d[0] ? ' on' : '') + '" data-dash="' + d[0] + '">' + d[1] + '</button>').join('') + '</div></div>' + num('bw', 'ความหนาเส้น (มม.)', 0.05, 0.1, 3) + (el.t === 'box' ? '<div class="f"><label>สีพื้น</label><input type="color" data-k="bg" value="' + esc(el.bg || '#ffffff') + '"> <button class="btn sm" data-nobg="1">ไม่มี</button></div>' : '');
    if (el.t !== 'stripe' && el.t !== 'stamp') h += '<div class="f"><label>จัดตำแหน่งบนกระดาษ</label><div class="algn">' +
      [['l', '⇤', 'ชิดซ้าย'], ['c', '↔', 'กลาง'], ['r', '⇥', 'ชิดขวา'], ['fw', '⟷', 'เต็มกว้าง'], ['t', '⤒', 'ชิดบน'], ['m', '↕', 'กลางตั้ง'], ['b', '⤓', 'ชิดล่าง'], ['ct', '✛', 'กลางหน้า']].map(a => '<button class="ab" data-pos="' + a[0] + '" title="' + a[2] + '"><b>' + a[1] + '</b>' + a[2] + '</button>').join('') + '</div><div class="hint">เว้นขอบ 6 มม. และหลบแถบสีให้เอง</div></div>';
    if (el.t !== 'stripe' && el.t !== 'stamp') h += '<div class="grid2">' + num('x', 'X (มม.)') + num('y', 'Y (มม.)') + num('w', 'กว้าง (มม.)') + (el.t === 'line' ? '<div></div>' : num('h', el.t === 'text' ? 'สูง (ว่าง = อัตโนมัติ)' : 'สูง (มม.)')) + '</div>';
    { const cf = t.fields.filter(f => f.type === 'calc'); if (cf.length && el.t !== 'stripe') h += '<div class="f"><label>แสดงเมื่อจ่ายครบ (ช่องคำนวณ = 0)</label><select data-k="ifPaid"><option value="">ไม่ใช้</option>' + cf.map(f => '<option' + (el.ifPaid === f.label ? ' selected' : '') + '>' + esc(f.label) + '</option>').join('') + '</select><div class="hint">เช่น แถบคาด "จ่ายแล้ว" เมื่อค้างจ่าย = 0 (มัดจำเท่าค่าซ่อม)</div></div>'; }
    if (el.t !== 'stamp' && el.t !== 'stripe') h += '<div class="f"><label>แสดงเมื่อหัวข้อนี้มีค่า</label><select data-k="ifField"><option value="">แสดงเสมอ</option>' + t.fields.map(f => '<option' + (el.ifField === f.label ? ' selected' : '') + '>' + esc(f.label) + '</option>').join('') + '</select><div class="hint">เช่น ช่องติ้ก หรือรหัสหน้าจอ (ไม่มีรหัส = ไม่แสดง)</div></div>';
    if (el.t !== 'stamp' && el.t !== 'stripe') h += rng('op', 'ความเข้ม-ใส', 0.1, 1, 0.05, 1);
    const dest = t.pages.filter(q => q !== p && !q.same);
    if (dest.length) h += '<div class="f" style="margin-top:8px"><label>คัดลอกชิ้นนี้ไปแผ่นอื่น (ตำแหน่ง/รูปแบบเดียวกัน)</label><div class="chips">' + dest.map(q => '<button class="chip sm" data-cpto="' + q.id + '">→ ' + esc(q.name) + '</button>').join('') + (dest.length > 1 ? '<button class="chip sm" data-cpto="*">→ ทุกแผ่น</button>' : '') + '</div></div>';
    if (['box', 'table', 'duetbl', 'fpattern', 'image', 'fimage'].indexOf(el.t) >= 0) h += trChips('หมุน');   // ข้อความมีปุ่มหมุนในส่วนตัวอักษรแล้ว
    h += '<div class="row" style="margin-top:8px"><button class="btn sm" id="edup">ทำซ้ำ</button><button class="btn sm" id="eup">ไว้ข้างหน้า</button><button class="btn sm r" id="edel">ลบชิ้นนี้</button></div>';
    box.innerHTML = h;
    const upd = () => { dirty(); paint(); };
    box.querySelectorAll('[data-k]').forEach(x => x.oninput = () => { const k = x.dataset.k; let v = x.value; if (x.type === 'number') v = v === '' ? (k === 'h' ? undefined : 0) : +v; if ((k === 'role' || k === 'ifField' || k === 'ifPaid' || k === 'fit') && !v) v = undefined; el[k] = v; upd(); if (k === 'text') refreshListText(); });
    box.querySelectorAll('[data-c]').forEach(x => x.onchange = () => { el[x.dataset.c] = x.checked; upd(); });
    box.querySelectorAll('[data-r]').forEach(x => x.oninput = () => { const k = x.dataset.r; el[k] = +x.value; const lb = box.querySelector('#rv_' + k); if (lb) lb.textContent = x.value + ({ thick: ' มม.', angle: '°', size: ' pt', y: ' มม.', lh: ' เท่า' }[k] || ''); upd(); });
    bindPh();
    const ta = box.querySelector('textarea[data-k=text]'); if (ta) ['keyup', 'click', 'blur'].forEach(ev => ta.addEventListener(ev, () => { ta.dataset.cur = ta.selectionStart; }));
    box.querySelectorAll('[data-pos]').forEach(x => x.onclick = () => {
      const A = area(p, t), bd = (E.bounds || [])[E.sel] || {}, w = el.w || bd.w || 10, hh = el.h || bd.h || 10, k = x.dataset.pos, r2 = v => Math.round(v * 2) / 2;
      if (k === 'l') el.x = A.l; if (k === 'r') el.x = r2(A.r - w); if (k === 'c' || k === 'ct') el.x = r2((A.l + A.r - w) / 2);
      if (k === 'fw') { el.x = A.l; el.w = r2(A.r - A.l); }
      if (k === 't') el.y = A.t; if (k === 'b') el.y = r2(A.b - hh); if (k === 'm' || k === 'ct') el.y = r2((A.t + A.b - hh) / 2);
      dirty(); paint(); refreshProps();
    });
    box.querySelectorAll('[data-cpto]').forEach(x => x.onclick = () => {
      const to = x.dataset.cpto === '*' ? dest : dest.filter(q => q.id === x.dataset.cpto);
      to.forEach(q => { q.els = q.els || []; const same = q.els.findIndex(e => JSON.stringify(e) === JSON.stringify(el)); if (same < 0) q.els.push(clone(el)); });
      dirty(); drawPrint(document.getElementById('ebody'), t); toast('คัดลอกไป ' + to.map(q => q.name).join(', ') + ' แล้ว');
    });
    box.querySelectorAll('[data-tc]').forEach(x => x.oninput = () => { const c = el.cols[+x.dataset.tc], k = x.dataset.tk; c[k] = k === 'w' ? (+x.value || 1) : x.value; upd(); if (k === 'k') refreshProps(); });
    box.querySelectorAll('[data-tcx]').forEach(x => x.onclick = () => { el.cols.splice(+x.dataset.tcx, 1); upd(); refreshProps(); });
    box.querySelectorAll('[data-tcm]').forEach(x => x.onclick = () => { const i = +x.dataset.tcm, j = i + +x.dataset.d; if (j < 0 || j >= el.cols.length) return; const [c] = el.cols.splice(i, 1); el.cols.splice(j, 0, c); upd(); refreshProps(); });
    const tca = box.querySelector('#tcadd'); if (tca) tca.onclick = () => { (el.cols = el.cols || []).push({ h: 'คอลัมน์', w: 1, k: '' }); upd(); refreshProps(); };
    box.querySelectorAll('[data-dash]').forEach(x => x.onclick = () => { if (x.dataset.dash) el.dash = x.dataset.dash; else delete el.dash; upd(); refreshProps(); });
    box.querySelectorAll('[data-al]').forEach(x => x.onclick = () => { el.align = x.dataset.al; upd(); refreshProps(); });
    // หมุนข้อความ: กรอบต้องมีความสูง · สลับแนวตั้ง↔แนวนอน = สลับกว้าง/สูงของกรอบ (ข้อความยังพอดีกรอบเดิม)
    box.querySelectorAll('[data-tr]').forEach(x => x.onclick = () => { const n = +x.dataset.tr, o = +el.tr || 0; if (!el.h) el.h = Math.max(4, Math.round((el.size || 9) * 0.3528 * 1.5 * 10) / 10); if ((n % 180 !== 0) !== (o % 180 !== 0)) { const w0 = el.w || 10; el.w = el.h; el.h = w0; } if (n) el.tr = n; else delete el.tr; upd(); refreshProps(); });
    box.querySelectorAll('[data-nobg]').forEach(x => x.onclick = () => { delete el.bg; upd(); refreshProps(); });
    box.querySelectorAll('[data-side]').forEach(x => x.onclick = () => { el.side = x.dataset.side; upd(); refreshProps(); });
    box.querySelectorAll('[data-sst]').forEach(x => x.onclick = () => { el.status = el.status || []; const i = el.status.indexOf(x.dataset.sst); i >= 0 ? el.status.splice(i, 1) : el.status.push(x.dataset.sst); if (el.status.length) { E.pvst = el.status[0]; const s = document.getElementById('pvst'); if (s) s.value = E.pvst === t.statuses[0].name ? '' : E.pvst; } upd(); refreshProps(); });
    box.querySelectorAll('[data-pup]').forEach(x => x.onclick = () => { const i = +x.dataset.pup; if (i > 0) { const [a] = el.parts.splice(i, 1); el.parts.splice(i - 1, 0, a); upd(); refreshProps(); } });
    box.querySelectorAll('[data-pdel]').forEach(x => x.onclick = () => { el.parts.splice(+x.dataset.pdel, 1); upd(); refreshProps(); });
    const pa = box.querySelector('#padd2'); if (pa) pa.onchange = () => { if (pa.value) { el.parts = (el.parts || []).concat([pa.value]); upd(); refreshProps(); } };
    const ri = box.querySelector('#rimg'); if (ri) ri.onclick = () => { E.replaceImg = true; document.getElementById('pimg').click(); };
    box.querySelector('#edel').onclick = () => { p.els.splice(E.sel, 1); E.sel = -1; dirty(); drawPrint(document.getElementById('ebody'), t); };
    box.querySelector('#edup').onclick = () => { const c = clone(el); c.x = (c.x || 0) + 3; c.y = (c.y || 0) + 3; p.els.push(c); E.sel = p.els.length - 1; dirty(); drawPrint(document.getElementById('ebody'), t); };
    box.querySelector('#eup').onclick = () => { const [a] = p.els.splice(E.sel, 1); p.els.push(a); E.sel = p.els.length - 1; dirty(); drawPrint(document.getElementById('ebody'), t); };
  }
  function refreshListText() { const t = T(), p = t.pages[E.page], x = document.querySelector('[data-el="' + E.sel + '"] span:last-child'), el = p.els[E.sel]; if (x && el) x.textContent = el.text || ''; }

  // ---------- ส่งแอปหลัก ----------
  // สต็อก: จับคู่หัวข้อให้อัตโนมัติจากชนิด/ชื่อหัวข้อ (ช่องที่ตั้งไว้แล้วไม่ทับ)
  function stockAutoMap(t, s) {
    s.map = s.map || {}; const F = t.fields, find = fn => F.find(fn), L = f => '{' + f.label + '}', set = (k, v) => { if (v && !s.map[k]) s.map[k] = v; };
    const md = find(f => f.type === 'model'), dt = find(f => f.type === 'date'), im = find(f => f.type === 'imei' || /imei/i.test(f.label));
    if (md) { set('ยี่ห้อ', '{' + md.label + '|ยี่ห้อ}'); set('รุ่น', '{' + md.label + '|รุ่น}'); }
    else { const b = find(f => /ยี่ห้อ/.test(f.label)), m = find(f => /รุ่น/.test(f.label)); if (b) set('ยี่ห้อ', L(b)); if (m) set('รุ่น', L(m)); }
    if (dt) set('วันที่รับเครื่อง', L(dt)); if (im) set('IMEI', L(im));
    const sp = find(f => /สเปค|สเปก|ความจำ|ROM|RAM/i.test(f.label)); if (sp) set('สเปค', L(sp));
    const buy = find(f => (f.type === 'money' || f.type === 'number') && /ซื้อ/.test(f.label)) || find(f => f.type === 'money'); if (buy) set('ราคารับซื้อ', L(buy));
    const pr = find(f => (f.type === 'money' || f.type === 'number') && /ขาย|ตั้ง/.test(f.label)); if (pr) set('ราคาตั้งขาย', L(pr));
    const nt = F.filter(f => /ตำหนิ|หมายเหตุ/.test(f.label)); if (nt.length) set('หมายเหตุ', nt.map(L).join(' '));
  }
  function drawSync(body, t) {
    t.sync = t.sync || { to: 'none', when: 'issue', map: {} }; const s = t.sync; s.map = s.map || {};
    const keys = SYNC_KEYS[s.to] || [], imgF = t.fields.filter(f => f.type === 'image').map(f => f.label);
    body.innerHTML = '<div class="panel" style="max-width:760px"><h4>ส่งข้อมูลไปแอปหลัก (ช่วงทดลอง บันทึกสองที่)</h4>' +
      '<div class="f"><label>ส่งไปที่</label><div class="chips">' + [['none', 'ไม่ส่ง'], ['pawn', 'จำนำ (แท็บ สัญญา + ลูกค้า + เหตุการณ์)'], ['repair', 'ซ่อม (แท็บ ประวัติซ่อม)'], ['stock', 'สต็อกเครื่อง (บิลรับซื้อ)'], ['member', 'ชีทสมาชิก (ไม่ส่งเลขบัตร/รูปบัตร)']].map(x => '<button class="chip sm' + (s.to === x[0] ? ' on' : '') + '" data-to="' + x[0] + '">' + x[1] + '</button>').join('') + '</div></div>' +
      (s.to === 'none' ? '' : '<div class="f"><label>ส่งเมื่อ</label><div class="chips">' + [['issue', 'ตอนออกบิล'], ['done', 'ตอนบิลจบงาน']].map(x => '<button class="chip sm' + (s.when === x[0] ? ' on' : '') + '" data-when="' + x[0] + '">' + x[1] + '</button>').join('') + '</div></div>' +
        (s.to === 'repair' ? '<div class="f"><label>ผลซ่อมตามสถานะ (ส่งแอปหลักทันทีที่บิลถึงสถานะนี้ ครั้งเดียวต่อบิล)</label>' + t.statuses.map(x => '<div class="optrow"><span style="flex:1">' + esc(x.name) + '</span><select data-res="' + esc(x.name) + '"><option value="">ไม่ส่ง</option>' + ['ผ่าน', 'คืน'].map(v => '<option' + ((s.result || {})[x.name] === v ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></div>').join('') + '</div>' : '') +
        '<table style="width:100%;border-collapse:collapse;font-size:13px"><tr><th style="text-align:left;padding:5px">ช่องในแอปหลัก</th><th style="text-align:left;padding:5px">ค่าจากบิล (ใส่ {หัวข้อ} หรือข้อความ)</th></tr>' +
        keys.map(k => '<tr><td style="padding:4px 5px;border-top:1px solid #eee">' + esc(k) + '</td><td style="padding:4px 5px;border-top:1px solid #eee">' +
          (k === 'รูปเครื่อง(ไฟล์)' ? '<select data-map="' + esc(k) + '"><option value="">ไม่ส่งรูป</option>' + imgF.map(l => '<option' + (s.map[k] === l ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>'
            : '<input type="text" data-map="' + esc(k) + '" value="' + esc(s.map[k] || '') + '" style="width:100%;border:1px solid #cfd5df;border-radius:7px;padding:5px 7px"' + (s.map[k] ? '' : ' placeholder="ยังไม่เลือก"') + '>') + '</td></tr>').join('') + '</table>' +
        '<div class="hint" style="margin-top:8px;line-height:1.7">หัวข้อที่มี: ' + t.fields.map(f => '{' + esc(f.label) + '}').join(' ') + ' {เลขบิล} {คิว}<br>' +
        (s.to === 'pawn' ? 'จำนำ: หา/เพิ่มลูกค้าด้วยเลขบัตรหรือชื่อ-นามสกุล แบบเดียวกับแอปหลัก ต่อดอก/ไถ่ยังทำในแอปหลัก' : s.to === 'stock' ? 'สต็อก: เพิ่ม 1 เครื่องต่อบิล (มือ2 · รอเช็ค · รับซื้อมา) อ้างอิง = บิล เลขบิล · หน้าสต็อกจับคู่กับเครื่องเดิมเอง' : 'ซ่อม: ส่ง 1 แถวต่อบิล รูปถูกคัดลอกไปโฟลเดอร์รูปซ่อมเดิม') + ' · บิลเก็บรหัสอ้างอิง (P-/R-) ไว้ ส่งไม่ผ่านกดส่งซ้ำได้ที่บิล</div>') + '</div>';
    body.querySelectorAll('[data-to]').forEach(b => b.onclick = () => { s.to = b.dataset.to; if (s.to === 'repair' && !s.result) s.result = {}; if (s.to === 'stock') stockAutoMap(t, s); dirty(); drawSync(body, t); });
    body.querySelectorAll('[data-when]').forEach(b => b.onclick = () => { s.when = b.dataset.when; dirty(); drawSync(body, t); });
    body.querySelectorAll('[data-res]').forEach(x => x.onchange = () => { s.result = s.result || {}; if (x.value) s.result[x.dataset.res] = x.value; else delete s.result[x.dataset.res]; dirty(); });
    body.querySelectorAll('[data-map]').forEach(x => x.oninput = x.onchange = () => { s.map[x.dataset.map] = x.value; dirty(); });
  }

  window.Editor = { open };
})();
