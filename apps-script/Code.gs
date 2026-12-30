/**
 * JMBill - แอปออกบิล (ฝั่งเก็บข้อมูล)
 * วิธีติดตั้ง ดู README.md ใน repo
 *  1) สร้างโปรเจกต์ Apps Script ใหม่ (script.google.com > โครงการใหม่) ด้วยบัญชี Google ของร้าน
 *  2) วางไฟล์นี้เป็น Code.gs แล้วกดรันฟังก์ชัน setup ครั้งแรก (อนุญาตสิทธิ์)
 *  3) ทำให้ใช้งานได้ > เว็บแอป > ดำเนินการในฐานะ: ฉัน · ผู้ที่มีสิทธิ์เข้าถึง: ทุกคน
 *  4) เอาลิงก์ /exec ไปใส่ใน config.js (API_URL)
 */
const CFG = {
  EDIT_PIN: '',                  // เลิกใช้ (v0.1.54) · รหัสแก้แม่แบบ = ADMIN_PIN ใน Script Properties
  KEY: 'jmbill',                 // ต้องตรงกับ API_KEY ใน config.js
  ROOT_FOLDER: 'บิล JMB',        // โฟลเดอร์หลักใน Drive
  SHEET_NAME: 'บิล JMB',         // ชื่อไฟล์ชีทที่ setup สร้าง
  // ---- แอปหลัก (ส่งข้อมูลคู่ช่วงทดลอง) ----
  PAWN_ID: '1BC2S5cVquCrBsD3yySg672nD-28RaW1eeDYHjFpDvrE',
  REPAIR_ID: '1k0GQvN0iW1-gq7tn2CSs1SKJpVHF8pv6wUYiAdH-zW8',
  ACCOUNT_ID: '1002ekXWG5D7uAYXqFD1w1goTJvRUdlON69Lsv5VMDM0',   // บัญชีร้าน (แท็บ สต็อกเครื่อง) · หลุดจำนำ → ลงสต็อก
  REPAIR_PHOTO_FOLDER_ID: '1IYWfhPTafWirkJRoXwgkAScnoPz_Fen1',
  PRICE_ID: '1ZhSyYLVBMYrJAPubSB81VDJmfpNeMSa7eq_k9v3i5UE',   // ไฟล์ "สรุปถามตอบ" (ราคาซ่อมแนะนำ) · เว้นว่าง = ไม่ดึงราคา
  PRICE_TAB: 'สรุปซ่อม',         // ชื่อแท็บราคาซ่อม (คอลัมน์ ยี่ห้อ, รุ่น, อาการ, ราคาที่ใช้บ่อย/ราคาล่าสุด)
  RECENT_DAYS: 92                // จำนวนวันย้อนหลังที่โหลดตอนเปิดแอป (บิลค้างโหลดทั้งหมดเสมอ)
};
const SCRIPT_VER = 'v0.1.123';   // เลื่อนทุกครั้งที่แก้ไฟล์นี้ (แอปจะเตือนถ้าสคริปต์เก่ากว่าที่แอปต้องการ)
const TZ = 'Asia/Bangkok';
const TAB = { tpl: 'แม่แบบ', log: 'ประวัติสถานะ', num: 'เลขบิล', tlog: 'บันทึกแก้แม่แบบ' };
const FIX = [['_no', 'เลขบิล'], ['_at', 'สร้างเมื่อ'], ['_by', 'ผู้ออกบิล'], ['_st', 'สถานะ'], ['_sat', 'เวลาสถานะ'], ['_done', 'จบงาน'], ['_ref', 'อ้างอิงแอปหลัก']];
const CHUNK = 40000;

/* ---------------- entry ---------------- */
const STATION_ACTS = ['printPoll', 'printDone', 'printImgs', 'printCancel'];   // + คิวปริ้น: รหัส|เวลาส่ง|ผู้ส่ง|เลขบิล|แผ่น|ไฟล์|สถานะ(รอ/กำลังปริ้น/ปริ้นแล้ว/ผิดพลาด/ยกเลิก)|เวลาปริ้น|หมายเหตุ|กดส่ง(ms)|รับงาน
function doGet() { return out_({ ok: true, app: 'JMBill' }); }
function doPost(e) {
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (d.key !== CFG.KEY) throw new Error('รหัสแอปไม่ตรง (API_KEY)');
    if (d.a === 'login') return out_({ ok: true, r: login_(d) });
    if (STATION_ACTS.indexOf(d.a) >= 0) { if (!devId_(d.tok)) throw new Error('NEED_ADMIN'); } else authCheck_(d);   // เครื่องปริ้นกลางใช้แค่รหัสเครื่อง (ไม่ต้องใส่รหัสสมาชิกทุกวัน)
    const fn = API[d.a];
    if (!fn) throw new Error('ไม่รู้จักคำสั่ง ' + d.a);
    return out_({ ok: true, r: fn(d) });
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err) });
  }
}
// ===== รหัสเข้าใช้ 2 ชั้น (ค่าอยู่ใน Script Properties ไม่อยู่ในโค้ด) =====
// ชั้น 1 ADMIN_PIN: แอดมินใส่ให้ครั้งเดียวต่อเครื่อง → dev token (ใช้ได้ตลอด)
// ชั้น 2 MEMBER_PIN + ชื่อสมาชิก (ต้องอยู่ใน MEMBERS คั่นด้วย , หรือเว้นวรรค): สมาชิกใส่เองวันละครั้ง → ses token หมดอายุเที่ยงคืน (เวลาไทย) ผูกกับเครื่องและชื่อ
// ลายเซ็น HMAC ด้วย TOKEN_SECRET (สร้างเองครั้งแรก) + รหัส → เปลี่ยนรหัสชั้นไหน = token ชั้นนั้นทุกเครื่องใช้ไม่ได้ · ลบ TOKEN_SECRET = ทุกเครื่องเริ่มใหม่
function pinKey_(name) {
  const P = PropertiesService.getScriptProperties(), pin = s_(P.getProperty(name));
  if (!pin) throw new Error('ยังไม่ได้ตั้งรหัสเข้าใช้ (Script Properties: ' + name + ')');
  let sec = P.getProperty('TOKEN_SECRET'); if (!sec) { sec = Utilities.getUuid() + Utilities.getUuid(); P.setProperty('TOKEN_SECRET', sec); }
  return { pin: pin, k: sec + '|' + name + '|' + pin };
}
function tokSig_(v, k) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(v, k)).replace(/=+$/, ''); }
function devId_(tok) { const p = String(tok || '').split('.'); return p.length === 2 && p[0].length > 20 && tokSig_('D' + p[0], pinKey_('ADMIN_PIN').k) === p[1] ? p[0] : ''; }
function sesOk_(ses, dev) { const p = String(ses || '').split('.'); return p.length === 3 && +p[0] > Date.now() && tokSig_('S' + p[0] + dev + p[1], pinKey_('MEMBER_PIN').k) === p[2]; }   // ses = หมดอายุ.ชื่อ(base64url).ลายเซ็น
function authCheck_(d) { const dev = devId_(d.tok); if (!dev) throw new Error('NEED_ADMIN'); if (!sesOk_(d.ses, dev)) throw new Error('NEED_MEMBER'); }
function pinTry_(name, pin) {
  const c = CacheService.getScriptCache(), ck = 'fail.' + name, n = +c.get(ck) || 0, K = pinKey_(name);
  if (n >= 10) throw new Error('ใส่รหัสผิดหลายครั้ง รอ 10 นาทีแล้วลองใหม่');
  if (s_(pin) !== K.pin) { c.put(ck, String(n + 1), 600); throw new Error('รหัสไม่ถูกต้อง'); }
  return K.k;
}
function editPin_(pin) { pinTry_('ADMIN_PIN', pin); }   // รหัสเข้าแก้แม่แบบ = รหัสแอดมิน (ผิด 10 ครั้ง/10 นาที = ล็อก)
function login_(d) {
  if (d.step === 'admin') { const k = pinTry_('ADMIN_PIN', d.pin), id = Utilities.getUuid(); return { tok: id + '.' + tokSig_('D' + id, k) }; }
  const dev = devId_(d.tok); if (!dev) throw new Error('NEED_ADMIN');
  const mem = s_(PropertiesService.getScriptProperties().getProperty('MEMBERS')).split(/[,\s]+/).filter(Boolean), name = s_(d.name);
  if (!mem.length) throw new Error('ยังไม่ได้ตั้งรายชื่อสมาชิก (Script Properties: MEMBERS)');
  if (mem.indexOf(name) < 0) throw new Error(name ? 'ไม่มีชื่อ "' + name + '" ในรายชื่อสมาชิก' : 'ใส่ชื่อผู้ใช้');
  const k = pinTry_('MEMBER_PIN', d.pin), day = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), nb = Utilities.base64EncodeWebSafe(Utilities.newBlob(name).getBytes()).replace(/=+$/, '');
  const exp = String(new Date(day + 'T00:00:00+07:00').getTime() + 864e5);   // เที่ยงคืนนี้ เวลาไทย
  return { ses: exp + '.' + nb + '.' + tokSig_('S' + exp + dev + nb, k), name: name };
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------------- setup ---------------- */
function setup() {
  const P = PropertiesService.getScriptProperties();
  let id = P.getProperty('SHEET_ID');
  if (!id) {
    const ss = SpreadsheetApp.create(CFG.SHEET_NAME);
    ss.setSpreadsheetTimeZone(TZ);
    id = ss.getId(); P.setProperty('SHEET_ID', id);
    try { DriveApp.getFileById(id).moveTo(root_()); } catch (e) {}
  }
  const ss = SpreadsheetApp.openById(id);
  tab_(ss, TAB.tpl, ['รหัส', 'ชื่อ', 'แก้ล่าสุด', 'ผู้แก้', 'ข้อมูลแม่แบบ (JSON แบ่งหลายช่อง)']);
  tab_(ss, TAB.log, ['เวลา', 'เลขบิล', 'จากสถานะ', 'เป็นสถานะ', 'ผู้ทำ', 'หมายเหตุ']);
  tab_(ss, TAB.num, ['แบบ+ปีเดือน', 'เลขล่าสุด']);
  tab_(ss, TAB.tlog, ['เวลา', 'รหัส', 'ผู้แก้', 'สรุป']);
  const s1 = ss.getSheetByName('Sheet1') || ss.getSheetByName('ชีต1');
  if (s1 && ss.getSheets().length > 1) ss.deleteSheet(s1);
  Logger.log('ชีท: ' + ss.getUrl());
  return ss.getUrl();
}
function tab_(ss, name, head) {
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
const OPEN = {};
function ss_() {
  if (OPEN.ss) return OPEN.ss;
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('ยังไม่ได้รัน setup ใน Apps Script');
  return (OPEN.ss = SpreadsheetApp.openById(id));
}
function sh_(n) { const s = ss_().getSheetByName(n); if (!s) throw new Error('ไม่พบแท็บ ' + n); return s; }
function root_() { const it = DriveApp.getFoldersByName(CFG.ROOT_FOLDER); return it.hasNext() ? it.next() : DriveApp.createFolder(CFG.ROOT_FOLDER); }
function sub_(parent, name) { const it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
function lock_(fn) { const l = LockService.getScriptLock(); l.waitLock(25000); try { return fn(); } finally { l.releaseLock(); } }
const s_ = v => v == null ? '' : String(v).trim();
function pad_(n, w) { return ('00000000' + n).slice(-w); }
function be_() { const d = new Date(); return { y: +Utilities.formatDate(d, TZ, 'yyyy') + 543, m: Utilities.formatDate(d, TZ, 'MM'), d: Utilities.formatDate(d, TZ, 'dd') }; }

/* ---------------- templates ---------------- */
function tplAll_() {
  const sh = sh_(TAB.tpl), v = sh.getDataRange().getValues(), out = [];
  for (let i = 1; i < v.length; i++) {
    if (!s_(v[i][0])) continue;
    try { out.push(JSON.parse(v[i].slice(4).join(''))); } catch (e) {}
  }
  return out.sort((a, b) => a.code < b.code ? -1 : 1);
}
function tplGet_(code) { const t = tplAll_().filter(x => x.code === code)[0]; if (!t) throw new Error('ไม่พบแม่แบบ ' + code); return t; }
// ช่องรูปบัตรประชาชนของแม่แบบ = ช่องรูปที่ตั้งอ่านบัตร (🪪) หรือชื่อหัวข้อมีคำว่า "บัตร"
function idAbbrs_() { const o = { ID: 1 }; try { tplAll_().forEach(t => (t.fields || []).forEach(f => { if (f.type === 'image' && f.idcard && f.abbr) o[f.abbr] = 1; })); } catch (e) {} return o; }
function idPicField_(t) { return (t.fields || []).find(f => f.type === 'image' && (f.idcard || /บัตร/.test(f.label))) || null; }
// คอลัมน์ "รูปบัตรล่าสุด" ในแท็บลูกค้าของชีทจำนำ (ไม่มี = เพิ่มท้ายตาราง) → เลขคอลัมน์ (เริ่ม 1)
// หาคอลัมน์จากชื่อหัว (ไม่มี = เพิ่มท้ายตาราง) → เลขคอลัมน์ (เริ่ม 1) · ใช้ร่วมกับแอปหลัก ห้ามอิงตำแหน่ง
function evRef_(es) { const h = es.getRange(1, 12); if (s_(h.getValue()) === '') h.setValue('อ้างอิง'); }   // แท็บเหตุการณ์ คอลัมน์ 12 (L) อ้างอิง (ตกลงกับแอปหลัก R32)
function colOf_(sh, name) { const h = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(s_), i = h.indexOf(name); if (i >= 0) return i + 1; const c = h.length + 1; sh.getRange(1, c).setValue(name); return c; }
function custPicCol_(cs) { const h = cs.getRange(1, 1, 1, cs.getLastColumn()).getValues()[0].map(s_), i = h.indexOf('รูปบัตรล่าสุด'); if (i >= 0) return i + 1; const c = h.length + 1; cs.getRange(1, c).setValue('รูปบัตรล่าสุด'); return c; }
function pq_() { let sh = ss_().getSheetByName('คิวปริ้น'); if (!sh) { sh = ss_().insertSheet('คิวปริ้น'); sh.appendRow(['รหัส', 'เวลาส่ง', 'ผู้ส่ง', 'เลขบิล', 'แผ่น', 'ไฟล์', 'สถานะ', 'เวลาปริ้น', 'หมายเหตุ', 'กดส่ง(ms)', 'รับงาน', 'เครื่อง', 'ส่งตรงไวไฟ', 'ค่าปริ้น']); sh.setFrozenRows(1); } else if (sh.getLastColumn() < 14) sh.getRange(1, 10, 1, 5).setValues([['กดส่ง(ms)', 'รับงาน', 'เครื่อง', 'ส่งตรงไวไฟ', 'ค่าปริ้น']]); return sh; }
// ทะเบียนเครื่องปริ้นกลาง (หลายเครื่องได้) ใน Cache: sid → { n ชื่อ, p ลำดับ (1 = ก่อน), t ดึงคิวล่าสุด, b กำลังปริ้น }
function stReg_(reg) { const c = CacheService.getScriptCache(); if (reg) { c.put('st.reg', JSON.stringify(reg), 21600); return reg; } try { return JSON.parse(c.get('st.reg') || '{}'); } catch (e) { return {}; } }
// แท็บคิวปริ้นเก็บแค่ 24 ชม.: แถวเก่ากว่านั้น (ยกเว้น รอ) ลบทิ้ง + ย้ายรูปลงถังขยะ · เช็กทุก 10 นาที
function pqPruneDue_() { return !CacheService.getScriptCache().get('pq.prune'); }
function pqPrune_(sh) {
  const C = CacheService.getScriptCache(); if (C.get('pq.prune')) return 0; C.put('pq.prune', '1', 600);
  const v = sh.getDataRange().getValues(), old = Date.now() - 864e5; let n = 0;
  while (n + 1 < v.length && v[n + 1][1] instanceof Date && v[n + 1][1].getTime() < old && s_(v[n + 1][6]) !== 'รอ') n++;   // แถวเรียงตามเวลาส่ง → ลบเป็นก้อนจากบนสุด
  if (!n) return 0;
  v.slice(1, n + 1).forEach(r => s_(r[5]).split(' ').filter(Boolean).forEach(fid => { try { DriveApp.getFileById(fid).setTrashed(true); } catch (e) {} }));
  sh.deleteRows(2, n); return n;
}
function pqImgs_(ids) { return s_(ids).split(' ').filter(Boolean).map(fid => { try { return 'data:image/jpeg;base64,' + Utilities.base64Encode(DriveApp.getFileById(fid).getBlob().getBytes()); } catch (e) { return ''; } }).filter(Boolean); }
function pqFind_(id) { const sh = pq_(), v = sh.getDataRange().getValues(); for (let i = v.length - 1; i > 0; i--) if (s_(v[i][0]) === s_(id)) return { sh, row: i + 1, v: v[i] }; return null; }
function stSeen_() { const t = +CacheService.getScriptCache().get('st.seen') || 0; return t ? Math.round((Date.now() - t) / 1000) : -1; }   // วินาทีตั้งแต่เครื่องกลางมาดึงคิวล่าสุด (-1 = ไม่เคย)
function billTab_(code) { return 'บิล_' + code; }

/** ทำให้คอลัมน์ในแท็บบิลตรงกับฟอร์ม: เพิ่ม/เปลี่ยนชื่อ/ย้ายตามลำดับ/หัวข้อที่ลบใส่ (เลิกใช้) */
function syncCols_(t) {
  const ss = ss_(); let sh = ss.getSheetByName(billTab_(t.code));
  if (!sh) {
    sh = ss.insertSheet(billTab_(t.code));
    sh.getRange(1, 1, 2, FIX.length).setValues([FIX.map(x => x[1]), FIX.map(x => x[0])]);
    sh.setFrozenRows(2); sh.hideRows(2); sh.getRange(1, 1, 1, FIX.length).setFontWeight('bold');
  }
  const want = FIX.map(x => x[0]).concat(t.fields.map(f => f.id), ['_q'], t.sync && t.sync.to === 'repair' ? ['_est'] : []);   // คิวประจำวัน ต่อท้าย (ไม่เลื่อนคอลัมน์เดิม)
  let ids = sh.getRange(2, 1, 1, sh.getLastColumn()).getValues()[0].map(s_);
  want.forEach(id => { if (ids.indexOf(id) < 0) { const c = sh.getLastColumn() + 1; sh.getRange(2, c).setValue(id); ids.push(id); } });
  // เรียงคอลัมน์ตามลำดับที่ต้องการ (คอลัมน์เลิกใช้ไปอยู่ท้าย)
  const order = want.concat(ids.filter(x => want.indexOf(x) < 0));
  for (let i = 0; i < order.length; i++) {
    const cur = ids.indexOf(order[i]);
    if (cur !== i) { sh.moveColumns(sh.getRange(1, cur + 1, 1, 1), i + 1); ids.splice(cur, 1); ids.splice(i, 0, order[i]); }
  }
  const lab = { _q: 'คิววันนั้น', _est: 'ทุนประเมิน' }; FIX.forEach(x => lab[x[0]] = x[1]); t.fields.forEach(f => lab[f.id] = f.label);
  const old = sh.getRange(1, 1, 1, ids.length).getValues()[0];
  const head = ids.map((id, i) => lab[id] != null ? lab[id] : (String(old[i]).indexOf('(เลิกใช้) ') === 0 ? old[i] : '(เลิกใช้) ' + old[i]));
  sh.getRange(1, 1, 1, ids.length).setValues([head]).setFontWeight('bold');
  t.fields.forEach(f => { if (f.type === 'phone' || f.type === 'text' || f.type === 'imei' || f.type === 'passcode' || f.type === 'model') sh.getRange(3, ids.indexOf(f.id) + 1, Math.max(1, sh.getMaxRows() - 2), 1).setNumberFormat('@'); });
  return sh;
}

/* ---------------- bill rows ---------------- */
function cols_(sh) { const ids = sh.getRange(2, 1, 1, sh.getLastColumn()).getValues()[0].map(s_), m = {}; ids.forEach((x, i) => { if (x) m[x] = i; }); return { ids: ids, m: m }; }
function fileUrl_(id) { return 'https://drive.google.com/file/d/' + id + '/view'; }
function fileIds_(v) { return s_(v).split(/\s+/).map(u => (u.match(/\/d\/([\w-]{20,})/) || [])[1]).filter(Boolean); }
function rowToBill_(t, r, C) {
  const g = id => C.m[id] == null ? '' : r[C.m[id]];
  const at = g('_at'), sat = g('_sat');
  const b = { no: s_(g('_no')), tpl: t.code, at: at instanceof Date ? at.toISOString() : s_(at), by: s_(g('_by')), st: s_(g('_st')),
    sat: sat instanceof Date ? sat.toISOString() : s_(sat), done: s_(g('_done')) === 'จบ', ref: s_(g('_ref')), q: +g('_q') || 0, est: s_(g('_est')) ? 1 : 0, v: {}, img: {} };
  t.fields.forEach(f => {
    const x = g(f.id);
    if (f.type === 'image' || f.type === 'signature') { const ids = fileIds_(x); if (ids.length) b.img[f.id] = ids; }
    else if (x instanceof Date) b.v[f.id] = Utilities.formatDate(x, TZ, 'yyyy-MM-dd');
    else if (x !== '' && x != null) b.v[f.id] = f.type === 'multi' ? s_(x).split(/\s*,\s*/).filter(Boolean) : (typeof x === 'number' ? x : s_(x));
  });
  return b;
}
function findRow_(sh, no) {
  const n = sh.getLastRow() - 2; if (n < 1) return -1;
  const v = sh.getRange(3, 1, n, 1).getValues();
  for (let i = n - 1; i >= 0; i--) if (s_(v[i][0]) === no) return i + 3;
  return -1;
}
function writeBill_(t, sh, b, row) {
  const C = cols_(sh), r = row > 0 ? sh.getRange(row, 1, 1, C.ids.length).getValues()[0] : C.ids.map(() => '');
  const set = (id, val) => { if (C.m[id] != null) r[C.m[id]] = val; };
  set('_no', b.no); set('_at', new Date(b.at)); set('_by', b.by); set('_st', b.st); set('_sat', b.sat ? new Date(b.sat) : '');
  set('_done', b.done ? 'จบ' : ''); set('_ref', b.ref || ''); set('_q', b.q || ''); set('_est', b.est ? 'ใช่' : '');
  t.fields.forEach(f => {
    if (f.type === 'image' || f.type === 'signature') { set(f.id, (b.img[f.id] || []).map(fileUrl_).join('\n')); return; }
    const x = b.v[f.id];
    if (x == null || x === '') { set(f.id, ''); return; }
    if (f.type === 'multi') set(f.id, [].concat(x).join(', '));
    else if (f.type === 'money' || f.type === 'number') set(f.id, Number(String(x).replace(/,/g, '')) || 0);
    else set(f.id, String(x));
  });
  if (row > 0) sh.getRange(row, 1, 1, r.length).setValues([r]);
  else { sh.appendRow(r); row = sh.getLastRow(); }
  sh.getRange(row, C.m._at + 1).setNumberFormat('dd/mm/yyyy hh:mm');
  if (C.m._sat != null) sh.getRange(row, C.m._sat + 1).setNumberFormat('dd/mm/yyyy hh:mm');
  return row;
}
// เลขคิวประจำวัน แยกตามแบบบิล (เริ่ม 1 ใหม่ทุกวัน) · แท็บเลขบิล แถว ['Q'+รหัสแบบ, เลขล่าสุด, ปปดดวว]
function qDay_() { const k = be_(); return String(k.y).slice(-2) + k.m + k.d; }
function nextQ_(code) {
  const sh = sh_(TAB.num), key = 'Q' + code, day = qDay_(), v = sh.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (s_(v[i][0]) === key) { const n = s_(v[i][2]) === day ? (Number(v[i][1]) || 0) + 1 : 1; sh.getRange(i + 1, 2, 1, 2).setValues([[n, day]]); return { q: n, qd: day }; }
  sh.appendRow([key, 1, day]); sh.getRange(sh.getLastRow(), 1, 1, 3).setNumberFormat('@');
  return { q: 1, qd: day };
}
function nextNo_(code) {
  const sh = sh_(TAB.num), k = be_(), key = code + String(k.y).slice(-2) + k.m, v = sh.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (s_(v[i][0]) === key) { const n = (Number(v[i][1]) || 0) + 1; sh.getRange(i + 1, 2).setValue(n); return 'JMB' + key.slice(0, code.length) + key.slice(code.length) + '-' + pad_(n, 3); }
  sh.appendRow([key, 1]); sh.getRange(sh.getLastRow(), 1).setNumberFormat('@');
  return 'JMB' + key + '-001';
}

/* ---------------- images ---------------- */
function saveImages_(t, b, incoming, f) {
  // incoming: [{id} (ไฟล์เดิม) | {data:'data:image/...'}]
  const list = [], k = be_(), stamp = String(k.y).slice(-2) + k.m + k.d;
  let folder = null;
  (incoming || []).slice(0, Math.max(1, Number(f.max) || 4)).forEach(x => {
    if (x && x.id) {   // รูปเดิม · รูปบัตรเก่าของลูกค้า (ใช้รูปเก่า) ในบิลจำนำ = ทำสำเนาเป็นไฟล์ของบิลนี้ (นับ 24 ชม. ใหม่ตามบิลนี้)
      if (f.idcard && t.sync && t.sync.to === 'pawn') { try { const src = DriveApp.getFileById(x.id); if (src.getName().indexOf(b.no + '_') !== 0) { if (!folder) folder = sub_(sub_(sub_(root_(), 'รูป'), t.code + '-' + t.name), k.y + '-' + k.m); list.push(src.makeCopy(b.no + '_' + (f.abbr || 'ID') + (list.length + 1) + '_' + stamp + '.' + (/png$/i.test(src.getName()) ? 'png' : 'jpg'), folder).getId()); return; } } catch (e) {} }
      list.push(x.id); return;
    }
    if (!x || !x.data) return;
    const m = String(x.data).match(/^data:([^;]+);base64,(.*)$/); if (!m) return;
    const bytes = Utilities.base64Decode(m[2]);
    if (bytes.length > 8e6) throw new Error('รูปใหญ่เกินไป');
    if (!folder) folder = sub_(sub_(sub_(root_(), 'รูป'), t.code + '-' + t.name), k.y + '-' + k.m);
    const ext = m[1].indexOf('png') >= 0 ? 'png' : 'jpg';
    const name = b.no + '_' + (f.abbr || (f.type === 'signature' ? 'SG' : 'IMG')) + (list.length + 1) + '_' + stamp + '.' + ext;
    const file = folder.createFile(Utilities.newBlob(bytes, m[1], name));
    list.push(file.getId());
  });
  if (list.length) b.img[f.id] = list; else delete b.img[f.id];
}

/* ---------------- status log ---------------- */
function logStatus_(no, from, to, by, note) {
  const sh = sh_(TAB.log); sh.appendRow([new Date(), no, from, to, by, note || '']);
  sh.getRange(sh.getLastRow(), 1).setNumberFormat('dd/mm/yyyy hh:mm');
}
function logsFor_(nos) {
  const sh = sh_(TAB.log), n = sh.getLastRow() - 1, out = {}; if (n < 1 || !nos.length) return out;
  const want = {}; nos.forEach(x => want[x] = 1);
  const add = r => (out[s_(r[1])] = out[s_(r[1])] || []).push({ at: r[0] instanceof Date ? r[0].toISOString() : s_(r[0]), from: s_(r[2]), to: s_(r[3]), by: s_(r[4]), note: s_(r[5]) });
  if (nos.length <= 3) {   // บิลเดียว (เปลี่ยนสถานะ/แก้/ลบ): ค้นเฉพาะเลขบิลในคอลัมน์ B ไม่ต้องอ่านทั้งแท็บ
    SpreadsheetApp.flush(); const rows = []; nos.forEach(no => sh.getRange(2, 2, n, 1).createTextFinder(no).matchEntireCell(true).findAll().forEach(c => rows.push(c.getRow())));
    if (!rows.length) return out; const lo = Math.min.apply(null, rows), hi = Math.max.apply(null, rows);
    sh.getRange(lo, 1, hi - lo + 1, 6).getValues().forEach(r => { if (want[s_(r[1])]) add(r); });   // อ่านครั้งเดียวเฉพาะช่วงแถวของบิลนั้น
    return out;
  }
  sh.getRange(2, 1, n, 6).getValues().forEach(r => {
    const no = s_(r[1]); if (!want[no]) return;
    (out[no] = out[no] || []).push({ at: r[0] instanceof Date ? r[0].toISOString() : s_(r[0]), from: s_(r[2]), to: s_(r[3]), by: s_(r[4]), note: s_(r[5]) });
  });
  return out;
}

// กรอบอ่านบัตรประชาชน เก็บใน ScriptProperties ID_ZONES = { id|name|bd|exp|addr: { z:[ซ้าย,บน,กว้าง,สูง] สัดส่วนของบัตร, on:0|1 } } · ไม่มี = แอปใช้ค่าเริ่มต้น
function zoneClean_(z) {
  const o = {}; ['id', 'name', 'bd', 'exp', 'addr'].forEach(k => {
    const c = z && z[k], a = c && c.z; if (!Array.isArray(a) || a.length !== 4) return; const n = a.map(Number);
    if (n.some(x => !isFinite(x) || x < -0.05 || x > 1.05) || n[2] < 0.04 || n[3] < 0.03) return; o[k] = { z: n, on: c.on ? 1 : 0 };
  }); return o.id && o.name ? o : null;
}
function zones_() { try { return zoneClean_(JSON.parse(PropertiesService.getScriptProperties().getProperty('ID_ZONES') || 'null')); } catch (e) { return null; } }
/* ---------------- API ---------------- */
const API = {
  init: d => {
    const tpls = tplAll_(), since = Date.now() - CFG.RECENT_DAYS * 864e5, bills = [];
    tpls.forEach(t => {
      const sh = ss_().getSheetByName(billTab_(t.code)); if (!sh || sh.getLastRow() < 3) return;
      const C = cols_(sh), v = sh.getRange(3, 1, sh.getLastRow() - 2, C.ids.length).getValues();
      v.forEach(r => { if (!s_(r[0])) return; const b = rowToBill_(t, r, C); if (!b.done || new Date(b.at).getTime() >= since) bills.push(b); });
    });
    const L = logsFor_(bills.filter(b => !b.done || b.tpl).map(b => b.no));
    bills.forEach(b => b.log = L[b.no] || []);
    memPending_();   // บิลสมาชิกที่ค้างรอส่ง (ชั่วโมงละครั้ง)
    return { tpls: tpls, bills: bills, since: new Date(since).toISOString(), sv: SCRIPT_VER, zones: zones_() };
  },
  bill: d => { // บิลเต็ม 1 ใบ (แอปเก็บบิลในเครื่องแบบตัดเลขบัตร ดึงอันนี้ก่อนแก้/ปริ้น)
    const t = tplGet_(d.tpl), sh = ss_().getSheetByName(billTab_(t.code)); if (!sh) return null; const row = findRow_(sh, s_(d.no)); if (row < 0) return null;
    const b = rowToBill_(t, sh.getRange(row, 1, 1, sh.getLastColumn()).getValues()[0], cols_(sh));
    if (((t.sync && t.sync.to === 'pawn') || idPicField_(t)) && Date.now() - new Date(b.at).getTime() > 864e5) { if (!d.pin) throw new Error('บิลที่มีรูปบัตร เกิน 24 ชม. ต้องใส่รหัสแอดมิน'); editPin_(d.pin); } b.log = logsFor_([b.no])[b.no] || []; return b;
  },
  older: d => { // โหลดบิลเก่ากว่า before ย้อนไปอีก RECENT_DAYS วัน
    const before = new Date(d.before).getTime(), since = before - CFG.RECENT_DAYS * 864e5, bills = [];
    tplAll_().forEach(t => {
      const sh = ss_().getSheetByName(billTab_(t.code)); if (!sh || sh.getLastRow() < 3) return;
      const C = cols_(sh), v = sh.getRange(3, 1, sh.getLastRow() - 2, C.ids.length).getValues();
      v.forEach(r => { if (!s_(r[0])) return; const b = rowToBill_(t, r, C), x = new Date(b.at).getTime(); if (b.done && x < before && x >= since) bills.push(b); });
    });
    const L = logsFor_(bills.map(b => b.no)); bills.forEach(b => b.log = L[b.no] || []);
    return { bills: bills, since: new Date(since).toISOString() };
  },
  reserve: d => lock_(() => ({ no: nextNo_(tplGet_(d.tpl).code) })),   // จองแค่เลขบิล · เลขคิวขอตอนออกบิลจริง (qnext) หรือแจกตอนบันทึก ไม่ให้คิวข้าม
  qnext: d => lock_(() => nextQ_(tplGet_(d.tpl).code)),   // ขอเลขคิวตอนกดออกบิล (ก่อนปริ้น) // จองเลขบิลไว้ก่อน (แอปปริ้นได้ทันที แล้วค่อยส่ง save เบื้องหลัง)
  save: d => lock_(() => { // ออกบิลใหม่ หรือแก้ไขบิล · d.bill.rsv = เลขที่จองไว้ (บิลใหม่)
    const t = tplGet_(d.bill.tpl), sh = syncColsIfNeeded_(t), rsv = !!(d.bill.rsv && d.bill.no), isNew = !d.bill.no || rsv;
    if (rsv) { const r0 = findRow_(sh, d.bill.no); if (r0 > 0) { const ex = rowToBill_(t, sh.getRange(r0, 1, 1, sh.getLastColumn()).getValues()[0], cols_(sh)); ex.log = logsFor_([ex.no])[ex.no] || []; return ex; } } // ส่งซ้ำ (เน็ตหลุดตอนรอผล) = คืนบิลเดิม ไม่เพิ่มแถว
    const b = { no: d.bill.no || nextNo_(t.code), tpl: t.code, by: s_(d.bill.by), v: d.bill.v || {}, img: {} };
    let row = -1, prev = null;
    if (!isNew) { row = findRow_(sh, b.no); if (row < 0) throw new Error('ไม่พบบิล ' + b.no); prev = rowToBill_(t, sh.getRange(row, 1, 1, sh.getLastColumn()).getValues()[0], cols_(sh)); }
    b.at = prev ? prev.at : (rsv && d.bill.at && !isNaN(new Date(d.bill.at)) ? new Date(d.bill.at).toISOString() : new Date().toISOString()); b.by = prev ? prev.by : b.by;
    b.st = prev ? prev.st : (t.statuses[0] || {}).name || ''; b.sat = prev ? prev.sat : b.at; b.done = prev ? prev.done : false; b.ref = prev ? prev.ref : '';
    b.img = prev ? prev.img : {};
    b.q = prev ? prev.q : (+d.bill.q && s_(d.bill.qd) === qDay_() ? +d.bill.q : nextQ_(t.code).q);   // คิวที่ปริ้นไปแล้ว (จองไว้) ใช้ต่อ · ไม่มี/ข้ามวัน = แจกใหม่
    if (prev) Object.keys(b.v).forEach(k => { if (/•/.test(s_(b.v[k])) && prev.v[k] != null && prev.v[k] !== '') b.v[k] = prev.v[k]; });   // กันเลขบัตรแบบตัด (•••1234) ทับเลขเต็มในชีท
    t.fields.forEach(f => { if ((f.type === 'image' || f.type === 'signature') && d.images && d.images[f.id]) saveImages_(t, b, d.images[f.id], f); });
    estSet_(t, b, d.bill.est, estOld_(t, prev));
    writeBill_(t, sh, b, row);
    modelAdd_(t, b);
    if (isNew) logStatus_(b.no, '', b.st, b.by, 'ออกบิล');
    else { logStatus_(b.no, b.st, b.st, s_(d.bill.by), 'แก้ไขบิล'); const u = updMain_(t, b); if (u) logStatus_(b.no, b.st, b.st, s_(d.bill.by), u); if (b._resync && t.sync.to === 'repair' && repResFor_(t, b)) trySync_(t, sh, b); }   // บิลที่ส่งแอปหลักแล้ว: แก้แล้วอัปเดตตาม
    if (isNew && t.sync && t.sync.to !== 'none' && t.sync.when === 'issue') trySync_(t, sh, b);
    else if (!isNew && memDue_(t, b)) { const o = s_(b.ref); memResend_(t, sh, b); if (s_(b.ref) !== o) logStatus_(b.no, b.st, b.st, s_(d.bill.by), 'ชีทสมาชิก: ' + b.ref); }
    b.log = isNew ? [{ at: b.at, from: '', to: b.st, by: b.by, note: 'ออกบิล' }] : (logsFor_([b.no])[b.no] || []);   // บิลใหม่ไม่ต้องอ่านประวัติทั้งแท็บ
    return b;
  }),
  status: d => lock_(() => { // เปลี่ยนสถานะ + กรอกหัวข้อของสถานะนั้น
    const t = tplGet_(d.tpl), sh = syncColsIfNeeded_(t), row = findRow_(sh, d.no);
    if (row < 0) throw new Error('ไม่พบบิล ' + d.no);
    const b = rowToBill_(t, sh.getRange(row, 1, 1, sh.getLastColumn()).getValues()[0], cols_(sh));
    const st = t.statuses.filter(x => x.name === d.st)[0]; if (!st) throw new Error('ไม่พบสถานะ ' + d.st);
    { const eo = estOld_(t, b); Object.keys(d.v || {}).forEach(k => b.v[k] = d.v[k]); estSet_(t, b, d.est, eo); }
    t.fields.forEach(f => { if ((f.type === 'image' || f.type === 'signature') && d.images && d.images[f.id]) saveImages_(t, b, d.images[f.id], f); });
    const from = b.st; b.st = st.name; b.sat = new Date().toISOString(); b.done = !!st.done;
    writeBill_(t, sh, b, row);
    logStatus_(b.no, from, b.st, s_(d.by), s_(d.note));
    { const u = updMain_(t, b); if (u) logStatus_(b.no, b.st, b.st, s_(d.by), u); }
    if (from !== b.st) { const m = pawnEnd_(t, b, s_(d.by)); if (m) logStatus_(b.no, b.st, b.st, s_(d.by), m); }   // จำนำ: ไถ่/หลุด → เหตุการณ์ในแอปหลัก (+ หลุด ลงสต็อก)   // กรอกหัวข้อตอนเปลี่ยนสถานะ (เช่น ราคาจริง) → อัปเดตแอปหลักถ้าส่งไปแล้ว
    if ((!b.ref || (t.sync && t.sync.to === 'repair' && (/ผิดพลาด/.test(b.ref) || b._resync))) && t.sync && t.sync.to !== 'none' && t.sync.when === 'done' && (t.sync.to === 'repair' ? repResFor_(t, b) : b.done)) trySync_(t, sh, b);   // ซ่อม: ยังไม่มีในแอปหลัก (ไม่เคยส่ง/ส่งผิดพลาด/แถวหาย) → เพิ่มแถว   // ซ่อม: ส่งทันทีที่ถึงสถานะที่มีผลซ่อม (ผ่าน/คืน) ไม่ต้องรอลูกค้ารับ
    if (memDue_(t, b)) { const o = s_(b.ref); memResend_(t, sh, b); if (s_(b.ref) !== o) logStatus_(b.no, b.st, b.st, s_(d.by), 'ชีทสมาชิก: ' + b.ref); }   // เซ็นแล้ว/ยกเลิก → อัปเดตในชีทสมาชิก
    b.log = logsFor_([b.no])[b.no] || [];
    return b;
  }),
  billDel: d => lock_(() => { // ลบบิลที่ออกผิด: ไม่ลบแถว (ตรวจย้อนหลังได้) เปลี่ยนสถานะเป็น ลบแล้ว + เขียนหมายเหตุในแอปหลักถ้าส่งไปแล้ว
    const t = tplGet_(d.tpl), sh = syncColsIfNeeded_(t), row = findRow_(sh, d.no), why = s_(d.why), by = s_(d.by);
    if (row < 0) throw new Error('ไม่พบบิล ' + d.no); if (!why) throw new Error('ใส่เหตุผลที่ลบ');
    const b = rowToBill_(t, sh.getRange(row, 1, 1, sh.getLastColumn()).getValues()[0], cols_(sh));
    if (b.st !== DEL_ST) {
      const from = b.st; b.st = DEL_ST; b.sat = new Date().toISOString(); b.done = true;
      writeBill_(t, sh, b, row); logStatus_(b.no, from, b.st, by, 'ออกบิลผิด: ' + why);
      if (memDue_(t, b)) { memResend_(t, sh, b); logStatus_(b.no, b.st, b.st, by, 'ชีทสมาชิก: ' + b.ref); }
      const m = delMain_(t, b, 'ลบ ออกบิลผิด: ' + why + ' โดย ' + by + ' (แอปบิล ' + Utilities.formatDate(new Date(), TZ, 'dd/MM/yy HH:mm') + ')');
      if (m) logStatus_(b.no, b.st, b.st, by, m);
    }
    b.log = logsFor_([b.no])[b.no] || []; return b;
  }),
  resync: d => lock_(() => {
    const t = tplGet_(d.tpl), sh = ss_().getSheetByName(billTab_(t.code)), row = findRow_(sh, d.no);
    const b = rowToBill_(t, sh.getRange(row, 1, 1, sh.getLastColumn()).getValues()[0], cols_(sh));
    if (b.ref && b.ref.indexOf('ผิดพลาด') < 0 && b.ref.indexOf(MEM_WAIT) < 0) return b;
    trySync_(t, sh, b, true); b.log = logsFor_([b.no])[b.no] || []; return b;
  }),
  tplSave: d => lock_(() => {
    editPin_(d.pin);   // แก้แม่แบบต้องใช้รหัสแอดมิน (ADMIN_PIN)
    const t = d.tpl; if (!/^[A-Z]$/.test(t.code || '')) throw new Error('ตัวอักษรแบบบิลต้องเป็น A-Z ตัวเดียว');
    t.updated = new Date().toISOString();
    const sh = sh_(TAB.tpl), v = sh.getDataRange().getValues(), json = JSON.stringify(t), parts = [];
    for (let i = 0; i < json.length; i += CHUNK) parts.push(json.slice(i, i + CHUNK));
    let row = -1; for (let i = 1; i < v.length; i++) if (s_(v[i][0]) === t.code) row = i + 1;
    if (row < 0) { sh.appendRow([t.code]); row = sh.getLastRow(); }
    sh.getRange(row, 5, 1, Math.max(1, sh.getLastColumn() - 4)).clearContent();
    sh.getRange(row, 1, 1, 4 + parts.length).setValues([[t.code, t.name, new Date(), s_(d.by)].concat(parts)]);
    const sh2 = syncCols_(t), ren = d.ren || {}, olds = Object.keys(ren).filter(k => ren[k] && ren[k] !== k);
    if (olds.length && sh2.getLastRow() > 2) { // เปลี่ยนชื่อสถานะ → บิลเดิมในแท็บเปลี่ยนตาม
      const C = cols_(sh2), c = C.m['_st'];
      if (c != null) { const rg = sh2.getRange(3, c + 1, sh2.getLastRow() - 2, 1), vv = rg.getValues(); let n = 0; vv.forEach(r => { if (ren[s_(r[0])]) { r[0] = ren[s_(r[0])]; n++; } }); if (n) rg.setValues(vv); }
    }
    const lg = sh_(TAB.tlog); lg.appendRow([new Date(), t.code, s_(d.by), (s_(d.note) || ('หัวข้อ ' + t.fields.length + ' · แผ่น ' + t.pages.length)) + (olds.length ? ' · เปลี่ยนชื่อสถานะ ' + olds.map(k => k + ' → ' + ren[k]).join(', ') : '')]);
    CacheService.getScriptCache().remove('cols_' + t.code);
    return t;
  }),
  tplDel: d => lock_(() => {
    editPin_(d.pin);   // แก้แม่แบบต้องใช้รหัสแอดมิน (ADMIN_PIN)
    const sh = sh_(TAB.tpl), v = sh.getDataRange().getValues();
    for (let i = v.length - 1; i >= 1; i--) if (s_(v[i][0]) === d.code) sh.deleteRow(i + 1);
    sh_(TAB.tlog).appendRow([new Date(), d.code, s_(d.by), 'ลบแม่แบบ (ข้อมูลบิลในแท็บยังอยู่)']);
    return true;
  }),
  bmList: d => bmList_(s_(d.ver)),   // ปุ่มยี่ห้อ-รุ่นจากฐานกลาง (ไฟล์ ฐานยี่ห้อรุ่น จาโมบาย ของแอปหลัก) · none = ยังไม่มีไฟล์ → ใช้ models แบบเดิม
  models: d => { // รายการยี่ห้อ/รุ่นจากแอปหลัก (แท็บ รุ่น + ประวัติซ่อม นับจำนวนครั้ง) [[ยี่ห้อ, รุ่น, ครั้ง]]
    const c = CacheService.getScriptCache(), hit = !d.force && c.get('models'); if (hit) return JSON.parse(hit);
    const cnt = {}, add = (b, m, n) => { b = s_(b).toUpperCase(); m = s_(m).toUpperCase(); if (!b || !m) return; const k = b + '|' + m; cnt[k] = (cnt[k] || 0) + n; };
    try {
      const ss = SpreadsheetApp.openById(CFG.REPAIR_ID), mv = ss.getSheetByName('รุ่น').getDataRange().getValues();
      for (let i = 1; i < mv.length; i++) add(mv[i][0], mv[i][1], 0);
      const rs = ss.getSheetByName('ประวัติซ่อม'), H = hm_(rs.getRange(1, 1, 1, rs.getLastColumn()).getValues()[0]);
      if (H['ยี่ห้อ'] != null && rs.getLastRow() > 1) rs.getRange(2, 1, rs.getLastRow() - 1, rs.getLastColumn()).getValues().forEach(r => add(r[H['ยี่ห้อ']], r[H['รุ่น']], 1));
    } catch (e) {}
    const out = Object.keys(cnt).map(k => { const i = k.indexOf('|'); return [k.slice(0, i), k.slice(i + 1), cnt[k]]; });
    try { c.put('models', JSON.stringify(out), 21600); } catch (e) {}
    return out;
  },
  prices: d => { const p = prices0_(d); try { const k = costHub_(!!d.force); if (k) { p['~c'] = k.c; p['~s'] = k.s; } } catch (e) {} return p; },   // ทุนจากแท็บ ทุนกลาง (อ่านไม่ได้ = ทุนจากสรุปซ่อมเดิม)
  pricesOld: d => { // ราคาซ่อมแนะนำ { คีย์รุ่น: { อาการ: ราคา } } ราคา = ราคาที่ใช้บ่อย (ไม่มี = ราคาล่าสุด)
    if (!CFG.PRICE_ID) return {};
    const c = CacheService.getScriptCache(), hit = !d.force && c.get('prices2'); if (hit) return JSON.parse(hit);
    const ss = SpreadsheetApp.openById(CFG.PRICE_ID);
    const sh = ss.getSheetByName(CFG.PRICE_TAB);
    if (!sh) throw new Error('ไม่พบแท็บ ' + CFG.PRICE_TAB + ' ในไฟล์ราคาซ่อม');
    if (sh.getLastRow() < 2) return {};
    const v = sh.getDataRange().getValues(), H = hm_(v[0]), out = {};
    const need = ['ยี่ห้อ', 'รุ่น', 'อาการ']; need.forEach(k => { if (H[k] == null) throw new Error('แท็บราคาซ่อมไม่มีคอลัมน์ ' + k); });
    const num = x => Number(String(x).replace(/,/g, '')) || 0;
    for (let i = 1; i < v.length; i++) {
      const r = v[i], k = mkey_(r[H['ยี่ห้อ']], r[H['รุ่น']]), sy = s_(r[H['อาการ']]);
      const p = (H['ราคาที่ใช้บ่อย'] != null && num(r[H['ราคาที่ใช้บ่อย']])) || (H['ราคาล่าสุด'] != null && num(r[H['ราคาล่าสุด']])) || (H['ราคา'] != null && num(r[H['ราคา']])) || 0;
      if (k && sy && p) (out[k] = out[k] || {})[sy] = p;
      const co = (H['ทุนที่ใช้บ่อย'] != null && num(r[H['ทุนที่ใช้บ่อย']])) || (H['ทุนล่าสุด'] != null && num(r[H['ทุนล่าสุด']])) || (H['ทุน'] != null && num(r[H['ทุน']])) || 0;   // ทุนอะไหล่แนะนำ (ชีทสรุปซ่อมของแอปถามตอบ)
      if (k && sy && co) { const C = out['~c'] = out['~c'] || {}; (C[k] = C[k] || {})[sy] = co; }
    }
    try { c.put('prices2', JSON.stringify(out), 21600); } catch (e) {}
    return out;
  },
  symStats: d => symStats_(),
  cust: d => { // ค้นลูกค้าจำนำเดิมด้วยเลขบัตรประชาชน (แท็บ ลูกค้า ของไฟล์จำนำแอปหลัก) · ไม่พบ = null
    const idc = s_(d.idc).replace(/\D/g, ''); if (idc.length !== 13) return null;
    const cs = SpreadsheetApp.openById(CFG.PAWN_ID).getSheetByName('ลูกค้า'), v = cs.getDataRange().getValues(), K = hm_(v[0]);
    for (let i = v.length - 1; i > 0; i--) if (s_(v[i][K['เลขบัตรประชาชน']]).replace(/\D/g, '') === idc) return { cid: s_(v[i][K['รหัสลูกค้า']]), name: s_(v[i][K['ชื่อ']]), sur: s_(v[i][K['นามสกุล']]), tel: s_(v[i][K['เบอร์โทร']]) };
    return null;
  },
  // บันทึกข้อมูลลูกค้าจากป๊อปอัพอ่านบัตร → แท็บลูกค้า ชีทจำนำ (ใช้ร่วมกับแอปหลัก)
  // หาด้วยเลขบัตร → รหัสลูกค้า (d.cid) · เจอ = อัปเดตเบอร์ (ถ้าต่าง) และชื่อ/นามสกุลเมื่อ d.upd · ไม่เจอ = เพิ่มลูกค้าใหม่ C-xxxxxx
  custSave: d => lock_(() => {
    const idc = s_(d.idc).replace(/\D/g, ''), name = s_(d.name), sur = s_(d.sur), tel = s_(d.tel);
    if (!name) throw new Error('ไม่มีชื่อลูกค้า');
    const cs = SpreadsheetApp.openById(CFG.PAWN_ID).getSheetByName('ลูกค้า'), v = cs.getDataRange().getValues(), K = hm_(v[0]);
    let row = 0;
    if (idc.length === 13) for (let i = v.length - 1; i > 0; i--) if (s_(v[i][K['เลขบัตรประชาชน']]).replace(/\D/g, '') === idc) { row = i; break; }
    if (!row && s_(d.cid)) for (let i = v.length - 1; i > 0; i--) if (s_(v[i][K['รหัสลูกค้า']]) === s_(d.cid)) { row = i; break; }
    let cid, isNew = false;
    if (row) {
      cid = s_(v[row][K['รหัสลูกค้า']]); const R = row + 1;
      if (tel.replace(/\D/g, '').length >= 9 && K['เบอร์โทร'] != null && tel.replace(/\D/g, '') !== s_(v[row][K['เบอร์โทร']]).replace(/\D/g, '')) cs.getRange(R, K['เบอร์โทร'] + 1).setNumberFormat('@').setValue(tel);
      if (d.upd) { cs.getRange(R, K['ชื่อ'] + 1).setValue(name); cs.getRange(R, K['นามสกุล'] + 1).setValue(sur); }
      if (idc.length === 13 && !s_(v[row][K['เลขบัตรประชาชน']])) cs.getRange(R, K['เลขบัตรประชาชน'] + 1).setNumberFormat('@').setValue(idc);
    } else {
      cid = 'C-' + pad_(maxNum_(cs, K['รหัสลูกค้า']) + 1, 6); isNew = true;
      const nr = []; Object.keys(K).forEach(k => nr[K[k]] = '');
      nr[K['รหัสลูกค้า']] = cid; nr[K['เลขบัตรประชาชน']] = idc; nr[K['ชื่อ']] = name; nr[K['นามสกุล']] = sur; if (K['เบอร์โทร'] != null) nr[K['เบอร์โทร']] = tel;
      cs.appendRow(nr); const lr = cs.getLastRow(); cs.getRange(lr, K['เลขบัตรประชาชน'] + 1).setNumberFormat('@').setValue(idc); if (K['เบอร์โทร'] != null) cs.getRange(lr, K['เบอร์โทร'] + 1).setNumberFormat('@').setValue(tel);
    }
    try { CacheService.getScriptCache().remove('pref3.n'); } catch (e) {}
    return { cid, isNew };
  }),
  pawnRef: d => pawnRef_(!!d.force), // ลูกค้าจำนำ + ราคาแนะนำต่อรุ่น (แบบย่อ ให้แอปค้นชื่อ/เลขบัตรในเครื่อง)
  custGet: d => { // ข้อมูลเต็มของลูกค้า 1 คนตามรหัสลูกค้า (ตอนจิ้มชื่อจากรายการ) · ไม่พบ = null
    const cid = s_(d.cid); if (!cid) return null;
    const cs = SpreadsheetApp.openById(CFG.PAWN_ID).getSheetByName('ลูกค้า'), v = cs.getDataRange().getValues(), K = hm_(v[0]);
    for (let i = v.length - 1; i > 0; i--) if (s_(v[i][K['รหัสลูกค้า']]) === cid) return { cid: cid, name: s_(v[i][K['ชื่อ']]), sur: s_(v[i][K['นามสกุล']]), tel: s_(v[i][K['เบอร์โทร']]), idc: s_(v[i][K['เลขบัตรประชาชน']]).replace(/\D/g, '') };
    return null;
  },
  custPic: d => { // รูปบัตรล่าสุดของลูกค้า (คอลัมน์ รูปบัตรล่าสุด แท็บลูกค้า) ค้นด้วยเลขบัตร ไม่มีเลขบัตร = ชื่อ+นามสกุล · ไม่พบ = null
    const idc = s_(d.idc).replace(/\D/g, ''), nm = s_(d.name), sr = s_(d.sur); if (idc.length !== 13 && !nm) return null;
    const cs = SpreadsheetApp.openById(CFG.PAWN_ID).getSheetByName('ลูกค้า'), v = cs.getDataRange().getValues(), K = hm_(v[0]), pc = v[0].map(s_).indexOf('รูปบัตรล่าสุด');
    for (let i = v.length - 1; i > 0; i--) {
      const r = v[i], hit = idc.length === 13 ? s_(r[K['เลขบัตรประชาชน']]).replace(/\D/g, '') === idc : s_(r[K['ชื่อ']]) === nm && s_(r[K['นามสกุล']]) === sr;
      if (!hit) continue;
      const id = pc >= 0 ? fileIds_(r[pc])[0] : ''; let fn = ''; if (id) { try { const f = DriveApp.getFileById(id); if (f.isTrashed()) return { cid: s_(r[K['รหัสลูกค้า']]), pic: '' }; fn = f.getName(); } catch (e) { return { cid: s_(r[K['รหัสลูกค้า']]), pic: '' }; } }
      const m = /^(\S+?)_[A-Z]+\d*_(\d{2})(\d{2})(\d{2})/.exec(fn) || [];   // ชื่อไฟล์ เลขบิล_ID1_ปปดดวว
      if (id && d.pin) editPin_(d.pin);   // ใช้รูปบัตรเก่า ต้องใส่รหัสแอดมิน: ไม่มีรหัส = บอกแค่ว่ามีรูป (ไม่ส่งรหัสไฟล์)
      return { cid: s_(r[K['รหัสลูกค้า']]), name: s_(r[K['ชื่อ']]), sur: s_(r[K['นามสกุล']]), has: !!id, pic: id && d.pin ? id : '', bill: m[1] || '', date: m[2] ? (+m[4]) + '/' + (+m[3]) + '/' + m[2] : '' };
    }
    return null;
  },
  zoneSave: d => {   // กรอบอ่านบัตร (แอดมินตั้งจากแอป) ใช้ทุกเครื่อง
    editPin_(d.pin); const z = zoneClean_(d.z); if (!z) throw new Error('ข้อมูลกรอบไม่ถูกต้อง');
    PropertiesService.getScriptProperties().setProperty('ID_ZONES', JSON.stringify(z)); return z;
  },
  checkPin: d => { editPin_(d.pin); return true; },
  // ลบรูปบัตรในบิลจำนำ (แม่แบบที่ส่งไปแอปจำนำ) ที่ออกบิลเกิน d.days วัน (ค่าเริ่ม 365) · ลบแค่รูป (ย้ายลงถังขยะ Drive กู้ได้ 30 วัน) ข้อมูลอื่นเก็บเหมือนเดิม
  // ไม่ลบรูปที่เป็น "รูปบัตรล่าสุด" ของลูกค้า · d.dry = นับอย่างเดียว · ทำทีละไม่เกิน 300 รูปต่อครั้ง (กดซ้ำได้)
  cleanIdPics: d => lock_(() => {
    editPin_(d.pin);
    const days = Math.max(30, Number(d.days) || 365), cut = Date.now() - days * 864e5, keep = {}, MAX = 300;
    try { const cs = SpreadsheetApp.openById(CFG.PAWN_ID).getSheetByName('ลูกค้า'), h = cs.getRange(1, 1, 1, cs.getLastColumn()).getValues()[0].map(s_), ci = h.indexOf('รูปบัตรล่าสุด');
      if (ci >= 0 && cs.getLastRow() > 1) cs.getRange(2, ci + 1, cs.getLastRow() - 1, 1).getValues().forEach(r => fileIds_(r[0]).forEach(id => keep[id] = 1)); } catch (e) {}
    let found = 0, done = 0, kept = 0; const tag = '(ลบรูปบัตร ' + Utilities.formatDate(new Date(), TZ, 'dd/MM/') + String(be_().y).slice(-2) + ')';
    tplAll_().filter(t => t.sync && t.sync.to === 'pawn').forEach(t => {
      const f = idPicField_(t), sh = ss_().getSheetByName(billTab_(t.code)); if (!f || !sh || sh.getLastRow() < 3) return;
      const C = cols_(sh), ca = C.m['_at'], cp = C.m[f.id]; if (ca == null || cp == null) return;
      const n = sh.getLastRow() - 2, at = sh.getRange(3, ca + 1, n, 1).getValues(), rg = sh.getRange(3, cp + 1, n, 1), pv = rg.getValues(); let ch = false;
      for (let i = 0; i < n; i++) {
        const x = at[i][0], tm = x instanceof Date ? x.getTime() : new Date(s_(x)).getTime(), ids = fileIds_(pv[i][0]);
        if (!ids.length || !(tm < cut)) continue;
        const del = ids.filter(id => !keep[id]); kept += ids.length - del.length; if (!del.length) continue;
        found += del.length; if (d.dry || done >= MAX) continue;
        del.forEach(id => { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {} done++; });
        const rest = ids.filter(id => keep[id]); pv[i][0] = rest.length ? rest.map(fileUrl_).join(' ') : tag; ch = true;
      }
      if (ch) rg.setValues(pv);
    });
    if (!d.dry && done) sh_(TAB.tlog).appendRow([new Date(), '-', s_(d.by), 'ลบรูปบัตรในบิลจำนำที่เกิน ' + days + ' วัน ' + done + ' รูป']);
    return { found: found, done: done, kept: kept, more: !d.dry && found > done };
  }),
  // ===== เครื่องปริ้นกลาง: มือถือส่งรูปแผ่นบิล (JPEG ที่วาดแล้ว) เข้าคิว → คอมที่ร้านเปิดหน้า ?station ดึงไปปริ้นเอง =====
  // แท็บ คิวปริ้น: รหัส | เวลาส่ง | ผู้ส่ง | เลขบิล | แผ่น | ไฟล์ | สถานะ (รอ/ปริ้นแล้ว/ผิดพลาด) | เวลาปริ้น | หมายเหตุ · รูปอยู่ใน Drive บิล JMB/คิวปริ้น ปริ้นแล้วย้ายลงถังขยะ
  printQ: d => {   // ไม่ต้องล็อก: สร้างไฟล์แล้วต่อท้ายแถวเดียว (appendRow ทำทีเดียวจบ)
    const po = d.po && typeof d.po === 'object' ? JSON.stringify(d.po).slice(0, 3000) : '';   // ค่าปริ้นจากเมนูปริ้นไฟล์ (กระดาษ/ประเภท/คุณภาพ/เครื่องที่เลือก)
    const imgs = (d.imgs || []).slice(0, po ? 20 : 8); if (!imgs.length) throw new Error('ไม่มีแผ่นที่จะปริ้น');
    const fo = sub_(root_(), 'คิวปริ้น'), id = 'Q' + Date.now().toString(36).toUpperCase(), ids = imgs.map((u, i) => fo.createFile(Utilities.newBlob(Utilities.base64Decode(String(u).split(',')[1]), 'image/jpeg', id + '_' + (i + 1) + '.jpg')).getId());
    pq_().appendRow([id, new Date(), s_(d.by), s_(d.bno), s_(d.names), ids.join(' '), 'รอ', '', '', +d.t0 || '', '', '', s_(d.lid), po]);   // คอลัมน์ 14 = ค่าปริ้น (JSON) · คอลัมน์ 13 = รหัสงานที่ลองส่งตรงไวไฟแล้ว (เครื่องกลางใช้กันปริ้นซ้ำ)
    return { id, seen: stSeen_() };
  },
  printSt: d => { const reg = stReg_(), now = Date.now(), C = CacheService.getScriptCache(), cap = k => { try { return JSON.parse(C.get('st.caps.' + k) || '[]'); } catch (e) { return []; } }; return { seen: stSeen_(), st: Object.keys(reg).filter(k => now - reg[k].t < 30000).map(k => ({ sid: k, n: reg[k].n, p: reg[k].p, b: !!reg[k].b, off: !!reg[k].off, lan: reg[k].lan || '', port: reg[k].port || 0, lk: reg[k].lk || '', caps: d.caps ? cap(k) : undefined })).sort((a, b) => a.p - b.p) }; },   // caps = เครื่องปริ้น+กระดาษ/ประเภทของแต่ละเครื่องกลาง (เมนูปริ้นไฟล์ขอ d.caps)   // lan/port/lk = ส่งตรงผ่านไวไฟ (ต้องล็อกอินแล้วถึงเห็น)   // สถานะเครื่องปริ้นกลาง (ไอคอนบนหัวแอป)
  printStat: d => { const r = pqFind_(d.id); return r ? { st: s_(r.v[6]), note: s_(r.v[8]), seen: stSeen_(), sn: s_(r.v[11]) } : null; },
  printImgs: d => { const r = pqFind_(d.id); return r ? pqImgs_(r.v[5]) : []; },   // รูปของงานเก่า (เก็บ 24 ชม.)
  printCancel: d => lock_(() => { const r = pqFind_(d.id), ok = r && (s_(r.v[6]) === 'รอ' || (d.force && s_(r.v[6]) === 'กำลังปริ้น')); if (!ok) return r ? s_(r.v[6]) : '';   // force = เครื่องกลางกดยกเลิกงานที่ค้าง กำลังปริ้น
    if (d.force) { r.sh.getRange(r.row, 7, 1, 3).setValues([['ยกเลิก', new Date(), s_(d.why) || 'ยกเลิกที่เครื่องปริ้นกลาง']]); return 'ยกเลิก'; }
    r.sh.getRange(r.row, 7, 1, 3).setValues([['ยกเลิก', new Date(), s_(d.why) || 'มือถือยกเลิก (ไม่พบเครื่องปริ้นกลาง)']]); s_(r.v[5]).split(' ').filter(Boolean).forEach(fid => { try { DriveApp.getFileById(fid).setTrashed(true); } catch (e) {} }); return 'ยกเลิก'; }),
  // หลายเครื่อง: งานไปที่เครื่องลำดับดีสุดที่ว่างอยู่ (ออนไลน์ใน 10 วิ ไม่ได้กำลังปริ้น) · เครื่องนั้นไม่ว่าง/ไม่มารับใน 6 วิ → เครื่องถัดไปรับแทน (ไม่ติดคิว)
  // ไม่มีงานรอ = ไม่ล็อก (ไม่ให้บันทึกบิลต้องรอคิว) · มีงาน = ล็อกแค่ตอนจองงาน แล้วโหลดรูปจาก Drive นอกล็อก
  printPoll: d => {
    const now = Date.now(), sid = s_(d.sid) || 'web', reg = stReg_(); CacheService.getScriptCache().put('st.seen', String(now), 21600);
    Object.keys(reg).forEach(k => { if (now - reg[k].t > 120000) delete reg[k]; });
    const me = reg[sid] = { n: s_(d.name) || sid, p: +d.pri || 9, t: now, b: false, lan: s_(d.lan).slice(0, 200), port: +d.port || 0, lk: s_(d.lk).slice(0, 40) };
    const live = k => now - reg[k].t < 10000 && d.take !== false, better = Object.keys(reg).some(k => k !== sid && live(k) && !reg[k].b && !reg[k].off && (reg[k].p < me.p || (reg[k].p === me.p && k < sid)));
    me.off = d.take === false;
    if (Array.isArray(d.caps)) try { CacheService.getScriptCache().put('st.caps.' + sid, JSON.stringify(d.caps).slice(0, 90000), 21600); } catch (e) {}   // เครื่องกลางส่งรายชื่อเครื่องปริ้น+ตัวเลือกกระดาษมาเป็นระยะ
    const forMe = r => { const o = s_(r[13]); if (!o) return true; try { const t = JSON.parse(o).sid; return !t || t === sid || !reg[t] || now - reg[t].t > 30000; } catch (e) { return true; } };   // งานปริ้นไฟล์ระบุเครื่องกลาง (เครื่องนั้นปิดอยู่ = เครื่องอื่นรับแทน)
    const sh = pq_(), iso = x => x instanceof Date ? x.toISOString() : s_(x), stuck = r => s_(r[6]) === 'กำลังปริ้น' && r[10] instanceof Date && now - r[10].getTime() > 120000;
    let v = sh.getDataRange().getValues(), job = null;
    const want = d.take !== false && v.some((r, i) => i > 0 && s_(r[6]) === 'รอ' && forMe(r));
    if (want || v.some((r, i) => i > 0 && stuck(r)) || pqPruneDue_()) lock_(() => {
      pqPrune_(sh); v = sh.getDataRange().getValues();   // อ่านใหม่ในล็อก (เครื่องอื่นอาจจองไปแล้ว)
      for (let i = 1; i < v.length; i++) if (stuck(v[i])) {   // ค้าง กำลังปริ้น เกิน 2 นาที → ยกเลิกเอง
        v[i][6] = 'ยกเลิก'; v[i][8] = 'ค้างเกิน 2 นาที ยกเลิกอัตโนมัติ'; sh.getRange(i + 1, 7, 1, 3).setValues([['ยกเลิก', new Date(), v[i][8]]]);
      }
      for (let i = 1; i < v.length && !job && want; i++) if (s_(v[i][6]) === 'รอ' && forMe(v[i])) {   // take:false = ปิดปริ้นอัตโนมัติ ไม่รับงาน
        const age = now - (v[i][1] instanceof Date ? v[i][1].getTime() : now);
        if (better && age < 6000 && s_(v[i][13]).indexOf('"sid":"' + sid + '"') < 0) continue;   // มีเครื่องลำดับดีกว่าว่างอยู่ ให้เครื่องนั้นก่อน
        sh.getRange(i + 1, 7).setValue('กำลังปริ้น'); sh.getRange(i + 1, 11).setValue(new Date()); sh.getRange(i + 1, 12).setValue(me.n); me.b = true;
        v[i][6] = 'กำลังปริ้น'; job = v[i];
      }
      stReg_(reg);
    }); else stReg_(reg);
    const out = job ? [{ id: s_(job[0]), at: iso(job[1]), t0: +job[9] || 0, by: s_(job[2]), bno: s_(job[3]), names: s_(job[4]), lid: s_(job[12]), po: s_(job[13]), imgs: pqImgs_(job[5]) }] : [];
    const done = []; for (let i = v.length - 1; i > 0 && done.length < 15; i--) if (s_(v[i][6]) !== 'รอ' && !out.some(o => o.id === s_(v[i][0]))) done.push({ id: s_(v[i][0]), bno: s_(v[i][3]), by: s_(v[i][2]), names: s_(v[i][4]), st: s_(v[i][6]), at: iso(v[i][1]), t0: +v[i][9] || 0, pick: iso(v[i][10]), pat: iso(v[i][7]), note: s_(v[i][8]), sn: s_(v[i][11]) });
    const stations = Object.keys(reg).filter(k => now - reg[k].t < 30000).map(k => ({ n: reg[k].n, p: reg[k].p, b: !!reg[k].b, off: !!reg[k].off, me: k === sid })).sort((a, b) => a.p - b.p);
    return { jobs: out, done, stations };
  },
  printDone: d => lock_(() => {
    const reg = stReg_(); if (reg[s_(d.sid)]) { reg[s_(d.sid)].b = false; stReg_(reg); }
    const r = pqFind_(d.id); if (!r) return false;
    r.sh.getRange(r.row, 7, 1, 3).setValues([[d.ok ? 'ปริ้นแล้ว' : 'ผิดพลาด', new Date(), s_(d.err)]]);
    return true;
  }),
  files: d => { // รูปบัตร (ชื่อไฟล์ เลขบิล_ID1_…) ที่เก่ากว่า 24 ชม. ต้องใส่รหัสแอดมิน (d.pin) · ไม่มีรหัส = ไม่ส่งรูปนั้น (lock)
    const ab = idAbbrs_(); let pinOk = false;
    return (d.ids || []).slice(0, 12).map(id => {
      try {
        const f = DriveApp.getFileById(id), nm = f.getName(), mm = /^\S+?_([A-Z]+)\d+_\d{6}/.exec(nm);
        if (mm && ab[mm[1]] && Date.now() - f.getDateCreated().getTime() > 864e5) { if (!d.pin) return { id: id, lock: 1 }; if (!pinOk) { editPin_(d.pin); pinOk = true; } }
        const b = f.getBlob(); return { id: id, data: 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) };
      } catch (e) { if (/รหัส/.test(String(e.message))) throw e; return { id: id, error: String(e) }; }
    });
  }
};
function syncColsIfNeeded_(t) {
  const c = CacheService.getScriptCache(), k = 'cols3_' + t.code;   // cols3 = มีคอลัมน์คิว + ทุนประเมิน
  if (c.get(k) === t.updated && ss_().getSheetByName(billTab_(t.code))) return ss_().getSheetByName(billTab_(t.code));
  const sh = syncCols_(t); c.put(k, t.updated || '1', 21600); return sh;
}

/* ---------------- ส่งข้อมูลไปแอปหลัก ---------------- */
// ยี่ห้อ/รุ่นสำหรับส่งแอปหลัก: ถ้าแม่แบบใช้ช่องแบบ "ยี่ห้อ-รุ่น" ช่องเดียว (ไม่มีช่องรุ่นแยก หรือ map ยังเป็น {ยี่ห้อ} {รุ่น}) ให้แยกจากช่องนั้นเอง
function bm_(t, b, v) {
  let br = v('ยี่ห้อ'), md = v('รุ่น'); const mf = t.fields.filter(f => f.type === 'model')[0];
  if (mf && (!md || br.indexOf(' ') > 0)) { const p = splitModel_(b.v[mf.id]); if (p.m) { br = p.b || br; md = p.m; } }
  return { b: br, m: md };
}
// ทุนประเมิน = ทุนที่แอปคิดให้ 50% ของราคา (ยังไม่ใช่ทุนจริง) · แอปรุ่นเก่าไม่ส่ง est มา = คงเดิมถ้าทุนไม่เปลี่ยน
function estSet_(t, b, est, old) {
  const f = t.fields.filter(x => x.type === 'money' && x.sug && x.sug.k === 'c')[0], n = x => Number(String(x == null ? '' : x).replace(/,/g, '')) || 0;
  if (!f) { b.est = 0; return; } const c = n(b.v[f.id]);
  b.est = c > 0 && (est != null ? !!+est : !!(old && old.est && n(old.c) === c)) ? 1 : 0;
}
const estOld_ = (t, b) => { const f = t.fields.filter(x => x.type === 'money' && x.sug && x.sug.k === 'c')[0]; return b && f ? { est: b.est, c: b.v[f.id] } : null; };
function fill_(t, b, tmpl) { // แทน {ชื่อหัวข้อ} ด้วยค่าในบิล
  const byLabel = {}; t.fields.forEach(f => byLabel[f.label] = f);
  return s_(String(tmpl || '').replace(/\{([^{}|]+)(?:\|([^{}]*))?\}/g, (m, k, fmt) => {
    k = k.trim();
    if (k === 'เลขบิล') return b.no; if (k === 'สถานะ') return b.st; if (k === 'ผู้ออกบิล') return b.by;
    const f = byLabel[k]; if (!f) return '';
    const x = b.v[f.id]; if (x == null) return '';
    if (f.type === 'model' && (fmt === 'ยี่ห้อ' || fmt === 'รุ่น')) { const p = splitModel_(x); return fmt === 'ยี่ห้อ' ? p.b : p.m; }
    if (f.type === 'check') return x ? 'ใช่' : '';
    return [].concat(x).join(', ');
  }));
}
// c: [[รหัส, ชื่อ, สกุล, เบอร์, blacklist 0/1, เหตุผล, จำนำ, ไถ่, หลุด, ค้าง, วันล่าสุด yyyymmdd(พ.ศ.), [[ยี่ห้อ, รุ่น, ยอด, วัน]..4 รุ่นล่าสุด], เลขบัตร]]
// p: { คีย์รุ่น: [ราคาแนะนำ, เฉลี่ย, จำนวนครั้ง] } คิดแบบแอปหลัก: 10 ครั้งล่าสุดของรุ่นนั้น ราคาแนะนำ = ยอดที่ซ้ำบ่อยสุด (เท่ากันเอาครั้งล่าสุด)
function pawnRef_(force) {
  const c = CacheService.getScriptCache();
  if (!force) { const n = +c.get('pref3.n') || 0; if (n) { const parts = c.getAll(Array.from({ length: n }, (_, i) => 'pref3.' + i)), s = Array.from({ length: n }, (_, i) => parts['pref3.' + i] || '').join(''); try { if (s) return JSON.parse(s); } catch (e) {} } }
  const ss = SpreadsheetApp.openById(CFG.PAWN_ID), cv = ss.getSheetByName('ลูกค้า').getDataRange().getValues(), K = hm_(cv[0]);
  const pv = ss.getSheetByName('สัญญา').getDataRange().getValues(), H = hm_(pv[0]);
  const ymd = x => { if (!(x instanceof Date)) return 0; const y = x.getFullYear(); return (y < 2400 ? y + 543 : y) * 10000 + (x.getMonth() + 1) * 100 + x.getDate(); };
  const cu = {}, order = [];
  for (let i = 1; i < cv.length; i++) {
    const r = cv[i], id = s_(r[K['รหัสลูกค้า']]); if (!id || cu[id]) continue;
    cu[id] = [id, s_(r[K['ชื่อ']]), s_(r[K['นามสกุล']]), s_(r[K['เบอร์โทร']]), K['Blacklist'] != null && s_(r[K['Blacklist']]) === 'Y' ? 1 : 0, K['เหตุผล Blacklist'] != null ? s_(r[K['เหตุผล Blacklist']]) : '', 0, 0, 0, 0, 0, [], s_(r[K['เลขบัตรประชาชน']]).replace(/\D/g, '').slice(-4)];   // ส่งแค่ 4 หลักท้าย (เครื่องพนักงานไม่เก็บเลขเต็ม)
    order.push(id);
  }
  const rows = [];
  for (let i = 1; i < pv.length; i++) {
    const r = pv[i], b = s_(r[H['ยี่ห้อ']]).toUpperCase(), m = s_(r[H['รุ่น']]).toUpperCase(), a = Math.round(Number(String(r[H['ยอดตอนรับ']]).replace(/,/g, '')) || 0), dt = ymd(r[H['วันที่รับ']]);
    rows.push({ cid: s_(r[H['รหัสลูกค้า']]), b: b, m: m, a: a, d: dt, st: s_(r[H['สถานะ']]), i: i });
  }
  rows.sort((x, y) => y.d - x.d || y.i - x.i); // ใหม่สุดก่อน
  const pr = {};
  rows.forEach(r => {
    const u = cu[r.cid];
    if (u) {
      u[6]++; if (/^ไถ่/.test(r.st)) u[7]++; else if (/หลุด/.test(r.st)) u[8]++; else if (/สัญญา/.test(r.st)) u[9]++;
      if (!u[10]) u[10] = r.d;
      if (u[11].length < 4 && (r.b || r.m) && !u[11].some(x => x[0] === r.b && x[1] === r.m)) u[11].push([r.b, r.m, r.a, r.d]);
    }
    const k = mkey_(r.b, r.m); if (k && r.a > 0) { const l = pr[k] = pr[k] || []; if (l.length < 10) l.push(r.a); }
  });
  const p = {};
  Object.keys(pr).forEach(k => { const L = pr[k], fq = {}; L.forEach(x => fq[x] = (fq[x] || 0) + 1); const sug = L.reduce((a, x) => fq[x] > fq[a] ? x : a, L[0]); p[k] = [sug, Math.round(L.reduce((a, x) => a + x, 0) / L.length), L.length]; });
  const out = { c: order.map(id => cu[id]).filter(u => u[1] || u[2]), p: p, at: new Date().toISOString() };
  try { const s = JSON.stringify(out), parts = {}; let n = 0; for (let i = 0; i < s.length; i += 90000) parts['pref3.' + n++] = s.slice(i, i + 90000); parts['pref3.n'] = String(n); if (n < 90) c.putAll(parts, 600); } catch (e) {}
  return out;
}
function prices0_(d) { return API.pricesOld(d); }
// ทุนกลาง (ชีทซ่อม แท็บ ทุนกลาง: บิลจริง > ใบราคา > ประวัติ) → { c: {คีย์รุ่น:{อาการ:ทุน}}, s: {คีย์รุ่น:{อาการ:ที่มา}} } · ชีทเปลี่ยน = อ่านใหม่
function costHub_(force) {
  const c = CacheService.getScriptCache(); let mod = ''; try { mod = String(DriveApp.getFileById(CFG.REPAIR_ID).getLastUpdated().getTime()); } catch (e) {}
  const hit = !force && mod && c.get('hub1'); if (hit) { const h = JSON.parse(hit); if (h.m === mod) return h; }
  const sh = SpreadsheetApp.openById(CFG.REPAIR_ID).getSheetByName('ทุนกลาง'); if (!sh || sh.getLastRow() < 2) return null;
  const v = sh.getDataRange().getValues(), H = hm_(v[0]), out = { m: mod, c: {}, s: {} };
  for (let i = 1; i < v.length; i++) {
    const r = v[i], k = s_(r[H['คีย์']]), sy = s_(r[H['อาการ']]), n = Number(r[H['ทุนที่ใช้']]) || 0; if (!k || !sy || !n) continue;
    (out.c[k] = out.c[k] || {})[sy] = n; (out.s[k] = out.s[k] || {})[sy] = s_(r[H['ที่มา']]);
  }
  if (!Object.keys(out.c).length) return null;
  try { c.put('hub1', JSON.stringify(out), 21600); } catch (e) {}
  return out;
}
function mkey_(b, m) { return (s_(b) + s_(m)).toUpperCase().replace(/[\s\-_.()/]+/g, ''); }   // ตรงกับคีย์ค้นหาของแอปถามตอบ เช่น OPPOA15
/** สถิติอาการซ่อมจากแท็บ ประวัติซ่อม ของแอปหลัก: [{s: อาการ, all, m12, m6, m3, last}] เรียงตาม 6 เดือน */
function symStats_() {
  const c = CacheService.getScriptCache(), hit = c.get('symstats'); if (hit) return JSON.parse(hit);
  const sh = SpreadsheetApp.openById(CFG.REPAIR_ID).getSheetByName('ประวัติซ่อม'), v = sh.getDataRange().getValues(), H = hm_(v[0]);
  if (H['อาการ'] == null) throw new Error('แท็บ ประวัติซ่อม ไม่มีคอลัมน์ อาการ');
  const ymd = x => x instanceof Date && !isNaN(x) ? +Utilities.formatDate(x, TZ, 'yyyyMMdd') : 0;   // ชีทเก็บปี พ.ศ. ตรงๆ
  const cut = n => { const d = new Date(); d.setMonth(d.getMonth() - n); return (+Utilities.formatDate(d, TZ, 'yyyy') + 543) * 10000 + +Utilities.formatDate(d, TZ, 'MMdd'); };
  const c12 = cut(12), c6 = cut(6), c3 = cut(3), S = {};
  for (let i = 1; i < v.length; i++) {
    const dt = H['วันที่'] != null ? ymd(v[i][H['วันที่']]) : 0;
    s_(v[i][H['อาการ']]).split(/\s*,\s*/).filter(String).forEach(x => {
      const o = S[x] = S[x] || { s: x, all: 0, m12: 0, m6: 0, m3: 0, last: 0 };
      o.all++; if (dt >= c12) o.m12++; if (dt >= c6) o.m6++; if (dt >= c3) o.m3++; if (dt > o.last) o.last = dt;
    });
  }
  const out = Object.keys(S).map(k => S[k]).sort((a, b) => b.m6 - a.m6 || b.all - a.all);
  try { c.put('symstats', JSON.stringify(out), 3600); } catch (e) {}
  return out;
}
/** กดรันเองใน Apps Script: เขียนสถิติอาการลงแท็บ "วิเคราะห์อาการ" ในไฟล์ บิล JMB */
function analyzeSymptoms() {
  CacheService.getScriptCache().remove('symstats');
  const st = symStats_(), sh = ss_().getSheetByName('วิเคราะห์อาการ') || ss_().insertSheet('วิเคราะห์อาการ'), d = n => n ? (n % 100) + '/' + (Math.floor(n / 100) % 100) + '/' + String(Math.floor(n / 10000)).slice(-2) : '';
  sh.clearContents();
  const rows = [['ลำดับ', 'อาการ', '3 เดือน', '6 เดือน', '12 เดือน', 'ทั้งหมด', 'ซ่อมล่าสุด']].concat(st.map((o, i) => [i + 1, o.s, o.m3, o.m6, o.m12, o.all, d(o.last)]));
  sh.getRange(1, 1, rows.length, 7).setValues(rows); sh.getRange(1, 1, 1, 7).setFontWeight('bold'); sh.setFrozenRows(1);
  return 'สรุป ' + st.length + ' อาการ · ' + ss_().getUrl();
}
function splitModel_(v) { v = s_(v); const i = v.indexOf(' '); return i < 0 ? { b: '', m: v } : { b: v.slice(0, i), m: v.slice(i + 1).trim() }; }
function modelAdd_(t, b) { // รุ่นใหม่ที่ยังไม่มีในแท็บ รุ่น ของไฟล์ซ่อม -> เพิ่มให้ (แบบเดียวกับแอปหลัก)
  try {
    const fs = t.fields.filter(f => f.type === 'model' && b.v[f.id]); if (!fs.length) return;
    const z = x => s_(x).toUpperCase().replace(/[\s-]/g, ''), C = CacheService.getScriptCache(), hit = C.get('mk');   // จำรุ่นที่มีแล้ว ไม่ต้องเปิดไฟล์ซ่อมทุกครั้ง
    if (hit) { const set = JSON.parse(hit); if (fs.every(f => { const p = splitModel_(b.v[f.id]); return !p.b || !p.m || set[z(p.b) + '|' + z(p.m)]; })) return; }
    const sh = SpreadsheetApp.openById(CFG.REPAIR_ID).getSheetByName('รุ่น'), v = sh.getDataRange().getValues();
    fs.forEach(f => { const p = splitModel_(b.v[f.id]); if (!p.b || !p.m) return; if (v.some(r => z(r[0]) === z(p.b) && z(r[1]) === z(p.m))) return; sh.appendRow([p.b.toUpperCase(), p.m.toUpperCase()]); v.push([p.b, p.m]); });
    C.remove('models'); const set = {}; v.forEach(r => set[z(r[0]) + '|' + z(r[1])] = 1);
    try { C.put('mk', JSON.stringify(set), 21600); } catch (e) {}
  } catch (e) {}
}
function ymdBE_(iso) { // 'yyyy-MM-dd' (ค.ศ.) -> Date ที่ปีเป็น พ.ศ. แบบแอปหลัก
  let d = iso ? new Date(iso) : new Date(); if (isNaN(d)) d = new Date();
  const y = +Utilities.formatDate(d, TZ, 'yyyy') + 543, m = +Utilities.formatDate(d, TZ, 'M'), dd = +Utilities.formatDate(d, TZ, 'd');
  return Utilities.parseDate(y + '-' + m + '-' + dd, TZ, 'yyyy-M-d');
}
function hm_(row) { const m = {}; row.forEach((h, i) => { if (h !== '' && !(h in m)) m[h] = i; }); return m; }
// เลขมากสุดใน ~300 แถวล่าสุดของคอลัมน์ (col เริ่ม 0) · แอปหลักจองเลขล่วงหน้าแล้วอาจเขียนแถวไม่เรียงเลข จึงไม่ใช้แค่แถวล่าสุด
function maxNum_(sh, col, n) {
  const last = sh.getLastRow(); if (last < 2) return 0; const k = Math.min(n || 300, last - 1);
  return sh.getRange(last - k + 1, (col || 0) + 1, k, 1).getValues().reduce((m, r) => Math.max(m, parseInt(String(r[0]).replace(/\D/g, ''), 10) || 0), 0);
}
function lastNum_(sh) { const n = sh.getLastRow(); if (n < 2) return 0; return parseInt(String(sh.getRange(n, 1).getValue()).replace(/\D/g, ''), 10) || 0; }
function trySync_(t, sh, b, manual) {
  let ref = '';
  try { ref = t.sync.to === 'pawn' ? syncPawn_(t, b) : t.sync.to === 'repair' ? syncRepair_(t, b) : t.sync.to === 'stock' ? syncStock_(t, b) : t.sync.to === 'member' ? syncMember_(t, b) : ''; }
  catch (e) { ref = 'ผิดพลาด: ' + String(e.message || e).slice(0, 120); }
  if (ref === null) return; // สถานะนี้ไม่ต้องส่ง
  b.ref = ref;
  const C = cols_(sh), row = findRow_(sh, b.no); if (row > 0 && C.m._ref != null) sh.getRange(row, C.m._ref + 1).setValue(ref);
}
/* ---------- แก้บิลที่ส่งแอปหลักแล้ว → อัปเดตแถวเดิมในแอปหลัก (หาโดยรหัส P-/R- ที่จดไว้ในบิล) ----------
   คืนข้อความสิ่งที่เปลี่ยน (จดในประวัติบิล) หรือ '' ถ้าไม่มีอะไรเปลี่ยน */
const DEL_ST = 'ลบแล้ว';   // สถานะพิเศษของบิลที่ลบ (ไม่อยู่ในแม่แบบ)
function delMain_(t, b, txt) {   // บิลที่ส่งแอปหลักแล้ว → ใส่ข้อความไว้หน้าคอลัมน์ อ้างอิง (ไม่ลบแถวในแอปหลัก)
  const ref = s_(b.ref);
  if (t.sync && t.sync.to === 'stock' && STK_REF.test(ref)) { try { const sh = stkSh_(), row = stkRow_(sh, b.no); if (row < 0) throw new Error('ไม่พบเครื่องของบิลนี้ในสต็อก'); const c = sh.getRange(row, 21), old = s_(c.getValue()); if (old.indexOf('ลบ ออกบิลผิด') !== 0) c.setValue(txt + (old ? ' · ' + old : '')); return 'เขียนอ้างอิงในสต็อกเครื่อง แถว ' + row + ' แล้ว'; } catch (e) { return 'เขียนอ้างอิงสต็อกไม่ได้: ' + String(e.message || e).slice(0, 100); } } if (!t.sync || !/^[PR]-\d+$/.test(ref)) return '';
  let why = '';
  if (t.sync && t.sync.to === 'pawn' && /^P-\d+$/.test(ref)) { try { return delPawn_(ref, b.no); } catch (e) { why = String(e.message || e).slice(0, 120); } }   // จำนำ: ยกเลิกสัญญาในแอปหลักด้วย (ทำแบบปุ่มลบสัญญาของแอปหลัก)
  try {
    const pawn = ref[0] === 'P', sh = SpreadsheetApp.openById(pawn ? CFG.PAWN_ID : CFG.REPAIR_ID).getSheetByName(pawn ? 'สัญญา' : 'ประวัติซ่อม');
    const H = hm_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]), row = rowById_(sh, H[pawn ? 'รหัสสัญญา' : 'รหัสงาน'], ref);
    if (row < 0) throw new Error('ไม่พบ ' + ref);
    const c = sh.getRange(row, colOf_(sh, 'อ้างอิง')), old = s_(c.getValue());   // เขียนลงคอลัมน์ อ้างอิง (R32) ไม่แตะหมายเหตุ
    if (old.indexOf('ลบ ออกบิลผิด') !== 0) c.setValue(txt + (old ? ' · ' + old : ''));
    return why ? 'ไม่ได้ลบสัญญาในแอปหลัก (' + why + ') · เขียนอ้างอิง ' + ref + ' แทน' : 'เขียนอ้างอิงในแอปหลัก ' + ref + ' แล้ว';
  } catch (e) { return 'เขียนหมายเหตุแอปหลักไม่ได้ (' + ref + '): ' + String(e.message || e).slice(0, 100); }
}
// ลบบิลจำนำที่ออกผิด → ลบสัญญา + เหตุการณ์ในแอปหลัก (เงื่อนไขเดียวกับ deleteContract ของแอปหลัก:
// ยังอยู่ในสัญญา และไม่มีต่อดอก/ไถ่/ปรับยอดที่ยังไม่ยกเลิก) · ข้อมูลทั้งหมดยังอยู่ในแถวบิลของแอปบิล
function delPawn_(pid, no) {
  const ss = SpreadsheetApp.openById(CFG.PAWN_ID), sh = ss.getSheetByName('สัญญา'), es = ss.getSheetByName('เหตุการณ์');
  const H = hm_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]), row = rowById_(sh, H['รหัสสัญญา'], pid);
  if (row < 0) return 'แอปหลักไม่มีสัญญา ' + pid + ' แล้ว';
  const ref = H['อ้างอิง'] == null ? '' : s_(sh.getRange(row, H['อ้างอิง'] + 1).getValue());
  if (no && ref && ref.indexOf('บิล ' + no) < 0) throw new Error('สัญญา ' + pid + ' ไม่ได้มาจากบิลนี้');
  if (s_(sh.getRange(row, H['สถานะ'] + 1).getValue()) !== 'อยู่ในสัญญา') throw new Error('สัญญาไม่ได้อยู่ในสถานะ อยู่ในสัญญา');
  const n = es.getLastRow() - 1, ev = n > 0 ? es.getRange(2, 1, n, 10).getValues() : [], rows = [];
  ev.forEach((r, i) => { if (s_(r[1]) !== pid) return; if (r[9] !== 'Y' && s_(r[4]) !== 'รับจำนำ') throw new Error('มี' + s_(r[4]) + 'แล้ว ยกเลิกรายการนั้นในแอปหลักก่อน'); rows.push(i + 2); });
  rows.sort((a, b) => b - a).forEach(r => es.deleteRow(r)); sh.deleteRow(row);
  try { CacheService.getScriptCache().remove('pref3.n'); } catch (e) {}
  return 'ลบสัญญา ' + pid + ' ในแอปหลักแล้ว (รับจำนำ ' + rows.length + ' รายการ)';
}
function updMain_(t, b) {
  const ref = s_(b.ref);
  if (t.sync && t.sync.to === 'member') return '';   // บิลสมาชิก: ส่งใหม่ทั้งใบใน save/status (memResend_) if (t.sync && t.sync.to === 'stock' && STK_REF.test(ref)) { try { const r = updStock_(t, b); return r ? 'อัปเดตสต็อกเครื่อง: ' + r : ''; } catch (e) { return 'อัปเดตสต็อกไม่ได้: ' + String(e.message || e).slice(0, 100); } }
  if (!t.sync || !/^[PR]-\d+$/.test(ref)) return '';
  try {
    const r = t.sync.to === 'pawn' && ref[0] === 'P' ? updPawn_(t, b, ref) : t.sync.to === 'repair' && ref[0] === 'R' ? updRepair_(t, b, ref) : '';
    return r ? 'อัปเดตแอปหลัก ' + ref + ': ' + r : '';
  } catch (e) { return 'อัปเดตแอปหลักไม่ได้ (' + ref + '): ' + String(e.message || e).slice(0, 100); }
}
function rowById_(sh, col, id) {   // แถว (เริ่ม 1) ที่คอลัมน์ col (เริ่ม 0) = id · ค้นจากล่างขึ้นบน
  const n = sh.getLastRow() - 1; if (n < 1 || col == null) return -1;
  const v = sh.getRange(2, col + 1, n, 1).getValues(); for (let i = n - 1; i >= 0; i--) if (s_(v[i][0]) === id) return i + 2;
  return -1;
}
function setCells_(sh, H, row, vals, txt) {   // เขียนเฉพาะช่องที่ค่าเปลี่ยน · txt = ช่องที่ต้องเก็บเป็นข้อความ (กันเลข 0 หน้าหาย)
  const cur = sh.getRange(row, 1, 1, sh.getLastColumn()).getValues()[0], ch = [];
  Object.keys(vals).forEach(k => {
    if (H[k] == null || vals[k] == null) return; const nv = vals[k], ov = cur[H[k]];
    if (String(ov).trim() === String(nv).trim()) return;
    const rg = sh.getRange(row, H[k] + 1); if ((txt || []).indexOf(k) >= 0) rg.setNumberFormat('@'); rg.setValue(nv); ch.push(k);
  });
  return ch;
}
function updPawn_(t, b, pid) {
  const M = t.sync.map || {}, v = k => fill_(t, b, M[k]), ss = SpreadsheetApp.openById(CFG.PAWN_ID), ps = ss.getSheetByName('สัญญา');
  const H = hm_(ps.getRange(1, 1, 1, ps.getLastColumn()).getValues()[0]), row = rowById_(ps, H['รหัสสัญญา'], pid);
  if (row < 0) throw new Error('ไม่พบสัญญา ' + pid);
  const BM = bm_(t, b, v), name = v('ชื่อ'), amt = Math.round(Number(v('ยอดจำนำ').replace(/,/g, '')) || 0), vals = { 'ตำหนิ': v('ตำหนิ') };
  if (name) { vals['ชื่อ'] = name; vals['นามสกุล'] = v('นามสกุล'); }
  if (BM.m) { vals['ยี่ห้อ'] = BM.b.toUpperCase(); vals['รุ่น'] = BM.m.toUpperCase(); }
  const pcf = (t.fields || []).find(f => f.type === 'passcode'); if (pcf) vals['รหัสหน้าจอ'] = /^ไม่มี/.test(s_(b.v[pcf.id])) ? '' : s_(b.v[pcf.id]);
  const pf = idPicField_(t), pic = pf && b.img && b.img[pf.id] && b.img[pf.id][0]; if (pic) vals['รูปบัตร(ไฟล์)'] = fileUrl_(pic);
  let note = '';
  const cur = ps.getRange(row, 1, 1, ps.getLastColumn()).getValues()[0];
  if (amt > 0 && Number(cur[H['ยอดตอนรับ']]) !== amt) {
    // แก้ยอดได้เฉพาะสัญญาที่ยังไม่มีรายการอื่น (ต่อดอก/เพิ่มยอด/ตัดต้น/ไถ่/หลุด) ไม่งั้นยอดปัจจุบันจะเพี้ยน
    const es = ss.getSheetByName('เหตุการณ์'), ev = es.getDataRange().getValues();
    let other = 0, er = -1; for (let i = 1; i < ev.length; i++) if (s_(ev[i][1]) === pid && s_(ev[i][9]) !== 'Y') { if (s_(ev[i][4]) === 'รับจำนำ') er = i + 1; else other++; }
    if (other) note = 'ไม่แก้ยอด (สัญญามีต่อดอก/ไถ่แล้ว แก้ยอดในแอปหลักเอง)';
    else {
      vals['ยอดตอนรับ'] = amt; vals['ยอดปัจจุบัน'] = amt;
      if (H['ประวัติ(log)'] != null) vals['ประวัติ(log)'] = s_(cur[H['ประวัติ(log)']]).replace(/รับจำนำ [\d,]+/, 'รับจำนำ ' + amt.toLocaleString('en-US'));
      if (er > 0) es.getRange(er, 6).setValue(amt);
    }
  }
  const ch = setCells_(ps, H, row, vals, ['รหัสหน้าจอ']);
  try { CacheService.getScriptCache().remove('pref3.n'); } catch (e) {}
  return [ch.join(', '), note].filter(Boolean).join(' · ');
}
function updRepair_(t, b, rid) {
  const M = t.sync.map || {}, v = k => fill_(t, b, M[k]), sh = SpreadsheetApp.openById(CFG.REPAIR_ID).getSheetByName('ประวัติซ่อม');
  const H = hm_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]); let row = rowById_(sh, H['รหัสงาน'], rid);
  if (row < 0) row = repRowByBill_(sh, H, b.no);
  if (row < 0) { b._resync = true; return ''; }   // แถวในแอปหลักหาย → ให้ status/save เพิ่มแถวใหม่
  const num = x => Math.max(0, Math.round(Number(String(x).replace(/,/g, '')) || 0)), res = repRes_(t)[b.st];
  const vals = { 'คนซ่อม': v('คนซ่อม'), 'ชื่อลูกค้า': v('ชื่อลูกค้า'), 'เบอร์โทร': v('เบอร์โทร'), 'อาการ': v('อาการ').replace(/\s*,\s*/g, ','), 'ทุน': num(v('ทุน')), 'ราคาซ่อม': num(v('ราคาซ่อม')), 'หมายเหตุ': v('หมายเหตุ') };
  if (v('รุ่น')) { vals['ยี่ห้อ'] = v('ยี่ห้อ').toUpperCase(); vals['รุ่น'] = v('รุ่น').toUpperCase(); }
  if (!vals['ชื่อลูกค้า']) delete vals['ชื่อลูกค้า'];
  if (res) vals['ผลซ่อม'] = res;
  if (H['ทุนประเมิน'] == null && b.est) H['ทุนประเมิน'] = colOf_(sh, 'ทุนประเมิน') - 1;
  if (H['ทุนประเมิน'] != null) {
    const cur = sh.getRange(row, 1, 1, sh.getLastColumn()).getValues()[0], real = Number(cur[H['ทุน']]) > 0 && !s_(cur[H['ทุนประเมิน']]);
    if (b.est && real) delete vals['ทุน'];   // แอปหลักใส่ทุนจริงแล้ว ไม่เอาทุนประเมินในบิลไปทับ
    else vals['ทุนประเมิน'] = b.est && vals['ทุน'] > 0 ? 'ใช่' : '';
  }
  return setCells_(sh, H, row, vals, ['เบอร์โทร']).join(', ');
}
/* ---------- บิลจำนำ เปลี่ยนเป็น ไถ่/หลุด → แอปหลักแบบเดียวกับ addEvent (main/Code.gs) ----------
   เพิ่มแถวเหตุการณ์ → คำนวณสัญญาใหม่ (recompute_) → หลุด = ลงสต็อกเครื่อง (stkFromLost_) */
function pawnEndType_(st) { st = s_(st); return /หลุด/.test(st) ? 'หลุด' : /ไถ่/.test(st) ? 'ไถ่' : ''; }
function pawnEnd_(t, b, by) {
  const pid = s_(b.ref), type = pawnEndType_(b.st);
  if (!t.sync || t.sync.to !== 'pawn' || !/^P-\d+$/.test(pid) || !type || !b.done) return '';
  try {
    const ss = SpreadsheetApp.openById(CFG.PAWN_ID), es = ss.getSheetByName('เหตุการณ์'), ev = es.getDataRange().getValues();
    for (let i = 1; i < ev.length; i++) if (s_(ev[i][1]) === pid && s_(ev[i][9]) !== 'Y' && ['ไถ่', 'หลุด', 'เปลี่ยนบิล'].indexOf(s_(ev[i][4])) >= 0) return 'แอปหลัก ' + pid + ' มี ' + s_(ev[i][4]) + ' อยู่แล้ว ไม่เพิ่มซ้ำ';
    const dt = ymdBE_(), who = 'แอปบิล:' + by, eid = 'E-' + pad_(maxNum_(es, 0) + 1, 6);
    es.appendRow([eid, pid, dt, Utilities.formatDate(new Date(), TZ, 'HH:mm:ss'), type, '', '', '', who, '', '', 'บิล ' + b.no]); evRef_(es);
    const er = es.getLastRow(); es.getRange(er, 3).setNumberFormat('dd/mm/yyyy'); es.getRange(er, 4).setNumberFormat('hh:mm');
    const c = pawnRecompute_(ss, pid);
    let out = 'แอปหลัก ' + pid + ': ' + type + ' แล้ว';
    if (type === 'หลุด') { try { out += ' · ' + lostToStock_(who, pid, c, dt); } catch (e) { out += ' · ลงสต็อกไม่ได้: ' + String(e.message || e).slice(0, 80); } }
    try { CacheService.getScriptCache().remove('pref3.n'); } catch (e) {}
    return out;
  } catch (e) { return 'ส่ง' + type + 'เข้าแอปหลักไม่ได้ (' + pid + '): ' + String(e.message || e).slice(0, 100); }
}
function pawnRecompute_(ss, pid) {   // = recompute_ ของแอปหลัก (คิดยอด/งวด/สถานะ/ประวัติ/วันไถ่-หลุด จากเหตุการณ์ทั้งหมด)
  const sh = ss.getSheetByName('สัญญา'), lc = sh.getLastColumn(), H = hm_(sh.getRange(1, 1, 1, lc).getValues()[0]), row = rowById_(sh, H['รหัสสัญญา'], pid);
  if (row < 0) throw new Error('ไม่พบสัญญา ' + pid);
  const rv = sh.getRange(row, 1, 1, lc).getValues()[0], ymd = d => d instanceof Date ? +Utilities.formatDate(d, TZ, 'yyyyMMdd') : 0;
  const be = n => (n % 100) + '/' + (Math.floor(n / 100) % 100) + '/' + String(Math.floor(n / 10000)).slice(-2);
  const evs = ss.getSheetByName('เหตุการณ์').getDataRange().getValues().slice(1).filter(r => r[1] === pid)
    .map(r => ({ d: ymd(r[2]), type: s_(r[4]), n: Number(r[5]) || 0, free: Number(r[6]) || 0, note: s_(r[7]), x: r[9] === 'Y' }));
  let amt = Number(rv[H['ยอดตอนรับ']]) || 0, renew = 0, free = 0, st = null, dd = null;
  evs.filter(e => !e.x).forEach(e => {
    if (e.type === 'ต่อดอก') { renew += e.n; free += e.free; }
    else if (e.type === 'เพิ่มยอด') amt += e.n;
    else if (e.type === 'ตัดต้น') amt -= e.n;
    else if (e.type === 'ไถ่') { st = 'ไถ่แล้ว'; dd = e.d; }
    else if (e.type === 'หลุด') { st = 'หลุด'; dd = e.d || null; }
    else if (e.type === 'เปลี่ยนบิล') { st = 'เปลี่ยนบิลแล้ว'; dd = e.d || null; }
  });
  const cur = s_(rv[H['สถานะ']]);
  if (!st) st = evs.some(e => e.x && ['ไถ่', 'หลุด', 'เปลี่ยนบิล'].indexOf(e.type) >= 0) ? 'อยู่ในสัญญา' : cur;
  const log = evs.map(e => (e.x ? '[ยกเลิก] ' : '') + (e.d ? be(e.d) + ' ' : '') + e.type +
    (e.type === 'ต่อดอก' ? ' ' + e.n + ' งวด' + (e.free ? ' (แถม ' + e.free + ')' : '') : (e.n ? ' ' + e.n.toLocaleString() : '')) + (e.note && e.type !== 'รับจำนำ' ? ' (' + e.note + ')' : '')).join(' | ');
  const put = (k, v) => { if (H[k] != null) sh.getRange(row, H[k] + 1).setValue(v); };
  put('ยอดปัจจุบัน', amt); put('ต่อดอก(งวด)', renew); put('แถม(งวด)', free); put('สถานะ', st); put('ประวัติ(log)', log);
  if (dd && H['วันไถ่/หลุด'] != null) { const y = Math.floor(dd / 10000), m = Math.floor(dd / 100) % 100, d = dd % 100; sh.getRange(row, H['วันไถ่/หลุด'] + 1).setValue(Utilities.parseDate(y + '-' + m + '-' + d, TZ, 'yyyy-M-d')).setNumberFormat('dd/mm/yyyy'); }
  else if (st === 'อยู่ในสัญญา') put('วันไถ่/หลุด', '');
  const g = k => H[k] == null ? '' : rv[H[k]];
  return { name: s_(g('ชื่อ')), sur: s_(g('นามสกุล')), brand: s_(g('ยี่ห้อ')), model: s_(g('รุ่น')), flaw: s_(g('ตำหนิ')), a0: Number(g('ยอดตอนรับ')) || 0, a: amt };
}
/* ---------- บิลรับซื้อ → แท็บ สต็อกเครื่อง (ไฟล์บัญชีร้าน) แทนการลงสต็อกจากบัญชีในแอปหลัก ----------
   มือ2 · รอเช็ค · รับซื้อมา · ปกติ · คอลัมน์ 21 อ้างอิง = บิล <เลขบิล> (หน้าสต็อกจับคู่กับเครื่องเดิมเองด้วย IMEI/รุ่น+ราคา) */
const STK_REF = /^สต็อกเครื่อง/;
function stkSh_() { const sh = SpreadsheetApp.openById(CFG.ACCOUNT_ID).getSheetByName('สต็อกเครื่อง'); if (!sh) throw new Error('ไม่พบแท็บ สต็อกเครื่อง ในไฟล์บัญชีร้าน'); return sh; }
function stkRow_(sh, no) { const n = sh.getLastRow() - 1; if (n < 1 || sh.getLastColumn() < 21) return -1; const v = sh.getRange(2, 21, n, 1).getValues(), re = new RegExp('(^|[\\s·])บิล ' + no.replace(/[-]/g, '\\-') + '($|[\\s·])'); for (let i = n - 1; i >= 0; i--) if (re.test(s_(v[i][0]))) return i + 2; return -1; }
function stkVals_(t, b) {   // ค่าจากบิลตามที่จับคู่ไว้ในแม่แบบ
  const M = t.sync.map || {}, v = k => fill_(t, b, M[k]), num = x => Math.max(0, Math.round(Number(String(x).replace(/,/g, '')) || 0));
  return { d: ymdBE_(v('วันที่รับเครื่อง')), brand: v('ยี่ห้อ').toUpperCase(), model: v('รุ่น').toUpperCase(), imei: v('IMEI'), spec: v('สเปค'), buy: num(v('ราคารับซื้อ')), price: num(v('ราคาตั้งขาย')), note: v('หมายเหตุ') };
}
function stkLogRow_(who, row, label, act, detail) { try { const lg = SpreadsheetApp.openById(CFG.ACCOUNT_ID).getSheetByName('ประวัติสต็อกเครื่อง'); if (lg) { lg.appendRow([new Date(), who, row, label, act, detail]); lg.getRange(lg.getLastRow(), 1).setNumberFormat('d/m/yyyy HH:mm'); } } catch (e) {} }
function stkFreeRow_(sh) {   // แถวว่างแรก (คอลัมน์ B ว่าง) + เติมสูตร ลำดับ/ต้นทุนรวม/กำไร ถ้ายังไม่มี (= stkEnsure_ ของแอปหลัก)
  const last = sh.getLastRow(), col = last >= 2 ? sh.getRange(2, 2, last - 1, 1).getValues() : []; let at = 0;
  for (let i = 0; i < col.length; i++) if (s_(col[i][0]) === '') { at = i + 2; break; }
  if (!at) at = Math.max(last, 1) + 1;
  if (at > sh.getMaxRows() || s_(sh.getRange(at, 1).getFormula()) === '') {
    if (at > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), at - sh.getMaxRows());
    sh.getRange(at, 1).setFormula('=IF($B' + at + '="","",ROW()-1)'); sh.getRange(at, 14).setFormula('=IF($B' + at + '="","",N($K' + at + ')+N($L' + at + ')+N($M' + at + '))'); sh.getRange(at, 18).setFormula('=IF(AND($B' + at + '<>"",$Q' + at + '<>""),$Q' + at + '-$N' + at + ',"")');
  }
  return at;
}
function syncStock_(t, b) {
  const sh = stkSh_(), x = stkVals_(t, b); if (!x.brand && !x.model) throw new Error('ข้อมูลไม่ครบ (ยี่ห้อ/รุ่น)');
  if (stkRow_(sh, b.no) > 0) return 'สต็อกเครื่อง แถว ' + stkRow_(sh, b.no);   // ส่งซ้ำ = ใช้แถวเดิม
  const at = stkFreeRow_(sh);
  sh.getRange(at, 2, 1, 12).setValues([['มือ2', 'รอเช็ค', 'รับซื้อมา', 'ปกติ', x.d, x.brand, x.model, '', x.spec, x.buy, 0, 0]]);
  sh.getRange(at, 6).setNumberFormat('d/m/yyyy'); sh.getRange(at, 9).setNumberFormat('@').setValue(x.imei); sh.getRange(at, 15).setValue(x.price || ''); sh.getRange(at, 19).setValue(x.note); sh.getRange(at, 21).setValue('บิล ' + b.no);
  stkLogRow_('แอปบิล:' + b.by, at, (x.brand + ' ' + x.model).trim(), 'เพิ่มสต็อก', 'มือ2 · รับซื้อมา · บิล ' + b.no + ' · ทุน ' + x.buy + ' · ขายแปะ ' + x.price);
  return 'สต็อกเครื่อง แถว ' + at;
}
function updStock_(t, b) {   // แก้บิล → แก้แถวเดิม (เครื่องที่ขายแล้วไม่แก้)
  const sh = stkSh_(), row = stkRow_(sh, b.no); if (row < 0) throw new Error('ไม่พบเครื่องของบิลนี้ในสต็อก');
  const cur = sh.getRange(row, 1, 1, 21).getValues()[0]; if (cur[15] !== '' && cur[15] != null) return 'ขายแล้ว ไม่แก้สต็อก';
  const x = stkVals_(t, b), want = { 6: x.d, 7: x.brand, 8: x.model, 9: x.imei, 10: x.spec, 11: x.buy, 15: x.price || '', 19: x.note }, nm = { 6: 'วันที่รับ', 7: 'ยี่ห้อ', 8: 'รุ่น', 9: 'IMEI', 10: 'สเปค', 11: 'ราคารับซื้อ', 15: 'ราคาตั้งขาย', 19: 'หมายเหตุ' }, ch = [];
  Object.keys(want).forEach(c => { c = +c; const ov = cur[c - 1], nv = want[c];
    if (c === 7 && !nv || c === 8 && !nv) return;
    const same = ov instanceof Date && nv instanceof Date ? Utilities.formatDate(ov, TZ, 'yyyyMMdd') === Utilities.formatDate(nv, TZ, 'yyyyMMdd') : String(ov).trim() === String(nv).trim();
    if (same) return; const rg = sh.getRange(row, c); if (c === 9) rg.setNumberFormat('@'); rg.setValue(nv); if (c === 6) rg.setNumberFormat('d/m/yyyy'); ch.push(nm[c]); });
  if (ch.length) stkLogRow_('แอปบิล:' + b.by, row, (x.brand + ' ' + x.model).trim(), 'แก้จากบิล', 'บิล ' + b.no + ' · ' + ch.join(', '));
  return ch.join(', ');
}
function lostToStock_(who, pid, c, dt) {   // = stkFromLost_ + stkAdd_ ของแอปหลัก (แท็บ สต็อกเครื่อง ในไฟล์บัญชีร้าน)
  const ss = SpreadsheetApp.openById(CFG.ACCOUNT_ID), sh = ss.getSheetByName('สต็อกเครื่อง'); if (!sh) return 'ไม่พบแท็บ สต็อกเครื่อง ไม่ได้ลงสต็อก';
  const tag = 'หลุดจำนำจากสัญญา ' + pid, last = sh.getLastRow();
  if (last >= 2 && sh.getRange(2, 19, last - 1, 1).getValues().some(r => s_(r[0]).indexOf(tag) >= 0)) return 'มีในสต็อกแล้ว';
  if (!c.brand && !c.model) throw new Error('สัญญาไม่มียี่ห้อ/รุ่น');
  const amt = Math.max(0, Math.round(c.a || c.a0 || 0)), col = last >= 2 ? sh.getRange(2, 2, last - 1, 1).getValues() : []; let at = 0;
  for (let i = 0; i < col.length; i++) if (s_(col[i][0]) === '') { at = i + 2; break; }
  if (!at) at = Math.max(last, 1) + 1;
  if (at > sh.getMaxRows() || s_(sh.getRange(at, 1).getFormula()) === '') {   // = stkEnsure_ (สูตร ลำดับ/ต้นทุนรวม/กำไร)
    if (at > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), at - sh.getMaxRows());
    sh.getRange(at, 1).setFormula('=IF($B' + at + '="","",ROW()-1)'); sh.getRange(at, 14).setFormula('=IF($B' + at + '="","",N($K' + at + ')+N($L' + at + ')+N($M' + at + '))'); sh.getRange(at, 18).setFormula('=IF(AND($B' + at + '<>"",$Q' + at + '<>""),$Q' + at + '-$N' + at + ',"")');
  }
  sh.getRange(at, 2, 1, 12).setValues([['หลุดจำนำ', 'รอเช็ค', 'หลุดจำนำมา', 'ปกติ', dt, c.brand, c.model, '', '', amt, 0, 0]]);
  sh.getRange(at, 6).setNumberFormat('d/m/yyyy'); sh.getRange(at, 15).setValue(''); sh.getRange(at, 19).setValue(tag + ' ' + c.name + ' ' + c.sur + (c.flaw ? ' · ตำหนิ ' + c.flaw : ''));
  try { const lg = ss.getSheetByName('ประวัติสต็อกเครื่อง'); if (lg) { lg.appendRow([new Date(), who, at, (c.brand + ' ' + c.model).trim(), 'เพิ่มสต็อก', 'หลุดจำนำ · หลุดจำนำมา · ทุน ' + amt + ' · ขายแปะ 0']); lg.getRange(lg.getLastRow(), 1).setNumberFormat('d/m/yyyy HH:mm'); } } catch (e) {}
  return 'ลงสต็อกแล้ว (แถว ' + at + ' รอเช็ค)';
}
function syncPawn_(t, b) {
  const M = t.sync.map || {}, v = k => fill_(t, b, M[k]);
  const ss = SpreadsheetApp.openById(CFG.PAWN_ID), cs = ss.getSheetByName('ลูกค้า'), ps = ss.getSheetByName('สัญญา'), es = ss.getSheetByName('เหตุการณ์');
  const name = v('ชื่อ'), sur = v('นามสกุล'), idc = v('เลขบัตรประชาชน').replace(/\D/g, ''), amt = Math.round(Number(v('ยอดจำนำ').replace(/,/g, '')) || 0);
  const BM = bm_(t, b, v);
  if (!name || !BM.m || amt <= 0) throw new Error('ข้อมูลไม่ครบ (ชื่อ/รุ่น/ยอด)');
  const cv = cs.getDataRange().getValues(), K = hm_(cv[0]);
  let cid = '', nameId = '', nameNo = 0, row = 0;
  for (let i = 1; i < cv.length; i++) {
    const r = cv[i], rid = s_(r[K['เลขบัตรประชาชน']]).replace(/\D/g, '');
    if (idc.length === 13 && rid === idc) { cid = r[K['รหัสลูกค้า']]; row = i; break; }
    if (s_(r[K['ชื่อ']]) === name && s_(r[K['นามสกุล']]) === sur) { if (rid) { if (!nameId) nameId = r[K['รหัสลูกค้า']]; } else if (!nameNo) nameNo = i; }
  }
  if (!cid && idc.length !== 13) cid = nameId || (nameNo ? cv[nameNo][K['รหัสลูกค้า']] : '');
  // ลูกค้าเดิมมาพร้อมเบอร์ใหม่ → แท็บลูกค้าเก็บเบอร์ล่าสุด (เบอร์เดิมจดไว้ในหมายเหตุของสัญญานี้ ค้นย้อนหลังได้)
  let oldTel = '';
  if (cid && K['เบอร์โทร'] != null) {
    if (!row) for (let i = 1; i < cv.length; i++) if (s_(cv[i][K['รหัสลูกค้า']]) === s_(cid)) { row = i; break; }
    const nt = v('เบอร์โทร'), ot = row ? s_(cv[row][K['เบอร์โทร']]) : '';
    if (row && nt.replace(/\D/g, '').length >= 9 && nt.replace(/\D/g, '') !== ot.replace(/\D/g, '')) { cs.getRange(row + 1, K['เบอร์โทร'] + 1).setNumberFormat('@').setValue(nt); oldTel = ot; }
  }
  if (!cid) {
    cid = 'C-' + pad_(maxNum_(cs, K['รหัสลูกค้า']) + 1, 6);
    const nr = []; Object.keys(K).forEach(k => nr[K[k]] = '');
    nr[K['รหัสลูกค้า']] = cid; nr[K['เลขบัตรประชาชน']] = idc; nr[K['ชื่อ']] = name; nr[K['นามสกุล']] = sur; nr[K['เบอร์โทร']] = v('เบอร์โทร');
    cs.appendRow(nr); cs.getRange(cs.getLastRow(), K['เลขบัตรประชาชน'] + 1).setNumberFormat('@').setValue(idc);
  }
  // รูปบัตรของบิลนี้ → ลูกค้าเก็บรูปล่าสุด (ประวัติแต่ละบิลยังเก็บรูปของรอบนั้นในแท็บบิล)
  const pf = idPicField_(t), pic = pf && b.img && b.img[pf.id] && b.img[pf.id][0];
  if (pic) { let r2 = row; if (!r2) { const cv2 = cs.getDataRange().getValues(); for (let i = cv2.length - 1; i > 0; i--) if (s_(cv2[i][K['รหัสลูกค้า']]) === s_(cid)) { r2 = i; break; } } if (r2) cs.getRange(r2 + 1, custPicCol_(cs)).setValue(fileUrl_(pic)); }
  // รหัสหน้าจอ + รูปบัตร(ไฟล์) + เลขบิล ของสัญญานี้ (ตกลงชื่อหัวกับแอปหลักแล้ว · แอปหลักเปิดได้ทั้งชื่อไฟล์และลิงก์)
  const pcf = (t.fields || []).find(f => f.type === 'passcode'), pcv = pcf && !/^ไม่มี/.test(s_(b.v[pcf.id])) ? s_(b.v[pcf.id]) : '';
  ['รหัสหน้าจอ', 'รูปบัตร(ไฟล์)', 'เลขบิล', 'อ้างอิง'].forEach(n => colOf_(ps, n));
  const H = hm_(ps.getRange(1, 1, 1, ps.getLastColumn()).getValues()[0]), pid = 'P-' + pad_(maxNum_(ps, H['รหัสสัญญา']) + 1, 6), dt = ymdBE_(b.v[(t.fields.filter(f => f.type === 'date')[0] || {}).id]);
  const r = []; Object.keys(H).forEach(k => r[H[k]] = '');
  r[H['รหัสสัญญา']] = pid; r[H['วันที่รับ']] = dt; r[H['เวลา']] = Utilities.formatDate(new Date(), TZ, 'HH:mm:ss'); r[H['รหัสลูกค้า']] = cid; r[H['ชื่อ']] = name; r[H['นามสกุล']] = sur;
  r[H['ยี่ห้อ']] = BM.b.toUpperCase(); r[H['รุ่น']] = BM.m.toUpperCase(); r[H['ตำหนิ']] = v('ตำหนิ'); r[H['ยอดตอนรับ']] = amt; r[H['ยอดปัจจุบัน']] = amt;
  r[H['ต่อดอก(งวด)']] = 0; r[H['แถม(งวด)']] = 0; r[H['สถานะ']] = 'อยู่ในสัญญา'; r[H['หมายเหตุ']] = v('หมายเหตุ'); r[H['อ้างอิง']] = 'บิล ' + b.no + (oldTel ? ' · เบอร์เดิม ' + oldTel : '');   // ข้อความที่ระบบเขียน → คอลัมน์ อ้างอิง (R32)
  if (H['ประวัติ(log)'] != null) { r[H['ประวัติ(log)']] = Utilities.formatDate(dt, TZ, 'dd/MM/yy') + ' รับจำนำ ' + amt.toLocaleString('en-US'); }   // แบบเดียวกับแอปหลัก เช่น 20/12/69 รับจำนำ 1,000
  if (pcv && H['รหัสหน้าจอ'] != null) r[H['รหัสหน้าจอ']] = pcv;
  if (pic && H['รูปบัตร(ไฟล์)'] != null) r[H['รูปบัตร(ไฟล์)']] = fileUrl_(pic);
  if (H['เลขบิล'] != null) r[H['เลขบิล']] = b.no;
  ps.appendRow(r); const lr = ps.getLastRow();
  if (pcv && H['รหัสหน้าจอ'] != null) ps.getRange(lr, H['รหัสหน้าจอ'] + 1).setNumberFormat('@').setValue(pcv);   // กันรหัสขึ้นต้น 0 หาย
  ps.getRange(lr, H['วันที่รับ'] + 1).setNumberFormat('dd/mm/yyyy'); ps.getRange(lr, H['เวลา'] + 1).setNumberFormat('hh:mm');
  const eid = 'E-' + pad_(maxNum_(es, 0) + 1, 6);
  es.appendRow([eid, pid, dt, Utilities.formatDate(new Date(), TZ, 'HH:mm:ss'), 'รับจำนำ', amt, '', '', 'แอปบิล:' + b.by, '', '', 'บิล ' + b.no]); evRef_(es);
  const er = es.getLastRow(); es.getRange(er, 3).setNumberFormat('dd/mm/yyyy'); es.getRange(er, 4).setNumberFormat('hh:mm');
  try { CacheService.getScriptCache().remove('pref3.n'); } catch (e) {} // ให้รายชื่อลูกค้า/ราคาแนะนำในแอปเห็นสัญญานี้ทันที
  return pid;
}
// ผลซ่อมตามสถานะ (แม่แบบเก่าที่ยังไม่เคยตั้ง: ซ่อมเสร็จ รอรับ = ผ่าน · ซ่อมไม่ผ่าน รอคืน = คืน) ตรงกับ BILL_REPRES ในแอป
function repRes_(t) {
  const s = t.sync || {}, r = Object.assign({}, s.result || {}), has = n => (t.statuses || []).some(x => x.name === n);
  if (!s.r2) { if (has('ซ่อมเสร็จ รอรับ') && r['ซ่อมเสร็จ รอรับ'] == null) r['ซ่อมเสร็จ รอรับ'] = 'ผ่าน'; if (has('ซ่อมไม่ผ่าน รอคืน') && r['ซ่อมไม่ผ่าน รอคืน'] == null) r['ซ่อมไม่ผ่าน รอคืน'] = 'คืน'; }
  return r;
}
// ผลซ่อมที่จะส่ง: ตามสถานะ · สถานะจบที่ไม่มีผลซ่อม (ลูกค้ารับแล้ว/คืนเครื่องแล้ว — ข้ามขั้นซ่อมเสร็จ) = ผลจากสถานะก่อนหน้าในประวัติบิล
// ไม่มี = ชื่อมีคำว่า คืน → คืน · อื่นๆ → ผ่าน · ยกเลิก/ลบแล้ว ไม่ส่ง
function repResFor_(t, b) {
  const R = repRes_(t); if (R[b.st]) return R[b.st];
  if (!b.done || /ยกเลิก/.test(b.st) || b.st === DEL_ST) return '';
  const L = (logsFor_([b.no])[b.no] || []).slice().reverse(), hit = L.find(x => R[x.to]);
  return hit ? R[hit.to] : /คืน/.test(b.st) ? 'คืน' : 'ผ่าน';
}
// แถวของบิลนี้ในแท็บประวัติซ่อม (คอลัมน์ อ้างอิง = "บิล <เลข>" หรือมีข้อความลบนำหน้า "… · บิล <เลข>")
function repRowByBill_(sh, H, no) {
  const c = H['อ้างอิง'], n = sh.getLastRow() - 1; if (c == null || n < 1 || !no) return -1;
  const want = 'บิล ' + no, hits = sh.getRange(2, c + 1, n, 1).createTextFinder(want).findAll();
  for (let i = hits.length - 1; i >= 0; i--) { const x = s_(hits[i].getValue()); if (x === want || x.slice(-want.length - 3) === ' · ' + want) return hits[i].getRow(); }
  return -1;
}
/** ส่งบิลซ่อมย้อนหลังเข้าแอปหลัก (แท็บ ประวัติซ่อม): บิลที่ถึงสถานะผลซ่อมแล้วแต่ยังไม่ได้ส่ง/ส่งผิดพลาด
 *  กด Run ฟังก์ชันนี้ใน Apps Script ได้หลายรอบ (บิลที่ส่งแล้วมีรหัสงาน R-xxxxxx จะไม่ส่งซ้ำ) ดูผลที่ Execution log */

/* ---------- ส่งบิลสมาชิกเข้าชีทสมาชิก (ตาม work/members/BILL_LINK.md) ----------
   ต่อท้ายแถวในแท็บ "ใบสมัคร" ของไฟล์ "สมาชิก จาโมบาย" ตามชื่อหัวคอลัมน์ · ระบบสมาชิกนำเข้าเอง (จับคู่คนเดิม/เพิ่มคนใหม่)
   หาไฟล์จาก Script Property MEMBER_SHEET_ID หรือชื่อไฟล์ใน Drive · ไม่พบ = จด "รอส่งสมาชิก" (ไม่ทำให้ออกบิลล้ม) แล้วส่งตามทีหลังอัตโนมัติ/รัน backfillMembers
   ไม่ส่งเลขบัตรและรูปบัตร · แก้บิล = แถวใหม่เลขเดิม (ส่งเฉพาะเมื่อข้อมูลเปลี่ยน) · ยกเลิก/ลบบิล = แถวคำสั่ง ยกเลิก */
const MEM_WAIT = 'รอส่งสมาชิก', MEM_OK = 'ชีทสมาชิก';
function memTab_() {
  const P = PropertiesService.getScriptProperties(); let id = s_(P.getProperty('MEMBER_SHEET_ID')), ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) { const it = DriveApp.getFilesByName('สมาชิก จาโมบาย'); while (it.hasNext()) { const f = it.next(); if (f.isTrashed() || f.getMimeType() !== MimeType.GOOGLE_SHEETS) continue; ss = SpreadsheetApp.open(f); P.setProperty('MEMBER_SHEET_ID', f.getId()); break; } }
  return ss ? ss.getSheetByName('ใบสมัคร') : null;
}
function memRow_(t, b, cancel) {
  const M = t.sync.map || {}, v = k => fill_(t, b, M[k]);
  const raw = k => { const m = /^\{([^}|]+)\}$/.exec(s_(M[k])); const f = m && t.fields.find(x => x.label === m[1]); return f ? b.v[f.id] : ''; };
  const cons = [].concat(raw('ความยินยอม') || []).map(s_), has = re => cons.some(x => re.test(x));
  return { 'เลขที่ใบ': b.no, 'วันที่ยินยอม': Utilities.formatDate(new Date(b.sat || b.at), TZ, 'yyyy-MM-dd'), 'คำสั่ง': cancel ? 'ยกเลิก' : '',   // วันที่ยินยอม = วันที่กด เซ็นแล้ว
    'ชื่อจริง': v('ชื่อจริง'), 'นามสกุล': v('นามสกุล'), 'ชื่อเล่น': v('ชื่อเล่น'), 'วันเกิด': s_(raw('วันเกิด')), 'เบอร์ 1': v('เบอร์ 1').replace(/\D/g, ''), 'เบอร์ 2': v('เบอร์ 2').replace(/\D/g, ''), 'ไลน์': v('ไลน์'),
    'สถานะใบ': b.st, 'ยินยอมรับข่าวสาร': has(/ข่าว|โปร/) ? 'ใช่' : 'ไม่', 'ยินยอมเก็บข้อมูล': has(/เก็บข้อมูล|สมาชิก/) ? 'ใช่' : 'ไม่', 'ยินยอมใบหน้า': has(/ใบหน้า/) ? 'ใช่' : 'ไม่', 'ผู้ออกใบ': s_(b.by) };
}
function syncMember_(t, b) {
  const cancel = /ยกเลิก|ลบแล้ว/.test(b.st);
  if (!cancel && !b.done) return 'รอเซ็น · ส่งชีทสมาชิกเมื่อกด เซ็นแล้ว';   // ความยินยอม (รวมใบหน้า) นับเมื่อลูกค้าเซ็นกระดาษแล้วเท่านั้น
  const row = memRow_(t, b, cancel);
  const h = String(Math.abs(JSON.stringify(row).split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7))).slice(0, 8), tag = '#' + h;
  if (s_(b.ref).indexOf(MEM_OK) === 0 && s_(b.ref).indexOf(tag) > 0) return b.ref;   // ข้อมูลไม่เปลี่ยน ไม่ต่อแถวซ้ำ
  if (cancel && s_(b.ref).indexOf(MEM_OK) !== 0) return 'ยกเลิกก่อนส่งสมาชิก';   // ยังไม่เคยส่ง = ไม่ต้องส่งยกเลิก
  let sh = null; try { sh = memTab_(); } catch (e) { sh = null; }
  if (!sh) return MEM_WAIT + ' (ยังไม่มีไฟล์ สมาชิก จาโมบาย / แท็บ ใบสมัคร)';
  const H = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(s_); if (H.indexOf('เลขที่ใบ') < 0) return MEM_WAIT + ' (แท็บ ใบสมัคร ไม่มีหัวคอลัมน์ เลขที่ใบ)';
  const out = H.map(k => { const x = row[k] == null ? '' : s_(row[k]); return /^[=+]/.test(x) ? "'" + x : x; }), r = sh.getLastRow() + 1;
  sh.getRange(r, 1, 1, H.length).setNumberFormat('@').setValues([out]);
  return MEM_OK + (cancel ? ' ยกเลิกแล้ว ' : ' แถว ' + r + ' ') + tag;
}
const memDue_ = (t, b) => !!(t.sync && t.sync.to === 'member');
function memResend_(t, sh, b) { if (memDue_(t, b)) trySync_(t, sh, b); return s_(b.ref); }   // บิลสมาชิก: แก้/เปลี่ยนสถานะ → ส่งแถวใหม่เมื่อข้อมูลเปลี่ยน
/** รันเองใน Apps Script (หรือทำเองตอนมีการบันทึกบิลสมาชิก): ส่งบิลสมาชิกที่ยัง "รอส่งสมาชิก" */
function backfillMembers() {
  let n = 0, bad = 0;
  tplAll_().filter(t => t.sync && t.sync.to === 'member').forEach(t => lock_(() => {
    const sh = ss_().getSheetByName(billTab_(t.code)); if (!sh || sh.getLastRow() < 3) return; const C = cols_(sh), v = sh.getRange(3, 1, sh.getLastRow() - 2, C.ids.length).getValues();
    v.forEach(r => { if (!s_(r[0])) return; const b = rowToBill_(t, r, C); if (s_(b.ref).indexOf(MEM_OK) === 0 || /ยกเลิก|ลบแล้ว/.test(b.st) || !b.done) return; trySync_(t, sh, b); if (s_(b.ref).indexOf(MEM_OK) === 0) n++; else bad++; });
  }));
  Logger.log('ส่งบิลสมาชิกแล้ว ' + n + ' ใบ · ยังไม่สำเร็จ ' + bad + ' ใบ'); return { n: n, bad: bad };
}
function memPending_() {   // ส่งบิลที่ค้าง "รอส่งสมาชิก" อย่างมากวันละไม่กี่ครั้ง (เรียกจาก save/status ของบิลสมาชิก)
  const c = CacheService.getScriptCache(); if (c.get('memPend')) return; c.put('memPend', '1', 3600);
  try { backfillMembers(); } catch (e) {}
}
function backfillRepair() {
  const t0 = Date.now(), out = { sent: 0, skip: 0, err: 0, left: 0, list: [] };
  tplAll_().filter(t => t.sync && t.sync.to === 'repair').forEach(t => lock_(() => {
    const sh = syncColsIfNeeded_(t), n = sh.getLastRow() - 2; if (n < 1) return;
    const C = cols_(sh), vals = sh.getRange(3, 1, n, sh.getLastColumn()).getValues(), R = repRes_(t);
    vals.forEach(row => {
      const b = rowToBill_(t, row, C); if (!b.no) return;
      if ((b.ref && !/ผิดพลาด/.test(b.ref)) || !(R[b.st] || (b.done && repResFor_(t, b)))) { out.skip++; return; }
      if (Date.now() - t0 > 270000) { out.left++; return; }   // กันเกินเวลา 6 นาที: เหลือไว้ Run รอบถัดไป
      trySync_(t, sh, b, true);
      if (/ผิดพลาด/.test(b.ref)) out.err++; else out.sent++;
      out.list.push(b.no + ' → ' + b.ref);
    });
  }));
  Logger.log('ส่งแล้ว ' + out.sent + ' · ผิดพลาด ' + out.err + ' · ข้าม ' + out.skip + ' · เหลือ (กด Run อีกรอบ) ' + out.left + '\n' + out.list.join('\n'));
  return out;
}
function syncRepair_(t, b) {
  const M = t.sync.map || {}, v = k => fill_(t, b, M[k]), res = repResFor_(t, b);
  if (!res) return null; // สถานะจบนี้ไม่ส่ง (เช่น ยกเลิก)
  const sh = SpreadsheetApp.openById(CFG.REPAIR_ID).getSheetByName('ประวัติซ่อม'); colOf_(sh, 'อ้างอิง'); colOf_(sh, 'ทุนประเมิน'); const H = hm_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]);
  { const er = repRowByBill_(sh, H, b.no); if (er > 0) { const id = s_(sh.getRange(er, H['รหัสงาน'] + 1).getValue()); updRepair_(t, b, id); return id; } }   // มีแถวของบิลนี้อยู่แล้ว = อัปเดต ไม่เพิ่มซ้ำ
  const rid = 'R-' + pad_(lastNum_(sh) + 1, 6), tm = Utilities.formatDate(new Date(), TZ, 'HHmmss');
  const pics = [], pf = t.fields.filter(f => f.label === M['รูปเครื่อง(ไฟล์)'])[0];
  if (pf && b.img[pf.id] && CFG.REPAIR_PHOTO_FOLDER_ID) {
    const fo = DriveApp.getFolderById(CFG.REPAIR_PHOTO_FOLDER_ID);
    b.img[pf.id].slice(0, 4).forEach((id, i) => { const n = rid + '.รูปเครื่อง.' + tm + (i ? '_' + (i + 1) : '') + '.jpg'; DriveApp.getFileById(id).makeCopy(n, fo); pics.push('ประวัติซ่อม_Images/' + n); });
  }
  const num = x => Math.max(0, Math.round(Number(String(x).replace(/,/g, '')) || 0));
  const df = t.fields.filter(f => f.label === String(M['วันที่'] || '').replace(/[{}]/g, ''))[0];
  const r = []; Object.keys(H).forEach(k => r[H[k]] = '');
  r[H['รหัสงาน']] = rid; r[H['วันที่']] = ymdBE_(df ? b.v[df.id] : ''); r[H['เวลา']] = Utilities.formatDate(new Date(), TZ, 'HH:mm:ss');
  r[H['คนซ่อม']] = v('คนซ่อม'); r[H['ชื่อลูกค้า']] = v('ชื่อลูกค้า'); r[H['เบอร์โทร']] = v('เบอร์โทร'); r[H['ยี่ห้อ']] = v('ยี่ห้อ').toUpperCase(); r[H['รุ่น']] = v('รุ่น').toUpperCase();
  r[H['ประเภทเครื่อง']] = v('ประเภทเครื่อง') || 'ลูกค้า'; r[H['อาการ']] = v('อาการ').replace(/\s*,\s*/g, ','); r[H['ผลซ่อม']] = res;
  r[H['ทุน']] = num(v('ทุน')); r[H['ราคาซ่อม']] = num(v('ราคาซ่อม')); r[H['รูปเครื่อง(ไฟล์)']] = pics.join(';'); r[H['หมายเหตุ']] = v('หมายเหตุ'); r[H['อ้างอิง']] = 'บิล ' + b.no; r[H['ทุนประเมิน']] = b.est && r[H['ทุน']] > 0 ? 'ใช่' : '';
  sh.appendRow(r); const lr = sh.getLastRow();
  sh.getRange(lr, H['วันที่'] + 1).setNumberFormat('dd/mm/yyyy'); sh.getRange(lr, H['เวลา'] + 1).setNumberFormat('hh:mm');
  if (r[H['เบอร์โทร']]) sh.getRange(lr, H['เบอร์โทร'] + 1).setNumberFormat('@').setValue(r[H['เบอร์โทร']]);
  return rid;
}

/* =====================================================================
   ฐานยี่ห้อ-รุ่นกลาง (อ่านอย่างเดียว) จากไฟล์ "ฐานยี่ห้อรุ่น จาโมบาย" ที่แอปหลักสร้าง (main/BrandModel.gs)
   ตรรกะคัด/เรียงคัดลอกจาก bmBuild_ ของแอปหลัก · ใช้แถว แอปออกบิล ในแท็บ ตั้งค่า (ว่าง = ค่ากลาง) · นับเฉพาะแอปนี้ = คอลัมน์ จำนำ
   ไฟล์: Script Property BM_SHEET_ID (ถ้าไม่ใส่ หาไฟล์จากชื่อใน Drive ของบัญชีที่รันสคริปต์)
   ===================================================================== */
const BM_ = {
  name: 'ฐานยี่ห้อรุ่น จาโมบาย', app: 'แอปออกบิล',
  t: { set: 'ตั้งค่า', br: 'ยี่ห้อ', md: 'รุ่น', mo: 'นับรายเดือน' },
  sorts: ['ใช้บ่อย มาก→น้อย', 'ใช้บ่อย น้อย→มาก', 'ใช้ล่าสุด', 'ชื่อ ก-ฮ', 'ลำดับเอง'], shows: ['ตามเกณฑ์', 'ปักหมุดแดง', 'ปักหมุดเหลือง', 'ซ่อน'], from: ['ทุกแอป', 'เฉพาะแอปนี้'], si: 0
};
const bmCl_ = x => s_(x).replace(/(^|[^\u0E01-\u0E2E\u0E31\u0E34-\u0E3A\u0E47-\u0E4E])[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]+/g, '$1').replace(/\s+/g, ' ').trim().toUpperCase();
const bmZ_ = x => bmCl_(x).replace(/[\s\-_.]/g, '');
const bmPin_ = v => v === 'ปักหมุดแดง' ? 2 : v === 'ปักหมุดเหลือง' || v === 'ปักหมุด' ? 1 : 0;   // แดง 2 > เหลือง 1 (ค่าเก่า ปักหมุด = เหลือง)
const bmMonth_ = ymd => { ymd = Number(ymd) || 0; if (!ymd) return 0; let y = Math.floor(ymd / 10000); if (y < 2400) y += 543; return y * 100 + Math.floor(ymd / 100) % 100; };
const bmYmd_ = ymd => { ymd = Number(ymd) || 0; if (!ymd) return 0; return Math.floor(ymd / 10000) < 2400 ? ymd + 5430000 : ymd; };
const bmMoNum_ = t => { const x = String(t).match(/(\d{4})\D?(\d{1,2})/); return x ? (+x[1] < 2400 ? +x[1] + 543 : +x[1]) * 100 + +x[2] : 0; };
const bmDNum_ = t => { if (t instanceof Date) return bmYmd_(+Utilities.formatDate(t, TZ, 'yyyyMMdd')); const x = String(t || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return x ? bmYmd_(+x[3] * 10000 + +x[2] * 100 + +x[1]) : 0; };
const bmNowMo_ = () => bmMonth_(+Utilities.formatDate(new Date(), TZ, 'yyyyMMdd'));
const bmMoBack_ = (now, n) => { const y = Math.floor(now / 100), m = now % 100 - n, yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12 + 1; return yy * 100 + mm; };
function bmFileId_() {
  const P = PropertiesService.getScriptProperties(), id = s_(P.getProperty('BM_SHEET_ID')); if (id) return id;
  const C = CacheService.getScriptCache(), hit = C.get('bmFid'); if (hit) return hit === '-' ? '' : hit;
  let f = ''; try { const it = DriveApp.getFilesByName(BM_.name); while (it.hasNext()) { const x = it.next(); if (x.getMimeType() === MimeType.GOOGLE_SHEETS && !x.isTrashed()) { f = x.getId(); break; } } } catch (e) {}
  C.put('bmFid', f || '-', f ? 21600 : 600); return f;
}
function bmRead_(ss) {
  const val = n => { const sh = ss.getSheetByName(n); return sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues() : []; };
  const B = {}, bAl = {}, M = {}, mAl = {};
  val(BM_.t.br).forEach(r => { const k = bmZ_(r[0]); if (!k || B[k]) return; B[k] = { name: bmCl_(r[0]), show: s_(r[1]) || BM_.shows[0], ord: r[2] === '' ? '' : Number(r[2]) || 0 }; s_(r[3]).split(',').forEach(a => { a = bmZ_(a); if (a && a !== k) bAl[a] = k; }); });
  const bk = x => { const k = bmZ_(x); return bAl[k] || k; };
  val(BM_.t.md).forEach(r => {
    const b = bk(r[0]), k = b + '|' + bmZ_(r[1]); if (!bmZ_(r[1]) || M[k]) return;
    M[k] = { b: b, name: bmCl_(r[1]), show: s_(r[2]) || BM_.shows[0], ord: r[3] === '' ? '' : Number(r[3]) || 0, al: s_(r[4]), last: bmDNum_(r[11]) };
    s_(r[4]).split(',').forEach(a => { a = bmZ_(a); if (a && b + '|' + a !== k) mAl[b + '|' + a] = k; });
  });
  return { B: B, M: M, bk: bk, mk: (b, m) => { const x = bk(b) + '|' + bmZ_(m); return mAl[x] || x; } };
}
function bmCfg_(ss) {   // แถว แอปออกบิล (ช่องว่าง = ใช้ค่ากลาง)
  const sh = ss.getSheetByName(BM_.t.set), v = sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 8).getValues() : [];
  const c = { mo: 6, min: 3, sort: BM_.sorts[0], nb: 12, nm: 24, from: BM_.from[0], fill: 0 }, keys = ['mo', 'min', 'sort', 'nb', 'nm', 'from', 'fill'];
  const take = r => r && keys.forEach((k, i) => { const x = r[i + 1]; if (x === '' || x == null) return; c[k] = k === 'fill' ? (s_(x) === 'ใช่' ? 1 : 0) : k === 'sort' || k === 'from' ? s_(x) : +x || 0; });
  take(v.find(r => s_(r[0]) === 'ค่ากลาง')); take(v.find(r => s_(r[0]) === BM_.app));
  return c;
}
function bmMonths_(ss, R) {
  const sh = ss.getSheetByName(BM_.t.mo), n = sh ? sh.getLastRow() - 1 : 0, out = {}; if (n < 1) return out;
  sh.getRange(2, 1, n, 7).getValues().forEach(r => {
    const b = bmZ_(r[0]), m = bmZ_(r[1]); if (!b && !m) return;
    const k = m ? R.mk(r[0], r[1]) : R.bk(r[0]) + '|', mo = bmMoNum_(r[2]); if (!mo) return;
    const o = out[k] = out[k] || {}, x = o[mo] = o[mo] || [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) x[i] += +r[3 + i] || 0;
  });
  return out;
}
function bmBuild_(ss) {
  const c = bmCfg_(ss), R = bmRead_(ss), mon = bmMonths_(ss, R), now = bmNowMo_(), from = c.mo ? bmMoBack_(now, c.mo) : 0;
  const si = c.from === BM_.from[1] ? BM_.si : undefined;
  const cnt = k => { const o = mon[k] || {}; let n = 0; Object.keys(o).forEach(mo => { if (+mo >= from) n += si === undefined ? o[mo][0] + o[mo][1] + o[mo][2] + o[mo][3] : o[mo][si]; }); return n; };
  const lastOf = k => { const o = mon[k] || {}; let l = 0; Object.keys(o).forEach(mo => { const x = o[mo]; if ((si === undefined ? x[0] + x[1] + x[2] + x[3] : x[si]) > 0 && +mo > l) l = +mo; }); return l; };
  const hidB = {}; Object.keys(R.B).forEach(k => { if (R.B[k].show === 'ซ่อน') hidB[k] = 1; });
  const M = [], bc = {}, bl = {};
  Object.keys(R.M).forEach(k => { const o = R.M[k]; if (o.show === 'ซ่อน' || hidB[o.b]) return; const n = cnt(k), last = Math.max(o.last ? bmMonth_(o.last) * 100 + o.last % 100 : 0, lastOf(k) * 100);
    M.push({ b: o.b, name: o.name, pin: bmPin_(o.show), ord: o.ord === '' ? 1e9 : o.ord, n: n, last: last, al: o.al }); bc[o.b] = (bc[o.b] || 0) + n; bl[o.b] = Math.max(bl[o.b] || 0, last); });
  Object.keys(mon).forEach(k => { const p = k.split('|'); if (!p[1] && !hidB[p[0]]) bc[p[0]] = (bc[p[0]] || 0) + cnt(k); });
  const B = Object.keys(R.B).filter(k => !hidB[k]).map(k => { const o = R.B[k]; return { k: k, name: o.name, pin: bmPin_(o.show), ord: o.ord === '' ? 1e9 : o.ord, n: bc[k] || 0, last: bl[k] || 0 }; });
  const srt = (a, b) => b.pin - a.pin || (c.sort === BM_.sorts[1] ? a.n - b.n : c.sort === BM_.sorts[2] ? b.last - a.last || b.n - a.n : c.sort === BM_.sorts[3] ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : c.sort === BM_.sorts[4] ? a.ord - b.ord || b.n - a.n : b.n - a.n) || (a.name < b.name ? -1 : 1);
  B.sort(srt); M.sort(srt); const bName = {}; B.forEach(x => bName[x.k] = x.name);
  const ok = x => x.pin || x.n >= c.min ? 1 : 0;
  B.forEach(x => x.ok = ok(x)); M.forEach(x => x.ok = ok(x));
  if (c.fill) { // เติมให้ครบจำนวนปุ่ม: ผ่านเกณฑ์ไม่พอ เอารายการถัดไป (ตามลำดับเรียง) มาเติมจนครบ
    let nb = B.filter(x => x.ok).length; B.forEach(x => { if (!x.ok && nb < c.nb) { x.ok = 1; nb++; } });
    const per = {}; M.forEach(x => { if (x.ok) per[x.b] = (per[x.b] || 0) + 1; }); M.forEach(x => { if (!x.ok && (per[x.b] || 0) < c.nm) { x.ok = 1; per[x.b] = (per[x.b] || 0) + 1; } });
  }
  return { c: c, B: B.map(x => [x.name, x.pin, x.ok, x.n]), M: M.filter(x => bName[x.b] || !R.B[x.b]).map(x => [bName[x.b] || x.b, x.name, x.pin, x.ok, x.n, x.al]) };
}
function bmList_(ver) {   // เวอร์ชัน = เวลาแก้ไฟล์ล่าสุด (แอปหลักนับใหม่/แก้ชีท → เปลี่ยนเอง) · ตรงกับที่เครื่องมี = same
  const id = bmFileId_(); if (!id) return { v: '0', none: 1 };
  const C = CacheService.getScriptCache();
  let v = C.get('bmV_' + id); if (!v) { try { v = String(DriveApp.getFileById(id).getLastUpdated().getTime()); } catch (e) { return { v: '0', none: 1, err: 'เปิดไฟล์ฐานยี่ห้อรุ่นไม่ได้' }; } C.put('bmV_' + id, v, 300); }
  if (ver && ver === v) return { v: v, same: 1 };
  try { const j = C.get('bmL_' + v); if (j) return JSON.parse(j); } catch (e) {}
  const out = bmBuild_(SpreadsheetApp.openById(id)); out.v = v;
  try { const j = JSON.stringify(out); if (j.length < 95000) C.put('bmL_' + v, j, 21600); } catch (e) {}
  return out;
}
