// JMBill หน้าใช้งานหลัก: ออกบิล / จัดการบิล / ประวัติบิล
(function () {
  const VERSION = 'v0.1.124';
  const NEED_SCRIPT = 'v0.1.123';   // เวอร์ชัน Code.gs ขั้นต่ำที่แอปนี้ต้องใช้ (เลื่อนเมื่อแก้ Code.gs)   // เลื่อนทุกครั้งที่แก้แอป
  const R = window.BillRender, cfg = window.JMB_CONFIG || {};
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const S = { tpls: [], bills: [], cur: localStorage.getItem('jmb.cur') || 'A', view: 'issue', user: localStorage.getItem('jmb.user') || '', since: '', loaded: false };
  let PRICE_ERR = '';
  let PAWN = { c: [], p: {} }; try { PAWN = JSON.parse(localStorage.getItem('jmb.pawnref') || 'null') || PAWN; if (PAWN.c.some(u => String(u[12] || '').length > 4)) { PAWN.c.forEach(u => { u[12] = String(u[12] || '').slice(-4); }); localStorage.setItem('jmb.pawnref', JSON.stringify(PAWN)); } } catch (e) {}   // เลขบัตรในรายชื่อเก็บแค่ 4 หลักท้าย
  let PAWN_AT = 0;
  let CU_IDX = null;
  let PRICES = {}; try { PRICES = JSON.parse(localStorage.getItem('jmb.prices') || '{}'); } catch (e) {}
  let MODELS = []; try { MODELS = JSON.parse(localStorage.getItem('jmb.models') || '[]'); } catch (e) {}
  let BM = null; try { BM = JSON.parse(localStorage.getItem('jmb.bm') || 'null'); } catch (e) {}   // ฐานยี่ห้อ-รุ่นกลางของร้าน {v,c,B,M} · null = ใช้ปุ่มแบบเดิม (MODELS)
  const FILES = {};      // id -> dataURL (รูปที่โหลดมาแล้ว)
  const IMGCACHE = {};   // src -> Image สำหรับตัววาด
  let form = null;       // ฟอร์มที่กำลังกรอก { tpl, bill(ถ้าแก้), v, img }
  const H = { q: { no: '', name: '', model: '' }, from: '', to: '', sort: 'd-1', st: '' }, M = { q: { no: '', name: '', model: '' }, st: '', sort: 'd-1' };

  // ---------- utils ----------
  function toast(msg, ms) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), ms || 2200); }
  // บิลจำนำ (ส่งข้อมูลไปชีทจำนำ) ที่ยังไม่มีแผ่น "สำเนาบัตร" → เติมจากแม่แบบเริ่มต้นให้ครั้งเดียว (ถ้าลบทิ้งแล้วบันทึก จะไม่เติมกลับ)
  function migTpls() {
    const d = (window.BILL_DEFAULTS || []).find(x => x.code === 'B'), sp = d && d.pages.find(p => p.id === 'p_sale'); if (!sp) return;
    (S.tpls || []).forEach(t => {
      if (!t.sync || t.sync.to !== 'pawn' || (t.mig && t.mig.sale) || !t.pages || t.pages.some(p => p.id === 'p_sale')) return;
      const q = JSON.parse(JSON.stringify(sp)), has = l => t.fields.some(f => f.label === l), imgs = t.fields.filter(f => f.type === 'image');
      const pic = (imgs.find(f => /บัตร/.test(f.label)) || {}).label; if (!pic) return;
      const map = (t.sync && t.sync.map) || {}, ren = s => String(s).replace(/\{([^}|]+)(\|[^}]*)?\}/g, (m, k, x) => { if (has(k) || /^(ผู้ออกบิล|เลขบิล|เวลาออกบิล)$/.test(k)) return m; const v = /^\{([^}|]+)\}$/.exec(String(map[k] || '').trim()); return v && has(v[1]) ? '{' + v[1] + (x || '') + '}' : m; });
      q.ifField = pic; q.els.forEach(e => { if (e.t === 'fimage') e.field = pic; if (e.text) e.text = ren(e.text); });
      t.pages.push(q); t.mig = Object.assign({}, t.mig, { sale: 1 });
    });
    // แม่แบบซ่อมเก่า: ตั้งผลซ่อมให้สถานะ ซ่อมเสร็จ/ซ่อมไม่ผ่าน (ส่งแอปหลักทันที) · บันทึกแม่แบบครั้งถัดไปจะจำค่านี้
    (S.tpls || []).forEach(t => { if (t.sync && t.sync.to === 'repair' && !t.sync.r2) { t.sync.result = window.BILL_REPRES(t); t.sync.r2 = 1; } });
    // แม่แบบซ่อมเดิม: ทุนอะไหล่ = ทุนแนะนำ (รุ่น+อาการ) · ราคาจริง เริ่มจากราคาประเมิน (แก้เองได้ · ปิดได้ในแม่แบบ)
    (S.tpls || []).forEach(t => {
      if (!t.sync || t.sync.to !== 'repair' || (t.mig && t.mig.cost)) return;
      const est = t.fields.find(f => f.type === 'money' && f.sug && !f.sug.k), cost = t.fields.find(f => f.type === 'money' && /ทุน/.test(f.label)), price = t.fields.find(f => f.type === 'money' && f.label === 'ราคาจริง');
      if (est && cost && !cost.sug) cost.sug = { m: est.sug.m, s: est.sug.s, k: 'c' };
      if (est && price && !price.copyFrom) price.copyFrom = est.id;
      t.mig = Object.assign({}, t.mig, { cost: 1 });
    });
  }
  function updCnt() { const t = tpl(), pend = t && t.manage ? S.bills.filter(b => b.tpl === t.code && !b.done).length : 0; $('cnt').hidden = !pend; $('cnt').textContent = pend; }
  function tpl(code) { return S.tpls.find(t => t.code === (code || S.cur)); }
  function todayISO(add) { const d = new Date(); d.setDate(d.getDate() + (add || 0)); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function defVal(f) { const m = /^today([+-]\d+)?$/.exec(f.def || ''); if (m) return todayISO(+(m[1] || 0)); return f.def || ''; }
  function stColor(t, name) { const s = t && t.statuses.find(s => s.name === name); return s && s.color || '#6b7280'; }
  // เลขบัตรประชาชนไม่เก็บเต็มในเครื่อง: เหลือ 4 หลักท้าย (•••••••••1234) · บิลที่ตัดเลขแล้ว (_m) ต้องดึงบิลเต็มจากเซิร์ฟเวอร์ก่อนแก้/ปริ้น
  const maskIdc = s => { const d = String(s || '').replace(/\D/g, ''); return d.length > 4 ? '•'.repeat(d.length - 4) + d.slice(-4) : String(s || ''); };
  function idcIds(t) {
    const out = new Set(); if (!t) return out; const c = pawnCfg(t); if (c && c.idc) out.add(c.idc.id);
    t.fields.forEach(f => { if (f.idcard && f.idcard.id) out.add(f.idcard.id); if (/เลขบัตร/.test(f.label) && f.type !== 'image') out.add(f.id); }); return out;
  }
  function maskBill(b) {
    if (b.pending || b._m) return b; const ids = idcIds(tpl(b.tpl)); let v = null;
    ids.forEach(id => { const x = b.v && b.v[id]; if (typeof x === 'string' || typeof x === 'number') { const d = String(x).replace(/\D/g, ''); if (d.length > 4) { v = v || Object.assign({}, b.v); v[id] = maskIdc(x); } } });
    return v ? Object.assign({}, b, { v, _m: 1 }) : b;
  }
  function saveCache() { try { localStorage.setItem('jmb.cache', JSON.stringify({ tpls: S.tpls, bills: S.bills.slice(-600).map(maskBill), since: S.since })); } catch (e) {} }
  function ov(html, cls) {
    const o = document.createElement('div'); o.className = 'ov'; o.innerHTML = '<div class="pop ' + (cls || '') + '">' + html + '</div>';
    o.addEventListener('click', e => { if (e.target === o) close(o); });
    $('layer').appendChild(o); o.querySelectorAll('[data-close]').forEach(b => b.onclick = () => close(o)); return o;
  }
  function close(o) { if (o && o.parentNode) o.parentNode.removeChild(o); }
  function busy(btn, on, txt) { if (!btn) return; if (on) { btn._t = btn.innerHTML; btn.disabled = true; btn.innerHTML = txt || 'กำลังบันทึก…'; } else { btn.disabled = false; if (btn._t) btn.innerHTML = btn._t; } }
  function field(t, label) { return t.fields.find(f => f.label === label); }
  function sumOf(t, b) { // ข้อมูลสรุปของบิล (ชื่อ เบอร์ รุ่น ยอด)
    const fv = test => { const f = t.fields.find(test); return f ? b.v[f.id] : ''; };
    const name = [fv(f => /^ชื่อ(ลูกค้า)?$/.test(f.label)), fv(f => f.label === 'นามสกุล')].filter(Boolean).join(' ');
    const tel = fv(f => f.type === 'phone');
    const item = [fv(f => f.label === 'ยี่ห้อ'), fv(f => /รุ่น|สินค้า/.test(f.label))].filter(Boolean).join(' ');
    const sym = fv(f => f.type === 'multi'); const mf = t.fields.find(f => f.type === 'money' && b.v[f.id]);
    return { name, tel, item, sym: [].concat(sym || []).join(', '), amt: mf ? R.money(b.v[mf.id]) : '', amtL: mf ? mf.label : '' };
  }
  function stripeColors(t, b) {
    const el = (t.pages[0] && R.pageEls(t, t.pages[0]) || []).find(e => e.t === 'stripe');
    const out = [t.color || '#999']; if (!el) return out;
    (el.parts || []).forEach(p => { if (p === '@แบบบิล') return; if (p === '@เลขบิล') { out.push(R.noColor(b.no)); return; } if (p === '@คิว') { out.push(R.qColor(b.q)); return; } const f = field(t, p); if (f && b.v[f.id]) [].concat(b.v[f.id]).slice(0, 3).forEach(v => out.push(R.optColor(f, v))); });
    return out;
  }
  const thDay = at => { const d = new Date(at), n = new Date(); return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate(); };   // ป้ายคิวแสดงเฉพาะบิลวันนี้
  // ---------- การ์ดบิล (ปรับหน้าตาได้ในหน้าแก้แม่แบบ แท็บ การ์ด: t.card) ----------
  const CARD_SHOW = { q: 1, strip: 1, st: 1, by: 0, quick: 1, tel: 1 };
  function cardCfg(t) { const c = t.card || {}; return { l1: c.l1 || '', l2: c.l2 || '', tags: c.tags || [], hl: c.hl !== false, show: Object.assign({}, CARD_SHOW, c.show || {}), quick: c.quick || null }; }
  function tagHit(t, b, r) {   // ป้ายเด่น: หัวข้อ r.f มีค่า r.v (ว่าง = มีค่าอะไรก็ได้/ติ๊ก)
    if (r.f === '@สถานะ') return b.st === r.v;
    const f = field(t, r.f); if (!f) return false; const x = b.v[f.id];
    if (x == null || x === '' || x === false || (Array.isArray(x) && !x.length)) return false;
    if (!r.v) return true; return [].concat(x).some(y => String(y) === r.v);
  }
const REP_QUICK = { 'รอซ่อม': ['ซ่อมเสร็จ รอรับ', 'ซ่อมไม่ผ่าน รอคืน'], 'รออะไหล่': ['ซ่อมเสร็จ รอรับ', 'ซ่อมไม่ผ่าน รอคืน'], 'กำลังซ่อม': ['ซ่อมเสร็จ รอรับ', 'ซ่อมไม่ผ่าน รอคืน'], 'ซ่อมเสร็จ รอรับ': ['ลูกค้ารับแล้ว', 'เครื่องไม่อยู่'], 'ซ่อมไม่ผ่าน รอคืน': ['คืนเครื่องแล้ว', 'เครื่องไม่อยู่'] };
  window.BILL_QUICK = (t, b) => quickSt(t, b, cardCfg(t));
  function quickSt(t, b, cfg) {   // ปุ่มเปลี่ยนสถานะลัด: ตั้งเองต่อสถานะ · ไม่ได้ตั้ง = สถานะถัดไป
    if (b.st === 'ลบแล้ว') return [];
    if (cfg.quick && cfg.quick[b.st]) return cfg.quick[b.st].filter(n => n !== b.st && t.statuses.some(x => x.name === n));
    if (t.sync && t.sync.to === 'repair' && REP_QUICK[b.st]) { const r = REP_QUICK[b.st].filter(n => t.statuses.some(x => x.name === n)); if (r.length) return r; }   // บิลซ่อม (ยังไม่ได้ตั้งเอง): ตามที่พี่กำหนด
    if (b.done) return [];
    const i = t.statuses.findIndex(x => x.name === b.st), nx = t.statuses[i + 1]; return nx ? [nx.name] : [];
  }
  function cardLine(t, b, txt) { return R.fill(t, b, txt).split(' · ').map(x => x.trim()).filter(x => x && x !== '฿' && !/^[-–]?\s*฿?$/.test(x)).join(' · '); }
  function cardHtml(t, b, age) {
    const s = sumOf(t, b), cfg = cardCfg(t), sh = cfg.show, cols = stripeColors(t, b);
    const refErr = b.st !== 'ลบแล้ว' && b.ref && /ผิดพลาด/.test(b.ref), wantSync = b.st !== 'ลบแล้ว' && window.BILL_SYNCNOW(t, b);
    const tags = cfg.tags.filter(r => r && r.f && tagHit(t, b, r)), hc = cfg.hl && tags.length ? tags[0].c || '#dc2626' : '';
    const l1 = cfg.l1 ? cardLine(t, b, cfg.l1) : [s.name, s.item, s.sym].filter(Boolean).join(' · ') + (s.amt ? ' · ' + s.amt + ' ฿' : '');
    const l2 = cfg.l2 ? cardLine(t, b, cfg.l2) : R.thDateTime(b.at) + (s.tel ? ' · ' + s.tel : '');
    const qs = sh.quick ? quickSt(t, b, cfg) : [], tel = sh.tel && s.tel ? String(s.tel).replace(/[^\d+]/g, '') : '';
    return '<div class="card' + (hc ? ' hl' : '') + '" data-no="' + esc(b.no) + '"' + (hc ? ' style="border-color:' + esc(hc) + ';box-shadow:inset 0 0 0 1px ' + esc(hc) + ';background:' + esc(R.hexA ? R.hexA(hc, 0.06) : '#fff') + '"' : '') + '>' +
      (sh.strip ? '<div class="strip">' + cols.map(c => '<i style="background:' + esc(c) + '"></i>').join('') + '</div>' : '') +
      (sh.st ? '<span class="badge" style="background:' + esc(stColor(t, b.st)) + '">' + esc(b.st) + '</span>' : '') + (b.pending ? ' <span class="pend">⏳ กำลังบันทึก</span>' : '') +
      tags.map(r => '<span class="ctag" style="background:' + esc(r.c || '#dc2626') + '">' + esc(r.t || r.v || r.f) + '</span>').join('') +
      (sh.q && b.q && thDay(b.at) ? '<span class="qn" style="background:' + esc(R.qColor(b.q)) + '">คิว ' + b.q + '</span>' : '') + '<span class="no">' + esc(b.no) + '</span> ' + (refErr || (wantSync && !b.ref) ? '<span class="warnb">ยังไม่ส่งแอปหลัก</span>' : '') +
      (l1 ? '<br>' + esc(l1) : '') +
      '<br><span class="sm">' + esc(l2) + (sh.by && b.by ? ' · ' + esc(b.by) : '') + (b.done ? '' : ' · ' + esc(ago(b.sat || b.at))) + '</span>' + (age ? ageTag(b) : '') +
      (qs.length || tel ? '<div class="cacts">' + qs.map(n => '<button type="button" class="cq" data-qs="' + esc(n) + '" style="--sc:' + esc(stColor(t, n)) + '">➜ ' + esc(n) + '</button>').join('') +
        (tel ? '<a class="ctel" href="tel:' + esc(tel) + '">📞 โทร</a>' : '') + '</div>' : '') + '</div>';
  }
  // ปุ่มบนการ์ด: ไม่เปิดหน้าบิล · เปลี่ยนสถานะลัด = ถ้าสถานะนั้นไม่ต้องกรอกอะไร บันทึกทันที
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('.card .ctel'); if (a) { e.stopPropagation(); return; }
    const q = e.target.closest && e.target.closest('.card [data-qs]'); if (!q) return;
    e.stopPropagation(); e.preventDefault();
    const card = q.closest('.card'), b = S.bills.find(x => x.no === card.dataset.no); if (!b || card.closest('.cprev')) return;
    const t = tpl(b.tpl), st = t.statuses.find(x => x.name === q.dataset.qs); if (!st) return;
    const o = statusForm(b, st.name);
    if (o && !fieldsFor(t, st.name).length) o.querySelector('#sok').click();   // ไม่มีช่องต้องกรอก → บันทึกเลย (หมายเหตุว่าง)
  }, true);
  function ageTag(b) {   // หน้าจัดการบิล: ค้างมากี่วันนับจากวันออกบิล · เกิน 7 วันเป็นสีแดง
    const d = Math.floor((Date.now() - new Date(b.at).getTime()) / 864e5);
    return d < 1 ? '' : '<span class="age' + (d > 7 ? ' old' : '') + '">ค้าง ' + d + ' วัน</span>';
  }
  function ago(iso) { const d = (Date.now() - new Date(iso).getTime()) / 864e5; return d < 1 ? 'วันนี้' : Math.floor(d) + ' วันแล้ว'; }

  // ---------- boot ----------
  async function boot() {
    if (/[?&]station\b/.test(location.search) && window.Station) return window.Station.start();   // คอมที่ร้าน: หน้าเครื่องปริ้นกลาง
    $('ver').textContent = VERSION; if (window.API.DEMO) $('demo').hidden = false;
    try { const c = JSON.parse(localStorage.getItem('jmb.cache') || 'null'); if (c && c.tpls) { S.tpls = c.tpls; migTpls(); S.bills = c.bills || []; S.since = c.since; S.loaded = true; if (S.bills.some(b => !b._m && maskBill(b) !== b)) saveCache(); } } catch (e) {}   // เครื่องที่เคยเก็บเลขเต็ม: ตัดทันทีหลังอัปเดต
    const pm = new URLSearchParams(location.search).get('print'); if (pm) { printMode(pm.toUpperCase()); return; }
    bindChrome(); draw();
    await qLoad();
    await reload();
    if (!S.user && window.API.DEMO) askUser();   // ใช้จริง: ชื่อมาจากหน้าเข้าใช้งาน
  }
  function vnum(v) { return String(v || '').replace(/[^\d.]/g, '').split('.').reduce((a, x) => a * 1000 + (+x || 0), 0); }
  function showVer(sv) {
    showVer.sv = sv; const el = $('ver'), old = !window.API.DEMO && (!sv || vnum(sv) < vnum(NEED_SCRIPT));
    el.innerHTML = 'แอป ' + esc(VERSION) + '<br><span class="' + (old ? 'vold' : '') + '">สคริปต์ ' + esc(sv || 'เก่า') + '</span>';
    el.title = old ? 'Code.gs ใน Apps Script ยังไม่อัปเดต ต้องเป็น ' + NEED_SCRIPT + ' ขึ้นไป (วางไฟล์ใหม่ แล้ว Deploy > New version)' : '';
    if (old && !showVer.warned) { showVer.warned = 1; toast('สคริปต์ (Code.gs) ยังเป็นรุ่นเก่า ต้องอัปเดตเป็น ' + NEED_SCRIPT, 6000); }
  }
  // ดึงบิลใหม่เมื่อกลับเข้าแอป (ซ่อนไว้เกิน 1 นาที) และทุก 3 นาทีถ้าเปิดหน้ารายการค้างไว้ → เห็นสิ่งที่เครื่องอื่นแก้
  // แบบเบา: ไม่วาดหน้าออกบิลใหม่ (ไม่ให้ช่องที่กำลังพิมพ์หาย) และไม่วาดทับตอนเปิดป๊อปอัพอยู่
  let hidAt = 0, lastLoad = Date.now(), reloading = false;
  const idle = () => S.view !== 'issue' && !$('layer').childElementCount && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
  async function softReload() { if (reloading || !S.loaded || !S.user) return; reloading = true; try { await reload(true); } finally { reloading = false; } }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { hidAt = Date.now(); return; } if (hidAt && Date.now() - hidAt > 60000) softReload(); });
  setInterval(() => { if (!document.hidden && idle() && Date.now() - lastLoad > 170000) softReload(); }, 30000);
  async function reload(soft) {
    try { lastLoad = Date.now();
      const r = await API.call('init'); S.tpls = r.tpls; migTpls(); const pend = S.bills.filter(b => b.pending && Q.some(q => qBno(q) === b.no)); S.bills = r.bills.map(x => pend.find(p => p.no === x.no) || x).concat(pend.filter(b => !r.bills.some(x => x.no === b.no))); S.since = r.since; S.loaded = true; saveCache(); setZones(r.zones); showVer(r.sv); setTimeout(stCheck, 300);
      if (!tpl() && S.tpls.length) S.cur = S.tpls[0].code;
      if (soft) { if (idle()) draw(); else updCnt(); return; }
      draw(); loadModels();
    } catch (e) { if (soft) return; S.loaded = true; draw(); toast('โหลดข้อมูลไม่สำเร็จ: ' + e.message, 4000); }
  }
  async function loadModels() {
    loadPawnRef(true);
    if (S.tpls.some(t => t.fields.some(f => f.sug))) API.call('prices').then(p => { if (p && typeof p === 'object') { PRICES = p; PRICE_ERR = ''; localStorage.setItem('jmb.prices', JSON.stringify(p)); document.querySelectorAll('.mchips').forEach(x => { const i = x.parentNode.querySelector('.mm'); if (i) i.dispatchEvent(new Event('input')); }); } }).catch(e => { PRICE_ERR = e.message; });
    if (!S.tpls.some(t => t.fields.some(f => f.type === 'model'))) return;
    const reChips = () => document.querySelectorAll('.mchips').forEach(x => { const i = x.parentNode.querySelector('.mm'); if (i) i.dispatchEvent(new Event('input')); });
    try { const r = await API.call('bmList', { ver: BM && BM.v || '' }); if (r && r.B && r.M) { BM = r; localStorage.setItem('jmb.bm', JSON.stringify(r)); reChips(); } else if (r && r.none) { BM = null; localStorage.removeItem('jmb.bm'); } } catch (e) {}
    if (BM) return;
    try { const m = await API.call('models'); if (Array.isArray(m)) { MODELS = m; localStorage.setItem('jmb.models', JSON.stringify(m)); document.querySelectorAll('.mchips').forEach(x => { const i = x.parentNode.querySelector('.mm'); if (i) i.dispatchEvent(new Event('input')); }); } } catch (e) {}
  }
  function bindChrome() {
    document.querySelectorAll('#nav button[data-v]').forEach(b => b.onclick = () => { S.view = b.dataset.v; draw(); window.scrollTo(0, 0); });
    $('modeBtn').onclick = () => { const n = modeNext(); if (!n) return; S.cur = n.code; localStorage.setItem('jmb.cur', S.cur); form = null; draw(); window.scrollTo(0, 0); };   // ปุ่มสลับแบบบิล (จำนำ ↔ ซ่อม) ซ้ายล่าง
    $('tplBtn').onclick = e => tplMenu(e.currentTarget);
    $('gear').onclick = () => askPin(pin => loadEditor().then(() => window.Editor.open({ S, pin, tpls: S.tpls, cur: S.cur, onSaved: (t, removed) => {
      if (removed) S.tpls = S.tpls.filter(x => x.code !== removed); else S.tpls = S.tpls.filter(x => x.code !== t.code).concat([t]).sort((a, b) => a.code < b.code ? -1 : 1);
      if (t && !removed) S.cur = t.code; if (!tpl() && S.tpls[0]) S.cur = S.tpls[0].code;
      saveCache(); form = null; draw();
    } })).catch(e => toast('เปิดหน้าแก้แม่แบบไม่ได้: ' + e.message, 4000)));
  }
  // หน้าแก้แม่แบบ (ไฟล์ใหญ่ ใช้แค่แอดมิน) โหลดตอนกดเฟืองครั้งแรก
  function loadEditor() {
    if (window.Editor) return Promise.resolve();
    return loadEditor.p = loadEditor.p || new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'js/editor.js'; sc.onload = ok; sc.onerror = () => { loadEditor.p = null; no(new Error('โหลดไฟล์ไม่สำเร็จ ลองใหม่')); }; document.head.appendChild(sc); });
  }
  function tplMenu(btn) {
    const m = document.createElement('div'); m.className = 'menu';
    const r = btn.getBoundingClientRect(); m.style.top = (r.bottom + 6) + 'px'; m.style.right = Math.max(8, innerWidth - r.right) + 'px';
    m.innerHTML = S.tpls.map(t => '<button data-c="' + t.code + '" class="' + (t.code === S.cur ? 'on' : '') + '"><span class="tag" style="background:' + esc(t.color) + '">' + t.code + '</span>' + esc(t.name) + (t.code === S.cur ? ' ✓' : '') + '</button>').join('') +
      (window.IdCard && S.tpls.some(t => t.fields.some(f => idcardOf(t, f))) ? '<button data-zn="1">🪪 กรอบอ่านบัตร (แอดมิน)</button>' : '') + '<button data-u="1">👤 ผู้ใช้: ' + esc(S.user || '-') + '</button>';
    const bg = document.createElement('div'); bg.style.cssText = 'position:fixed;inset:0;z-index:59';
    const done = () => { bg.remove(); m.remove(); };
    bg.onclick = done; document.body.append(bg, m);
    m.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { done(); if (S.cur !== b.dataset.c) { S.cur = b.dataset.c; localStorage.setItem('jmb.cur', S.cur); form = null; draw(); } });
    { const zb = m.querySelector('[data-zn]'); if (zb) zb.onclick = () => { done(); askPin(pin => zoneSet(pin), '🪪 กรอบอ่านบัตร', 'ใส่รหัสแอดมินเพื่อปรับกรอบอ่านบัตร'); }; }
    m.querySelector('[data-u]').onclick = () => { done(); if (window.API.DEMO) { askUser(); return; } if (confirm('เปลี่ยนผู้ใช้? ต้องใส่ชื่อและรหัสใหม่')) { localStorage.removeItem('jmb.ses'); location.reload(); } };   // ใช้จริง: เปลี่ยนผู้ใช้ = ออกแล้วเข้าใหม่
  }
  window.addEventListener('jmb-user', e => { S.user = e.detail; draw(); });   // เข้าใช้งานสำเร็จ → ชื่อผู้ออกบิล
  function askUser() {
    const o = ov('<h3>ชื่อผู้ใช้</h3><div class="hint">ชื่อนี้จะขึ้นเป็น "ผู้ออกบิล" และอยู่ในประวัติสถานะ (จำไว้ในเครื่องนี้)</div><div class="f" style="margin-top:8px"><input type="text" id="un" value="' + esc(S.user) + '" placeholder="เช่น ภพ"></div><button class="btn p" id="unok" style="width:100%">ตกลง</button>');
    const i = o.querySelector('#un'); setTimeout(() => i.focus(), 50);
    const ok = () => { const v = i.value.trim(); if (!v) { i.focus(); return; } S.user = v; localStorage.setItem('jmb.user', v); close(o); draw(); };
    o.querySelector('#unok').onclick = ok; i.onkeydown = e => { if (e.key === 'Enter') ok(); };
  }
  // กรอบอ่านบัตร (แอดมินตั้ง เก็บที่ Apps Script ใช้ทุกเครื่อง · จำในเครื่องไว้ใช้ตอนเน็ตช้า)
  let ZN = null; try { ZN = JSON.parse(localStorage.getItem('jmb.zones') || 'null'); } catch (e) {}
  function setZones(z) { if (z === undefined) return; ZN = z || null; try { ZN ? localStorage.setItem('jmb.zones', JSON.stringify(ZN)) : localStorage.removeItem('jmb.zones'); } catch (e) {} }
  let PINOK = null;
  const pinNow = () => PINOK && Date.now() - PINOK.at < 15 * 60e3 ? PINOK.pin : '';
  const idTpl = t => !!(t && ((t.sync && t.sync.to === 'pawn') || t.fields.some(f => f.type === 'image' && f.idcard)));   // แบบบิลที่มีรูปบัตร (จำนำ / สมาชิก)
  const oldPawn = b => { const t = tpl(b.tpl); return idTpl(t) && Date.now() - new Date(b.at).getTime() > 864e5; };   // บิลที่มีรูปบัตร ออกเกิน 24 ชม.
  function askPin(cb, ttl, hint) {
    if (window.API.DEMO && !cfg.EDIT_PIN) { cb(''); return; }   // ใช้จริง: ต้องใส่รหัสแอดมินทุกครั้ง (ตรวจที่ Apps Script)
    if (PINOK && Date.now() - PINOK.at < 15 * 60e3) { PINOK.at = Date.now(); cb(PINOK.pin); return; }   // เพิ่งใส่รหัสถูกไม่เกิน 15 นาที ไม่ต้องถามซ้ำ (ไม่ต้องรอเช็คกับสคริปต์)
    const o = ov('<h3>' + esc(ttl || '⚙ แก้แม่แบบ') + ' <button class="x" data-close>✕</button></h3><div class="hint">' + esc(hint || 'ใส่รหัสแอดมินเพื่อเข้าปรับแม่แบบ') + '</div><div class="f" style="margin-top:8px"><input type="tel" id="pin" inputmode="numeric" autocomplete="off" style="letter-spacing:8px;text-align:center;font-size:22px"></div><div class="row"><button class="btn" data-close>ยกเลิก</button><button class="btn p" id="pinok">เข้า</button></div>');
    const i = o.querySelector('#pin'); setTimeout(() => i.focus(), 50);
    const ok = async () => { const b = o.querySelector('#pinok'); busy(b, 1, 'ตรวจ…'); try { await API.call('checkPin', { pin: i.value.trim() }); PINOK = { pin: i.value.trim(), at: Date.now() }; close(o); cb(i.value.trim()); } catch (e) { busy(b, 0); toast(e.message); i.select(); } };
    o.querySelector('#pinok').onclick = ok; i.onkeydown = e => { if (e.key === 'Enter') ok(); };
  }

  // ---------- draw ----------
  // ปุ่มสลับซ้ายล่าง: สลับระหว่างแบบซ่อม (ส่งแอปซ่อม หรือรหัส A) กับแบบจำนำ (ส่งแอปจำนำ หรือรหัส B) · อยู่แบบอื่นกด = ไปจำนำ
  function modeNext() {
    const by = (to, code) => S.tpls.find(x => x.sync && x.sync.to === to) || S.tpls.find(x => x.code === code);
    const rep = by('repair', 'A'), pawn = by('pawn', 'B'), n = S.cur === (pawn && pawn.code) ? rep : pawn || rep;
    return n && n.code !== S.cur ? n : null;
  }
  function draw() {
    const t = tpl();
    $('tplBtn').innerHTML = t ? esc(t.code + ' ' + t.name) + ' ▾' : 'ไม่มีแม่แบบ';
    $('tplBtn').style.color = t ? t.color : ''; document.documentElement.style.setProperty('--c', '#ea580c'); document.documentElement.style.setProperty('--tc', t && t.color || '#ea580c'); { const tb = $('top'); if (tb) tb.style.background = t && t.color || ''; const mt = document.querySelector('meta[name=theme-color]'); if (mt) mt.content = t && t.color || '#ea580c'; }   // แถบหัวแอป = สีประจำแบบบิล
    document.querySelectorAll('#nav button[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === S.view));
    { const mb = $('modeBtn'), n = modeNext(); mb.hidden = !n; if (n) mb.innerHTML = '<b><span class="mtag" style="background:' + esc(n.color) + '">' + esc(n.code) + '</span></b>⇄ ' + esc(n.name); }
    updCnt();
    $('ttl').textContent = { issue: 'ออกบิล' + (t ? t.name : ''), manage: 'จัดการบิล', history: 'ประวัติบิล' }[S.view];
    const m = $('main');
    if (!S.loaded) { m.innerHTML = '<div class="loading">กำลังโหลด…</div>'; return; }
    if (!S.tpls.length) { drawSetup(m); return; }
    if (S.view === 'issue') drawIssue(m);
    else if (S.view === 'manage') drawManage(m);
    else drawHistory(m);
  }
  function drawSetup(m) {
    m.innerHTML = '<div class="panel" style="margin-top:20px"><h4>ยังไม่มีแม่แบบบิล</h4><p class="hint">กดติดตั้งแม่แบบเริ่มต้น 3 แบบ (A ซ่อม, B จำนำ, C มัดจำ) แล้วค่อยไปปรับในหน้าแม่แบบ ⚙</p><button class="btn p" id="seed">ติดตั้งแม่แบบเริ่มต้น</button></div>';
    $('seed').onclick = () => askPin(async pin => {
      toast('กำลังติดตั้ง…', 6000);
      try { for (const t of window.BILL_DEFAULTS) { const r = await API.call('tplSave', { pin, tpl: t, by: S.user, note: 'ติดตั้งแม่แบบเริ่มต้น' }); S.tpls.push(r); } S.cur = 'A'; saveCache(); toast('ติดตั้งแล้ว'); draw(); loadModels(); }
      catch (e) { toast('ไม่สำเร็จ: ' + e.message, 4000); }
    });
  }

  // ---------- ฟอร์ม (ออกบิล / แก้ไข / เปลี่ยนสถานะ) ----------
  function newForm(t, bill) {
    const v = {}, img = {};
    t.fields.forEach(f => {
      if (bill) { if (bill.v[f.id] != null) v[f.id] = JSON.parse(JSON.stringify(bill.v[f.id])); if (bill.img[f.id]) img[f.id] = bill.img[f.id].map(id => ({ id })); }
      else if (f.at.indexOf('@issue') >= 0) { const d = defVal(f); if (d) v[f.id] = f.type === 'multi' ? [d] : d; else if (f.type === 'passcode') v[f.id] = 'ไม่มีรหัส'; }
    });
    const man = {}; if (bill) t.fields.forEach(f => { if (f.sug && v[f.id] != null && v[f.id] !== '') man[f.id] = 1; });
    return { tpl: t.code, bill, v, img, man, est: bill && bill.est ? 1 : 0 };   // est = ทุนในบิลนี้เป็นทุนประเมิน (ระบบคิด 50% ให้ ยังไม่ใช่ทุนจริง)
  }
  const costF = t => t.fields.find(f => f.type === 'money' && f.sug && f.sug.k === 'c');
  const estOf = (t, st) => { const f = costF(t); return f && st.est && +String(st.v[f.id] == null ? '' : st.v[f.id]).replace(/,/g, '') > 0 ? 1 : 0; };
  function fieldsFor(t, stage) { return t.fields.filter(f => stage === '*' ? true : f.at.indexOf(stage) >= 0); }
  function remembered(t, f) { const s = new Set(); S.bills.filter(b => b.tpl === t.code).slice(-400).forEach(b => { const x = b.v[f.id]; if (x && typeof x === 'string') s.add(x); }); return [...s].slice(-60); }
  // หลายหัวข้อในบรรทัดเดียว: f.inl = อยู่บรรทัดเดียวกับหัวข้อก่อนหน้า · f.fw = สัดส่วนความกว้าง (ค่าเริ่ม 1)
  function rowsHtml(t, list, st) {
    const rows = []; list.forEach((f, i) => { if (!i || !f.inl) rows.push([]); rows[rows.length - 1].push(f); });
    return rows.map(r => r.length < 2 ? fieldHtml(t, r[0], st) : '<div class="frow" style="grid-template-columns:' + r.map(f => (f.fw || 1) + 'fr').join(' ') + '">' + r.map(f => fieldHtml(t, f, st)).join('') + '</div>').join('');
  }
  const dShow = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? +m[3] + '/' + +m[2] + '/' + String(+m[1] + 543).slice(-2) : '<span class="hint">เลือกวันที่</span>'; };
  function fieldHtml(t, f, st) {
    const v = st.v[f.id], id = 'f_' + f.id, req = f.req || f.reqIf ? ' <i>*</i>' : '';
    let h = '<div class="f' + (f.type === 'image' ? ' fimg' : '') + '" data-f="' + f.id + '"' + (f.noLabel ? ' title="' + esc(f.label) + '"' : '') + '><label for="' + id + '"' + (f.noLabel ? ' hidden' : '') + '>' + esc(f.label) + req + '</label>';
    const val = v == null ? '' : v;
    switch (f.type) {
      case 'textarea': h += '<textarea id="' + id + '">' + esc(val) + '</textarea>'; break;
      case 'date': h += '<div class="dwrap"><input type="date" id="' + id + '" value="' + esc(val) + '"' + (f.lock ? ' disabled' : '') + '><span class="dshow">' + dShow(val) + '</span></div>'; break;   // แสดง ว/ด/ปป เหมือนกันทุกเครื่อง (iPhone เดิมขึ้น "20 ธ.ค. 2569" กล่องเพี้ยน) · กดแล้วยังเปิดปฏิทินของเครื่อง
      case 'money': case 'number': { const pmOn = f.pm == null ? f.type === 'money' : f.pm, stp = +f.step || (f.type === 'money' ? 100 : 1);   // ปุ่ม − / + อยู่ในกล่องเดียวกับตัวเลข
        h += '<div class="mny' + (pmOn ? ' on' : '') + '"><input type="text" inputmode="decimal" id="' + id + '" value="' + esc(val !== '' && f.type === 'money' ? R.money(val) : val) + '">' + (pmOn ? '<button type="button" class="pm" data-step="-' + stp + '">−</button><button type="button" class="pm" data-step="' + stp + '">+</button>' : '') + '</div>' + (f.type === 'money' ? '<div class="hint psug" hidden></div>' : ''); break; }
      case 'phone': h += '<input type="tel" inputmode="tel" id="' + id + '" value="' + esc(val) + '" placeholder="0xx-xxx-xxxx">'; break;
      case 'imei': h += '<input type="text" inputmode="numeric" id="' + id + '" value="' + esc(val) + '">'; break;
      case 'select': case 'multi': {
        const sel = [].concat(val || []), opts = (f.opts || []).map(o => o.v), extra = sel.filter(x => opts.indexOf(x) < 0);
        h += '<div class="chips">' + (f.opts || []).map(o => '<button type="button" class="chip' + (sel.indexOf(o.v) >= 0 ? ' on' : '') + '" data-o="' + esc(o.v) + '">' + esc(o.v) + '</button>').join('') + '</div>';
        if (f.other) h += '<input type="text" class="other in" id="' + id + '" placeholder="' + (f.type === 'multi' ? 'อื่นๆ (คั่นด้วย ,)' : 'อื่นๆ พิมพ์เอง') + '" value="' + esc(extra.join(', ')) + '"' + (f.remember ? ' list="dl_' + f.id + '"' : '') + '>';
        break;
      }
      case 'image': {
        const list = st.img[f.id] || [], max = f.max || 4;
        // ปุ่มกล้อง/อัลบั้มเป็นไอคอนเล็กต่อท้ายชื่อหัวข้อ (กระชับ) · รูปที่เพิ่มแล้วแสดงด้านล่าง
        const idc = idcardOf(t, f) && list.length < max;
        if (idc) h = h.replace('<label for=', '<label hidden for=');
        h += idc ? '<span class="picbtns idbox"><span class="idcap">ดึงข้อมูลอัตโนมัติ</span><label class="pib idbig"><button type="button" class="idcam" title="ถ่ายบัตรด้วยกล้องที่มีกรอบ">' + 'ถ่ายบัตรประชาชน' + ' <span class="ico">📷</span></button><input type="file" accept="image/*" capture="environment" hidden></label><label hidden><input type="file" accept="image/*" hidden></label></span>' :
          '<span class="picbtns">' + (list.length < max ? '<label class="pib" title="ถ่ายรูป">' + (idcardOf(t, f) ? '<button type="button" class="idcam" title="ถ่ายบัตรด้วยกล้องที่มีกรอบ">📷</button>' : '📷') + '<input type="file" accept="image/*" capture="environment" hidden></label><label class="pib" title="เลือกจากอัลบั้ม">🖼<input type="file" accept="image/*" hidden ' + (max - list.length > 1 ? 'multiple' : '') + '></label>' : '') + '<span class="pic-n">' + list.length + '/' + max + '</span></span>' +
          (idcardOf(t, f) ? '<div class="hint idst" id="ids_' + f.id + '">' + esc(/^⏳/.test((st.ids && st.ids[f.id]) || '') ? st.ids[f.id] : '') + '</div>' : '') +
          (list.length ? '<div class="pics' + (idcardOf(t, f) ? ' idpics' : '') + '">' + list.map((p, i) => '<div class="pic" data-i="' + i + '" style="background-image:url(' + esc(p.data || FILES[p.id] || '') + ')">' + (p.id && !FILES[p.id] ? '<span class="hint" style="padding:6px;display:block">รูปเดิม</span>' : '') + '<span class="x">✕</span></div>').join('') + (idcardOf(t, f) ? '<button type="button" class="btn sm idre2">📷 ถ่ายใหม่</button>' : '') + '</div>' : '');
        break;
      }
      case 'passcode': {
        const pc = parsePass(val);
        h += '<div class="chips pcm">' + PC_MODES.map(m => '<button type="button" class="chip sm' + (pc.m === m ? ' on' : '') + '" data-pm="' + m + '">' + m + '</button>').join('') + '</div>';
        if (pc.m === 'ตัวเลข') h += '<input type="tel" inputmode="numeric" class="other in" id="' + id + '" value="' + esc(pc.c) + '" placeholder="เช่น 123456">';
        else if (pc.m === 'ตัวอักษร') h += '<input type="text" class="other in" id="' + id + '" value="' + esc(pc.c) + '" placeholder="พิมพ์รหัส" autocapitalize="off" autocorrect="off" spellcheck="false">';
        else if (pc.m === 'วาด') h += '<div class="patwrap"><div class="pat"><canvas></canvas></div><div><div class="hint">ลากนิ้วผ่านจุดตามลำดับ</div><div class="patseq">' + esc(pc.c || '-') + '</div><button type="button" class="btn sm pcl">ล้าง ↺</button></div></div>';
        break;
      }
      case 'model': {
        const p = modelParts(st, f);
        h += '<div class="mrow"><input type="text" class="mb" id="' + id + '" value="' + esc(p.b) + '" placeholder="ยี่ห้อ" autocapitalize="characters" autocomplete="off"><input type="text" class="mm" value="' + esc(p.m) + '" placeholder="รุ่น" autocapitalize="characters" autocomplete="off"></div><div class="mchips"></div>';
        break;
      }
      case 'calc': h += '<div class="calcv" id="' + id + '"></div>'; break;
      case 'check': h += '<label class="ckrow"><input type="checkbox" id="' + id + '"' + (val && val !== 'ไม่' ? ' checked' : '') + '><span>' + esc(f.hint || 'ใช่') + '</span></label>'; break;
      case 'signature': {
        const has = (st.img[f.id] || [])[0];
        h += '<div class="sig"><canvas></canvas><div class="ln"></div><button type="button" class="cl">ล้าง ↺</button></div>' + (has && has.id ? '<div class="hint">มีลายเซ็นเดิมแล้ว เซ็นใหม่เพื่อแทนที่</div>' : '');
        break;
      }
      default: h += '<input type="text" id="' + id + '" value="' + esc(val) + '"' + (f.remember ? ' list="dl_' + f.id + '"' : '') + '>';
    }
    if (f.remember && (f.type === 'text' || f.other)) h += '<datalist id="dl_' + f.id + '">' + remembered(t, f).map(x => '<option value="' + esc(x) + '">').join('') + '</datalist>';
    return h + '</div>';
  }
  function bindFields(root, t, st, list) {
    root._shw = [t, st]; if (!root._shwOn) { root._shwOn = 1; ['input', 'change', 'click'].forEach(ev => root.addEventListener(ev, () => setTimeout(() => { if (root._shw) refreshShow(root, root._shw[0], root._shw[1]); }, 0))); }
    list.forEach(f => {
      const box = root.querySelector('[data-f="' + f.id + '"]'); if (!box) return;
      const inp = box.querySelector('#f_' + f.id);
      if (f.type === 'select' || f.type === 'multi') {
        box.querySelectorAll('.chip').forEach(c => c.onclick = () => {
          const o = c.dataset.o;
          if (f.type === 'select') { const on = c.classList.contains('on'); box.querySelectorAll('.chip').forEach(x => x.classList.remove('on')); if (!on) c.classList.add('on'); if (inp) inp.value = ''; }
          else c.classList.toggle('on');
          readField(box, f, st); refreshReq(root, t, st, list);
        });
        if (inp) inp.oninput = () => { if (f.type === 'select' && inp.value) box.querySelectorAll('.chip').forEach(x => x.classList.remove('on')); readField(box, f, st); refreshReq(root, t, st, list); };
      } else if (f.type === 'image') {
        const cam = box.querySelector('.idcam');
        if (cam) cam.onclick = e => { e.preventDefault(); e.stopPropagation(); const fi = box.querySelector('input[capture]'); cardCam(async d => { if (f.idmask) d = await maskPop(d); (st.img[f.id] = st.img[f.id] || []).push({ data: d }); rerenderField(root, t, st, list, f); root.dispatchEvent(new Event('jmb-img')); idPop(root, t, st, list, f, d, () => { const c2 = root.querySelector('[data-f="' + f.id + '"] .idcam'); if (c2) c2.click(); }, st.afterId); st.afterId = null; }, why => { const o2 = ov('<h3>เปิดกล้องในแอปไม่ได้</h3><div class="hint">' + esc(why) + '</div><button class="btn p" id="fbc" style="width:100%;margin-top:10px">📷 ใช้กล้องปกติของเครื่อง</button>'); o2.querySelector('#fbc').onclick = () => { close(o2); if (fi) fi.click(); }; }, () => { const g = box.querySelector('input[type=file]:not([capture])'); if (g) g.click(); }); };
        box.querySelectorAll('input[type=file]').forEach(fi => fi.onchange = async () => { const files = [...fi.files].slice(0, (f.max || 4) - (st.img[f.id] || []).length); for (const file of files) { let d = await shrink(file); if (f.idmask && d) d = await maskPop(d, 1); (st.img[f.id] = st.img[f.id] || []).push({ data: d }); } rerenderField(root, t, st, list, f); root.dispatchEvent(new Event('jmb-img')); if (idcardOf(t, f) && files.length) readIdCard(root, t, st, list, f, st.img[f.id][st.img[f.id].length - 1].data); });
        const re2 = box.querySelector('.idre2');   // ช่องรูปบัตร: ถ่ายใหม่ = ลบรูปเดิมแล้วเปิดกล้องกรอบบัตร
        if (re2) re2.onclick = e => { e.preventDefault(); st.img[f.id] = []; rerenderField(root, t, st, list, f); root.dispatchEvent(new Event('jmb-img')); const c2 = root.querySelector('[data-f="' + f.id + '"] .idcam'); if (c2) c2.click(); };
        box.querySelectorAll('.pic .x').forEach(x => x.onclick = e => { e.preventDefault(); const i = +x.parentNode.dataset.i; st.img[f.id].splice(i, 1); rerenderField(root, t, st, list, f); });
      } else if (f.type === 'passcode') {
        box.querySelectorAll('[data-pm]').forEach(c => c.onclick = () => { const pc = parsePass(st.v[f.id]), m = c.dataset.pm; st.v[f.id] = m === 'ไม่มีรหัส' ? m : (pc.m === m ? st.v[f.id] : m + ': '); rerenderField(root, t, st, list, f); const i = root.querySelector('#f_' + f.id); if (i) i.focus(); });
        if (inp) inp.oninput = () => { st.v[f.id] = parsePass(st.v[f.id]).m + ': ' + inp.value.trim(); };
        const pat = box.querySelector('.pat');
        if (pat) patPad(pat, parsePass(st.v[f.id]).c, seq => { st.v[f.id] = 'วาด: ' + seq; box.querySelector('.patseq').textContent = seq || '-'; });
        const pcl = box.querySelector('.pcl'); if (pcl) pcl.onclick = () => { st.v[f.id] = 'วาด: '; rerenderField(root, t, st, list, f); };
      } else if (f.type === 'model') {
        const ib = box.querySelector('.mb'), im = box.querySelector('.mm');
        const upd = () => { readField(box, f, st); modelChips(box, f, st); priceSug(root, t, st, list); };
        ib.oninput = () => { st.mOpen = false; upd(); }; im.oninput = upd;
        ib.onblur = () => { ib.value = ib.value.trim().toUpperCase(); readField(box, f, st); };
        im.onblur = () => { im.value = im.value.trim().toUpperCase(); readField(box, f, st); };
        box.querySelector('.mchips').onclick = e => {
          const c = e.target.closest('[data-b],[data-m],[data-all]'); if (!c) return; e.preventDefault();
          if (c.dataset.b != null) { ib.value = c.dataset.b; im.value = ''; st.mOpen = false; upd(); im.focus(); }
          else if (c.dataset.m != null) { im.value = c.dataset.m; upd(); }
          else { st.mOpen = true; modelChips(box, f, st); }
        };
        modelChips(box, f, st);
      } else if (f.type === 'check') {
        if (inp) inp.onchange = () => { readField(box, f, st); refreshReq(root, t, st, list); };
      } else if (f.type === 'signature') {
        sigPad(box.querySelector('.sig'), d => { st.img[f.id] = d ? [{ data: d }] : (st.bill && st.bill.img[f.id] ? st.bill.img[f.id].map(id => ({ id })) : []); });
      } else if (inp) {
        inp.oninput = () => { readField(box, f, st); refreshCalc(root, t, st); };
        if (f.type === 'date') inp.oninput = inp.onchange = inp.onblur = () => { readField(box, f, st); const d = box.querySelector('.dshow'); if (d) d.innerHTML = dShow(inp.value); refreshCalc(root, t, st); };
        if (f.type === 'money' || f.type === 'number') box.querySelectorAll('[data-step]').forEach(b => b.onclick = () => { const n = Math.max(0, Math.round(((+inp.value.replace(/,/g, '') || 0) + +b.dataset.step) * 100) / 100); inp.value = f.type === 'money' ? R.money(n) : String(n); readField(box, f, st); (st.man = st.man || {})[f.id] = 1; if (f.sug && f.sug.k === 'c') st.est = 0; priceSug(root, t, st, list); refreshCalc(root, t, st); });
        if (f.type === 'money' && f.sug) {   // พิมพ์เองแล้ว = ไม่เติมค่าแนะนำทับอีก (ลบจนว่างก็ไม่เด้งกลับ · กดปุ่ม ใช้…แนะนำ ถ้าต้องการ)
          inp.addEventListener('input', () => { (st.man = st.man || {})[f.id] = 1; if (f.sug.k === 'c') st.est = 0; priceSug(root, t, st, list); });
          if (f.sug.k === 'c') inp.addEventListener('focus', () => { if ((!(st.man && st.man[f.id]) || st.est) && inp.value) { inp.value = ''; (st.man = st.man || {})[f.id] = 1; st.est = 0; readField(box, f, st); priceSug(root, t, st, list); } });   // กดแก้ทุนที่ระบบเติมให้ = ล้างช่องให้กรอกใหม่
        }
        else if (f.type === 'money' && list.some(x => x.sug && x.sug.k === 'c')) inp.addEventListener('input', () => { readField(box, f, st); priceSug(root, t, st, list); });   // ราคาจริงเปลี่ยน → ทุน 50% ตาม
        if (f.type === 'money') inp.onblur = () => { if (inp.value.trim() !== '' && !isNaN(+inp.value.replace(/,/g, ''))) inp.value = R.money(inp.value.replace(/,/g, '')); };
        if (f.type === 'phone') inp.onblur = () => { const d = inp.value.replace(/\D/g, ''); if (d.length === 10) inp.value = d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6); readField(box, f, st); };
      }
    });
    pawnAssist(root, t, st);
    refreshReq(root, t, st, list);
  }
  // อ่านบัตรประชาชน: เลขบัตร → ค้นลูกค้าจำนำเดิม (มี = ใช้ชื่อเดิม) ไม่มี = ใช้ชื่อจากรูป · ไม่ทับค่าที่ผู้ใช้พิมพ์เอง
  // ช่องรูปที่ตั้งอ่านบัตร (🪪) หรือชื่อหัวข้อมีคำว่า "บัตร" (แม่แบบที่สร้างเองก่อนมีฟังก์ชันนี้) → จับคู่ช่อง เลขบัตร/ชื่อ/นามสกุล/เบอร์ ให้เอง
  function idcardOf(t, f) {
    if (f.idcard) return f.idcard; if (f.type !== 'image' || !/บัตร/.test(f.label)) return null;
    const by = re => (t.fields.find(x => x.type !== 'image' && re.test(x.label)) || {}).id;
    return { id: by(/เลข.*บัตร|บัตรประ/), name: by(/^ชื่อ(ลูกค้า|ผู้ขายฝาก)?$/), sur: by(/นามสกุล/), tel: (t.fields.find(x => x.type === 'phone') || {}).id };
  }
  // ฟอร์มถูกวาดใหม่ระหว่างรออ่านบัตร (เช่น ข้อมูลโหลดเสร็จเบื้องหลัง) → ใช้ฟอร์มตัวใหม่บนจอ ไม่งั้นค่าที่กรอกไม่ขึ้น
  function liveRoot(root) { return root && !root.isConnected && root.id && document.getElementById(root.id) || root; }
  async function readIdCard(root, t, st, list, f, data) {
    const m = idcardOf(t, f) || {}, say = s => { (st.ids = st.ids || {})[f.id] = s; const el = root.querySelector('#ids_' + f.id); if (el) el.textContent = s; };
    st.auto = st.auto || {};
    const put = (fid, val) => { root = liveRoot(root); if (!fid || val == null || val === '') return; const tf = t.fields.find(x => x.id === fid); if (!tf) return; const cur = st.v[fid]; if (cur && cur !== st.auto[fid]) return; st.v[fid] = val; st.auto[fid] = val; if (root.querySelector('[data-f="' + fid + '"]')) rerenderField(root, t, st, list.indexOf(tf) >= 0 ? list : [tf], tf); };
    if (!window.IdCard) return;
    say('⏳ กำลังอ่านบัตร… (ครั้งแรกต้องโหลดตัวอ่าน อาจใช้เวลาสักครู่)');
    let r; try { r = await window.IdCard.read(data, p => { if (/load/i.test(p.status) && p.progress != null) say('⏳ กำลังโหลดตัวอ่านบัตร ' + Math.round(p.progress * 100) + '%'); }, ZN); } catch (e) { say('อ่านบัตรไม่สำเร็จ: ' + e.message + ' · กรอกเองได้'); return; }
    if (!r.id) { say('⚠ อ่านเลขบัตรไม่ได้ ลองถ่ายใหม่ให้ชัด ตรง ไม่สะท้อนแสง' + (r.name ? ' · ชื่อที่อ่านได้: ' + r.name + ' ' + r.sur : '')); put(m.name, r.name); put(m.sur, r.sur); refreshReq(root, t, st, list); return; }
    put(m.id, r.id); exFields(t, r.ex).forEach(x => put(x.id, x.val));
    say('✓ เลขบัตร ' + r.id + ' · กำลังค้นลูกค้าเดิม…');
    let c = null, ce = ''; try { c = await API.call('cust', { idc: r.id }); } catch (e) { ce = e.message; }
    if (c && (c.name || c.sur)) { put(m.name, c.name); put(m.sur, c.sur); put(m.tel, c.tel); if (c.cid && custById(c.cid)) custPick(root, t, st, c.cid, false); say('✓ เลขบัตร ' + r.id + ' · ลูกค้าเดิม ' + (c.cid || '') + ' ' + c.name + ' ' + c.sur + ' (ใช้ชื่อจากข้อมูลเดิม)'); }
    else { put(m.name, r.name); put(m.sur, r.sur); say('✓ เลขบัตร ' + r.id + (ce ? ' · ค้นลูกค้าเดิมไม่สำเร็จ (' + ce + ')' : ' · ลูกค้าใหม่') + ' ชื่อจากรูป: ' + ((r.name + ' ' + r.sur).trim() || '(อ่านไม่ได้)') + ' · ตรวจและแก้ให้ถูกนะคะ'); }
    if (r.sure && !r.sure.id) say('⚠ เลขบัตรอ่านได้ไม่ชัด ตรวจเลขให้ตรงกับบัตร · ' + st.ids[f.id]);
    refreshReq(root, t, st, list);
  }
  // ข้อมูลเสริมจากบัตร (วันเกิด/หมดอายุ/ที่อยู่) → ช่องในแบบบิลที่ชื่อตรงกัน · ช่องวันที่ใช้ ปปปป-ดด-วว
  const EXRE = { bd: /วันเกิด/, exp: /หมดอายุ.*บัตร|บัตร.*หมดอายุ/, addr: /^ที่อยู่/ };
  const exField = (t, k) => t.fields.find(x => x.type !== 'image' && EXRE[k].test(x.label));
  function exVal(tf, txt) { if (tf.type !== 'date') return txt; const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(txt).trim()); return d ? (+d[3] > 2400 ? d[3] - 543 : d[3]) + '-' + ('0' + d[2]).slice(-2) + '-' + ('0' + d[1]).slice(-2) : ''; }
  function exFields(t, ex) { return Object.keys(ex || {}).map(k => { const tf = exField(t, k); return tf && ex[k].txt ? { id: tf.id, val: exVal(tf, ex[k].txt) } : null; }).filter(x => x && x.val); }
  // ชื่อลูกค้าเดิมที่พยัญชนะตรงกันแต่สระ/วรรณยุกต์ต่าง (ตัวอ่านพลาดตรงนี้บ่อย) → เสนอให้แตะเลือก
  const bareTh = x => String(x || '').replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\s]/g, '');
  function likeNames(k, v) { const b = bareTh(v), n = {}; if (b.length < 2) return []; PAWN.c.forEach(u => { const x = String(u[k === 'name' ? 1 : 2] || '').trim(); if (x && x !== v && bareTh(x) === b) n[x] = (n[x] || 0) + 1; }); return Object.keys(n).sort((x, y) => n[y] - n[x]).slice(0, 3); }
  // วาดกรอบบนรูปบัตร แตะเลือก ลากย้าย ยืดที่มุม · Z = { คีย์: [ซ้าย,บน,กว้าง,สูง] } · end(k) = ปล่อยนิ้วหลังขยับ
  function zoneBoxes(w, Z, opt) {
    let sel = opt.sel || ''; const F = window.IdCard.FIELDS;
    const paint = () => { w.querySelectorAll('.zb').forEach(x => x.remove()); F.filter(f => Z[f.k]).forEach(f => { const z = Z[f.k], b = document.createElement('div'); b.className = 'zb' + (sel === f.k ? ' on' : ''); b.dataset.z = f.k; b.style.cssText = '--k:' + f.color + ';left:' + z[0] * 100 + '%;top:' + z[1] * 100 + '%;width:' + z[2] * 100 + '%;height:' + z[3] * 100 + '%'; if (sel === f.k) b.innerHTML = '<u data-c="tl"></u><u data-c="br"></u>'; w.appendChild(b); }); };
    w.onpointerdown = e => {
      const b = e.target.closest('.zb'); if (!b) return; e.preventDefault(); const k = b.dataset.z, c = e.target.dataset.c || '', r = w.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, z0 = Z[k].slice(); let mv = 0;
      if (sel !== k) { sel = k; paint(); if (opt.pick) opt.pick(k); }
      w.setPointerCapture(e.pointerId);
      w.onpointermove = ev => {
        const dx = (ev.clientX - x0) / r.width, dy = (ev.clientY - y0) / r.height; if (!mv && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return; mv = 1;
        const z = z0.slice(), cl = (v, a, y) => Math.max(a, Math.min(y, v));
        if (c === 'tl') { const X = cl(z0[0] + dx, 0, z0[0] + z0[2] - 0.05), Y = cl(z0[1] + dy, 0, z0[1] + z0[3] - 0.035); z[2] = z0[0] + z0[2] - X; z[3] = z0[1] + z0[3] - Y; z[0] = X; z[1] = Y; }
        else if (c === 'br') { z[2] = cl(z0[2] + dx, 0.05, 1 - z0[0]); z[3] = cl(z0[3] + dy, 0.035, 1 - z0[1]); }
        else { z[0] = cl(z0[0] + dx, 0, Math.max(0, 1 - z0[2])); z[1] = cl(z0[1] + dy, 0, Math.max(0, 1 - z0[3])); }
        Z[k] = z; paint();
      };
      w.onpointerup = w.onpointercancel = () => { w.onpointermove = w.onpointerup = w.onpointercancel = null; if (mv) opt.end(k); };
    };
    paint(); return { paint, select: k => { sel = k; paint(); } };
  }
  async function zoneTest(img, C, again, useImg) {
    const I = window.IdCard, o = ov('<h3>ผลทดสอบอ่านบัตร <button class="x" data-close>✕</button></h3><div class="idz"><img src="' + img + '"></div><div class="hint idpst" id="tst">⏳ กำลังอ่านบัตร…</div><div id="tsr"></div><div class="idbtm"><button class="btn" id="tsu">ใช้รูปนี้ปรับกรอบ</button><button class="btn p" id="tsa">📷 ทดสอบอีกใบ</button></div><div class="hint" style="margin-top:6px">ทดสอบเท่านั้น ไม่เก็บรูปและไม่บันทึกข้อมูลลูกค้า</div>');
    const q = x => o.querySelector(x), t0 = Date.now(); q('#tsa').onclick = () => { close(o); again(); }; q('#tsu').onclick = () => { close(o); useImg(img); };
    let r; try { r = await I.read(img, p => { if (/load/i.test(p.status) && p.progress != null && q('#tst')) q('#tst').textContent = '⏳ กำลังโหลดตัวอ่านบัตร ' + Math.round(p.progress * 100) + '%'; }, C); } catch (e) { q('#tst').textContent = 'อ่านไม่สำเร็จ: ' + e.message; return; }
    if (!o.parentNode) return; const sec = ((Date.now() - t0) / 1000).toFixed(1); let miss = 0, warn = 0;
    I.FIELDS.filter(f => r.z[f.k]).forEach(f => {
      const z = r.z[f.k], b = document.createElement('div'); b.className = 'zb'; b.style.cssText = 'pointer-events:none;--k:' + f.color + ';left:' + z[0] * 100 + '%;top:' + z[1] * 100 + '%;width:' + z[2] * 100 + '%;height:' + z[3] * 100 + '%'; q('.idz').append(b);
      const v = f.k === 'id' ? r.id : f.k === 'name' ? [r.pre, r.name, r.sur].filter(Boolean).join(' ') : r.ex[f.k].txt, full = f.k === 'name' ? r.name && r.sur : v, sure = f.k === 'id' ? r.sure.id : f.k === 'name' ? r.sure.name && r.sure.sur : true;
      if (!full) miss++; else if (!sure) warn++;
      const d = document.createElement('div'); d.className = 'idrow'; d.dataset.t = f.k; d.innerHTML = '<div class="idsrc"><s class="zdot" style="background:' + f.color + '"></s>' + f.label + ' <span class="idck ' + (full && sure ? 'ok' : 'wa') + '">' + (!full ? '⚠ อ่านไม่ครบ' : sure ? '✓ อ่านได้' : '⚠ อ่านแต่ละรอบไม่ตรงกัน') + '</span></div><img class="zcut" hidden><div class="ztx">' + esc(v || '-') + '</div>'; q('#tsr').append(d);
      I.cut(img, z, r.ang).then(u => { const i = d.querySelector('img'); i.src = u; i.hidden = false; }).catch(() => {});
    });
    q('#tst').textContent = (miss ? '⚠ อ่านไม่ครบ ' + miss + ' รายการ' : warn ? '⚠ อ่านได้ครบ มี ' + warn + ' รายการที่ไม่แน่ใจ' : '✓ อ่านได้ครบ') + ' · ใช้เวลา ' + sec + ' วินาที · เทียบตัวหนังสือกับภาพแต่ละแถว';
  }
  // หน้าตั้งกรอบอ่านบัตร (แอดมิน): เปิด/ปิดรายการ ลากกรอบบนบัตรตัวอย่าง ลองอ่าน แล้วบันทึกใช้ทุกเครื่อง · รูปที่เลือกมาลองไม่ถูกส่งออกจากเครื่อง
  function zoneSet(pin) {
    const I = window.IdCard; let C = I.zones(ZN), img = 'lib/idcard-sample.jpg', sel = 'name', run = 0;
    const o = ov('<h3>🪪 กรอบอ่านบัตร <button class="x" data-close>✕</button></h3><div class="idz"><img src="' + img + '"></div><div class="hint" style="margin:6px 0">แตะรายการ แล้วลากหรือยืดกรอบบนบัตร · ตั้งครั้งเดียวใช้ทุกเครื่อง</div><button class="btn g" id="ztest" style="width:100%;margin-bottom:8px">📷 ทดสอบอ่านบัตร</button><div class="zl"></div>' +
      '<div class="idrow" style="margin-top:8px"><div class="idsrc">ลองอ่านกรอบนี้</div><img class="zcut" id="zc"><div id="zt" class="ztx"></div></div>' +
      '<div class="idbtm"><label class="btn">เปลี่ยนรูปตัวอย่าง<input type="file" id="zimg" accept="image/*" hidden></label><button class="btn" id="zdf">คืนค่าเริ่มต้น</button></div><div class="idbtm"><button class="btn p" id="zsv">💾 บันทึกกรอบ</button></div>');
    const q = x => o.querySelector(x), w = q('.idz'); let Z, bx;
    o.addEventListener('click', e => { if (e.target === o) e.stopImmediatePropagation(); }, true);   // แตะพลาดนอกกรอบไม่ปิด
    const test = async () => {
      const n = ++run, k = sel; q('#zt').textContent = '⏳ กำลังอ่าน…'; try {
        q('#zc').src = await I.cut(img, Z[k]); const r = await I.readOne(img, k, Z[k], 0); if (n !== run || !o.parentNode) return;
        q('#zt').textContent = (k === 'id' ? r.id : k === 'name' ? [r.pre, r.name, r.sur].filter(Boolean).join(' ') : r.txt) || '⚠ อ่านไม่ได้ ลองขยับกรอบให้คลุมข้อความพอดี';
      } catch (e) { if (n === run) q('#zt').textContent = 'อ่านไม่สำเร็จ: ' + e.message; } };
    const draw2 = () => {
      Z = {}; I.FIELDS.forEach(f => { if (C[f.k].on) Z[f.k] = C[f.k].z; }); if (!Z[sel]) sel = 'name';
      q('.zl').innerHTML = I.FIELDS.map(f => '<div class="zi' + (f.k === sel ? ' on' : '') + '" data-k="' + f.k + '"><s style="background:' + f.color + '"></s><span>' + f.label + '</span>' + (f.must ? '<small class="hint">อ่านเสมอ</small>' : '<button type="button" class="zsw' + (C[f.k].on ? ' on' : '') + '" role="switch" aria-checked="' + !!C[f.k].on + '" aria-label="' + f.label + '"></button>') + '</div>').join('');
      q('.zl').querySelectorAll('.zi').forEach(r => r.onclick = e => { const k = r.dataset.k; if (e.target.closest('.zsw')) { C[k].on = C[k].on ? 0 : 1; if (C[k].on) sel = k; } else { if (!C[k].on) return toast('เปิดรายการนี้ก่อน'); sel = k; } draw2(); test(); });
      bx = zoneBoxes(w, Z, { sel, pick: k => { sel = k; q('.zl').querySelectorAll('.zi').forEach(r => r.classList.toggle('on', r.dataset.k === k)); test(); }, end: k => { C[k].z = Z[k].map(n => Math.round(n * 1000) / 1000); test(); } });
    };
    const useImg = d => { img = d; w.querySelector('img').src = d; test(); };
    q('#zimg').onchange = async e => { const fl = e.target.files[0]; e.target.value = ''; const d = fl && await shrink(fl); if (d) useImg(d); };
    // ทดสอบอ่านบัตร: ถ่าย/เลือกรูป แล้วอ่านครบทุกรายการที่เปิด ด้วยกรอบที่กำลังตั้งอยู่ (ยังไม่ต้องบันทึก) · ไม่เก็บรูป ไม่ค้น/ไม่บันทึกลูกค้า
    const pickImg = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = async () => { const d = i.files[0] && await shrink(i.files[0]); if (d) zoneTest(d, C, shoot, useImg); }; i.click(); };
    const shoot = () => cardCam(d => zoneTest(d, C, shoot, useImg), why => { const f = ov('<h3>เปิดกล้องในแอปไม่ได้</h3><div class="hint">' + esc(why) + '</div><button class="btn p" id="fbc" style="width:100%;margin-top:10px">📷 ถ่ายหรือเลือกรูปบัตร</button>'); f.querySelector('#fbc').onclick = () => { close(f); pickImg(); }; }, pickImg, C);
    q('#ztest').onclick = shoot;
    q('#zdf').onclick = () => { C = I.zones(null); draw2(); test(); };
    q('#zsv').onclick = async () => { const old = ZN, b = q('#zsv'); busy(b, 1); setZones(C); try { const r = await API.call('zoneSave', { pin, z: C, by: S.user }); setZones(r); close(o); toast('✓ บันทึกกรอบแล้ว ใช้ทุกเครื่อง'); } catch (e) { setZones(old); busy(b, 0); toast('บันทึกไม่สำเร็จ: ' + e.message, 4000); } };
    draw2(); test();
  }
  // ถ่ายบัตรจากกล้องมีกรอบ → ป๊อปอัพ "ข้อมูลจากบัตร": เลขบัตรที่อ่านได้ · ชื่อ-นามสกุล จากบัตร [ใช้ข้อมูลนี้] · จากประวัติ (ลูกค้าเดิม) [ใช้ข้อมูลนี้] · ถ่ายใหม่
  async function idPop(root, t, st, list, f, data, retake, onDone) {
    const m = idcardOf(t, f) || {};
    // แถวชื่อ: จากบัตร / จากประวัติ · มีทั้งสองแถว = แตะ "เลือก" · มีแถวเดียว = กรอก/แก้ได้เลย
    const row = (k, label) => '<div class="idrow" data-src="' + k + '"' + (k === 'hist' ? ' hidden' : '') + '><div class="idsrc">' + label + '</div><div class="idin"><div class="idc"><label>ชื่อ</label><input type="text" data-k="name" placeholder="ชื่อ" disabled></div><div class="idc"><label>นามสกุล</label><input type="text" data-k="sur" placeholder="นามสกุล" disabled></div>' +
      '<button type="button" class="pick" data-pick="' + k + '" hidden>เลือก</button></div>' + (k === 'card' ? '<div class="idalt" id="altname"></div><div class="idalt r" id="altsur"></div>' : '') + '</div>';
    const o = ov('<h3>ข้อมูลจากบัตร <button class="x" data-close>✕</button></h3><div class="idz"><img src="' + data + '"><div class="idpst">⏳ กำลังอ่านบัตร…</div></div>' +
      '<div class="f"><label>เลขบัตรประชาชน <span class="idck" id="ckid"></span></label><input type="tel" id="idno" disabled><div class="idalt" id="altid"></div></div>' + row('card', '🪪 จากบัตร') + row('hist', '📁 จากประวัติ') + '<div class="idex"></div>' +
      '<div class="f"><label>เบอร์โทร <span class="hint idth" hidden>(ไม่กรอกเบอร์ใหม่ = ใช้เบอร์ในประวัติ)</span></label><div class="idin"><input type="tel" id="idtold" placeholder="เบอร์ในประวัติ" readonly hidden><input type="tel" id="idtnew" placeholder="เบอร์โทร" disabled></div></div>' +
      '<div class="idbtm"><button class="btn" id="idre">📷 ถ่ายใหม่</button><button class="btn p" id="idsv" disabled>💾 บันทึกข้อมูลลูกค้า</button></div>');
    const q = s => o.querySelector(s), R2 = k => q('.idrow[data-src="' + k + '"]'), iv = (k, n) => R2(k).querySelector('[data-k="' + n + '"]');
    // ข้อความสถานะ: แถบบนรูปบัตร แสดงเฉพาะตอนกำลังอ่าน (⏳) · ใต้ปุ่มในฟอร์มเหมือนกัน
    const st1 = s => { const p = q('.idpst'); p.textContent = s; p.hidden = !/^⏳/.test(s); (st.ids = st.ids || {})[f.id] = s; const el = root.querySelector('#ids_' + f.id); if (el) el.textContent = /^⏳/.test(s) ? s : ''; };
    let hist = null, sel = 'card';
    const pickRow = k => { sel = k; ['card', 'hist'].forEach(x => { const r = R2(x), on = x === k; r.classList.toggle('idsel', on); r.querySelector('.pick').textContent = on ? '✓ เลือกแล้ว' : 'เลือก'; }); };
    o.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => pickRow(b.dataset.pick));
    const layout = () => {   // แถวไหนแสดง / ต้องเลือกไหม
      const cardOk = !!(iv('card', 'name').value || iv('card', 'sur').value), both = !!hist && cardOk;
      R2('hist').hidden = !hist; R2('card').hidden = !!hist && !cardOk;   // อ่านชื่อจากบัตรไม่ได้แต่มีประวัติ → ไม่ต้องแสดงแถวจากบัตร
      R2('card').querySelector('.idsrc').hidden = !hist; R2('card').classList.toggle('plain', !hist);
      o.querySelectorAll('.pick').forEach(b => b.hidden = !both);
      if (both) pickRow(sel); else { sel = hist ? 'hist' : 'card'; o.querySelectorAll('.idrow').forEach(r => r.classList.remove('idsel')); }
      const ht = !!(hist && hist.tel); q('#idtold').hidden = !ht; q('.idth').hidden = !ht; q('#idtnew').placeholder = ht ? 'เบอร์ใหม่' : 'เบอร์โทร';
    };
    const ready = () => { o.querySelectorAll('input,#idsv').forEach(i => i.disabled = false); layout(); };
    q('#idtnew').onblur = e => { const d = e.target.value.replace(/\D/g, ''); if (d.length === 10) e.target.value = d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6); };
    const put = (fid, val) => { root = liveRoot(root); if (!fid || !val) return; st.v[fid] = val; (st.auto = st.auto || {})[fid] = val; const tf = t.fields.find(x => x.id === fid); if (tf && root.querySelector('[data-f="' + fid + '"]')) rerenderField(root, t, st, list.indexOf(tf) >= 0 ? list : [tf], tf); };
    q('#idre').onclick = () => { const a = st.img[f.id] || [], i = a.findIndex(x => x.data === data); if (i >= 0) a.splice(i, 1); close(o); rerenderField(root, t, st, list, f); root.dispatchEvent(new Event('jmb-img')); retake(); };
    // บันทึกข้อมูลลูกค้า → แท็บลูกค้า ชีทจำนำ (ใหม่ = ได้รหัส C- · เดิม = อัปเดตเบอร์ และชื่อถ้าเลือกจากบัตร) + กรอกลงฟอร์ม
    q('#idsv').onclick = async () => {
      const idc = q('#idno').value.replace(/\D/g, ''), name = iv(sel, 'name').value.trim(), sur = iv(sel, 'sur').value.trim();
      const tn = q('#idtnew').value.trim(), to = q('#idtold').hidden ? '' : q('#idtold').value.trim(), tel = tn || to;
      if (!name) { toast('กรอกชื่อก่อน'); iv(sel, 'name').focus(); return; }
      if (idc && !(window.IdCard && IdCard.okId(idc))) { toast('เลขบัตรไม่ถูกต้อง ตรวจอีกครั้ง'); q('#idno').focus(); return; }
      // กรอกฟอร์มก่อน ปิดป๊อปอัพทันที แล้วบันทึกลูกค้าเบื้องหลัง (ป้ายหมุนมุมขวาบน)
      root = liveRoot(root); put(m.id, idc); put(m.name, name); put(m.sur, sur); put(m.tel, tel); o.querySelectorAll('.idex input').forEach(i => { const tf = exField(t, i.dataset.x); if (tf && i.value.trim()) put(tf.id, exVal(tf, i.value.trim())); });
      if (hist && hist.cid && custById(hist.cid)) custPick(root, t, st, hist.cid, false);
      close(o); refreshReq(root, t, st, list);
      custBg(API.call('custSave', { idc, name, sur, tel, cid: hist && hist.cid || '', upd: !!hist && sel === 'card' }));
      if (onDone) onDone();
    };
    if (!window.IdCard) { st1(''); toast('ตัวอ่านบัตรยังไม่พร้อม · พิมพ์เองในช่องได้', 4000); ready(); return; }
    let r; try { r = await window.IdCard.read(data, p => { if (/load/i.test(p.status) && p.progress != null) st1('⏳ กำลังโหลดตัวอ่านบัตร ' + Math.round(p.progress * 100) + '%'); }, ZN); }
    catch (e) { if (!o.parentNode) return; st1(''); toast('อ่านบัตรไม่สำเร็จ: ' + e.message + ' · พิมพ์เองในช่องได้ หรือถ่ายใหม่', 5000); ready(); return; }
    if (!o.parentNode) return;
    // อ่านได้มากกว่า 1 แบบ = ปุ่มให้เลือก เรียงจากซ้ำมากไปน้อย แบบแรกเลือกไว้ให้แล้ว · ตัวหนังสือเขียว = แนะนำ (ตรงกับชื่อลูกค้าเดิม)
    const opts = (box, inp, list, like, onPick, known) => {
      const L = list.concat(like.filter(x => list.indexOf(x) < 0)); box.innerHTML = ''; inp.oninput = () => mark();
      const mark = () => box.querySelectorAll('.chip').forEach(b => b.classList.toggle('on', b.dataset.v === inp.value));
      if (L.length > 1) L.forEach(v => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip sm' + (known && known(v) ? ' rec' : ''); b.dataset.v = v; b.textContent = v; b.onclick = () => { inp.value = v; mark(); if (onPick) onPick(v); }; box.append(b); }); mark();
    };
    const showId = () => {
      const i = q('#idno'), c = q('#ckid'), ok = r.id && r.sure.id; i.value = r.id || ''; i.placeholder = r.id ? '' : 'อ่านไม่ได้ พิมพ์เองหรือถ่ายใหม่'; c.textContent = ok ? '✓' : r.id ? '⚠ ตรวจเลข' : ''; c.className = 'idck ' + (ok ? 'ok' : 'wa');
      const L = (r.ids || []).slice(); if (r.id && L.indexOf(r.id) < 0) L.unshift(r.id); opts(q('#altid'), i, L, [], v => { r.id = v; lookup(); });
    };
    const showName = () => [['name', 'ชื่อ'], ['sur', 'นามสกุล']].forEach(([k, lb]) => { const i = iv('card', k); i.value = r[k] || ''; i.placeholder = r[k] ? lb : 'อ่านไม่ได้'; opts(q('#alt' + k), i, [r[k]].concat(r.alt && r.alt[k] || []).filter(Boolean), r[k] ? likeNames(k, r[k]) : [], null, v => PAWN.c.some(u => String(u[k === 'name' ? 1 : 2] || '').trim() === v)); });
    const showEx = k => {
      const F = window.IdCard.FIELDS.find(x => x.k === k), v = r.ex[k].txt || '', box = q('.idex'); let d = box.querySelector('[data-xb="' + k + '"]');
      if (!d) { d = document.createElement('div'); d.className = 'f'; d.dataset.xb = k; d.innerHTML = '<label>' + F.label + (exField(t, k) ? '' : ' <span class="hint">(แบบบิลนี้ไม่มีช่องนี้ จะไม่ถูกบันทึก)</span>') + '</label><input type="text" data-x="' + k + '" placeholder="' + (k === 'addr' ? 'อ่านไม่ได้ พิมพ์เองได้' : 'วัน/เดือน/ปี พ.ศ.') + '">'; box.append(d); }
      d.querySelector('input').value = v;
    };
    let lk = 0;
    const lookup = async () => {   // ค้นลูกค้าเดิมจากเลขบัตรที่อ่านได้ (อ่านเลขใหม่ = ค้นใหม่)
      const n = ++lk, done = () => { st1(''); ready(); }; hist = null; sel = 'card';
      if (!r.id) { done(); return; }
      st1('⏳ กำลังค้นประวัติลูกค้า…');
      let c = null, ce = ''; try { c = await API.call('cust', { idc: r.id }); } catch (e) { ce = e.message; }
      if (!o.parentNode || n !== lk) return;
      if (c && (c.name || c.sur)) { hist = c; R2('hist').querySelector('.idsrc').textContent = '📁 จากประวัติ ลูกค้าเดิม ' + (c.cid || ''); iv('hist', 'name').value = c.name || ''; iv('hist', 'sur').value = c.sur || ''; q('#idtold').value = c.tel || ''; sel = 'hist'; }
      else if (ce) toast('ค้นประวัติลูกค้าไม่สำเร็จ: ' + ce, 4000);
      done();
    };
    let rn = 0;
    zoneBoxes(q('.idz'), r.z, { end: async k => {   // ลากกรอบ = อ่านใหม่เฉพาะกรอบนั้น
      const n = ++rn; st1('⏳ อ่านกรอบ ' + window.IdCard.FIELDS.find(x => x.k === k).label + ' ใหม่…'); let x; try { x = await window.IdCard.readOne(data, k, r.z[k], r.ang); } catch (e) { st1(''); toast('อ่านไม่สำเร็จ: ' + e.message, 4000); return; }
      if (!o.parentNode) return;
      if (k === 'id') { r.id = x.id; r.ids = x.ids; r.sure.id = x.sure; showId(); lookup(); return; }
      if (k === 'name') { Object.assign(r, { pre: x.pre, name: x.name, sur: x.sur, alt: x.alt }); Object.assign(r.sure, x.sure); showName(); } else { r.ex[k] = x; showEx(k); }
      layout(); if (n === rn) st1('');
    } });
    showId(); showName(); Object.keys(r.ex).forEach(showEx);
    await lookup();
  }
  // บันทึกบิลที่มีแผ่น "ปริ้นเฉพาะเมื่อมีรูปบัตร" แต่ยังไม่มีรูป → ถาม: ถ่ายรูปบัตร / ใช้รูปเก่าของลูกค้า / ไม่ปริ้นรูปบัตร
  async function idAsk(root, t, st, list, f) {
    const m = idcardOf(t, f) || {}, val = k => String((m[k] && st.v[m[k]]) || '').trim(), resave = () => { const b = document.getElementById('sv'); if (b) b.click(); };
    const o = ov('<h3>🪪 ยังไม่มีรูปบัตรในบิลนี้ <button class="x" data-close>✕</button></h3><div class="hint ia-t" style="margin-bottom:8px">⏳ กำลังดูรูปบัตรเดิมของลูกค้า…</div><div class="ia-img"></div>' +
      '<button class="btn p" id="iacam" style="width:100%;margin-bottom:8px">📷 ถ่ายรูปบัตร</button><button class="btn" id="iaold" style="width:100%;margin-bottom:8px" hidden>🖼 ใช้รูปเก่า (ปริ้นแผ่นที่ 3 ด้วยรูปนี้)</button>' +
      '<button class="btn" id="iano" style="width:100%">ไม่ปริ้นรูปบัตร (บันทึกแล้วปริ้นแค่ลูกค้า/ร้าน)</button>');
    const q = s => o.querySelector(s), why = ' · แผ่นสำเนาบัตร (แผ่นที่ 3) ต้องมีรูปบัตรจึงจะปริ้น';
    q('#iano').onclick = () => { close(o); st.idAsked = 1; resave(); };
    q('#iacam').onclick = () => { close(o); st.idAsked = 1; st.afterId = resave; const c = root.querySelector('[data-f="' + f.id + '"] .idcam'); if (c) c.click(); else { const fi = root.querySelector('[data-f="' + f.id + '"] input[type=file]'); if (fi) fi.click(); } };
    const ask = { idc: val('id'), name: val('name'), sur: val('sur') };
    let c = null; try { c = (val('id') || val('name')) ? await API.call('custPic', ask) : null; } catch (e) {}
    if (!o.parentNode) return;
    if (c && (c.has || c.pic)) {   // ใช้รูปเก่า ต้องใส่รหัสแอดมิน (ไม่มีรหัส เซิร์ฟเวอร์ไม่ส่งรหัสไฟล์มา)
      q('.ia-t').textContent = 'ลูกค้าเดิม ' + (c.cid || '') + ' ' + (c.name || '') + ' ' + (c.sur || '') + ' มีรูปบัตรล่าสุด' + (c.bill ? 'จากบิล ' + c.bill : '') + (c.date ? ' (' + c.date + ')' : '') + why;
      const ob = q('#iaold'); ob.hidden = false; ob.textContent = '🔒 ใช้รูปเก่า (ใส่รหัสแอดมิน)';
      const use = pic => { close(o); st.idAsked = 1; st.img[f.id] = [{ id: pic }]; rerenderField(root, t, st, list, f); resave(); };
      ob.onclick = () => askPin(async pin => {
        busy(ob, 1, 'กำลังโหลดรูป…');
        try { const r = c.pic ? c : await API.call('custPic', Object.assign({ pin: pin || undefined }, ask)); if (!r || !r.pic) throw new Error('ไม่พบรูป'); c.pic = r.pic; await loadFiles([r.pic]); }
        catch (e) { busy(ob, 0); return toast('ดึงรูปเก่าไม่ได้: ' + e.message, 3500); }
        if (!o.parentNode) return; busy(ob, 0);
        q('.ia-img').innerHTML = FILES[c.pic] ? '<img class="idpimg" src="' + FILES[c.pic] + '" style="width:70%">' : '';
        ob.textContent = '✓ ใช้รูปนี้ (ปริ้นแผ่นสำเนาบัตรด้วยรูปนี้)'; ob.onclick = () => use(c.pic);
      }, '🔒 ใช้รูปบัตรเก่า', 'ใส่รหัสแอดมินเพื่อดึงรูปบัตรเก่าของลูกค้า');
    } else q('.ia-t').textContent = (c ? 'ลูกค้าเดิม ' + (c.cid || '') + ' ยังไม่มีรูปบัตรในระบบ' : 'ลูกค้าใหม่ ยังไม่เคยมีรูปบัตร') + why;
  }
  // ===== ลูกค้าจำนำเดิม + ราคาแนะนำ (แม่แบบที่ส่งไปแอปจำนำ) =====
  // หาช่องจาก sync.map ของแม่แบบ เช่น 'ชื่อ': '{ชื่อ}', 'ยี่ห้อ': '{ยี่ห้อ-รุ่น|ยี่ห้อ}' → ใช้กับแม่แบบเดิมที่ติดตั้งแล้วได้เลยไม่ต้องตั้งค่าเพิ่ม
  function pawnCfg(t) {
    if (!t.sync || t.sync.to !== 'pawn') return null;
    const M = t.sync.map || {}, g = k => { const m = /^\{([^}|]+)(?:\|([^}]+))?\}$/.exec(String(M[k] || '').trim()); if (!m) return null; const f = t.fields.find(x => x.label === m[1]); return f ? { id: f.id, f, part: m[2] || '' } : null; };
    const c = { name: g('ชื่อ'), sur: g('นามสกุล'), idc: g('เลขบัตรประชาชน'), tel: g('เบอร์โทร'), brand: g('ยี่ห้อ'), model: g('รุ่น'), amt: g('ยอดจำนำ') };
    const mt = x => x && x.f.type === 'model';   // ช่องยี่ห้อ-รุ่นช่องเดียว (แบบ model) ใช้เป็นทั้งยี่ห้อและรุ่น
    if (mt(c.brand) && !c.brand.part) { c.brand.part = 'ยี่ห้อ'; if (!c.model || c.model.id === c.brand.id) c.model = { id: c.brand.id, f: c.brand.f, part: 'รุ่น' }; }
    if (mt(c.model) && !c.model.part) { c.model.part = 'รุ่น'; if (!c.brand) c.brand = { id: c.model.id, f: c.model.f, part: 'ยี่ห้อ' }; }
    return c.name ? c : null;
  }
  function loadPawnRef(force) {
    if (!S.tpls.some(pawnCfg) || (!force && Date.now() - PAWN_AT < 600000)) return;
    PAWN_AT = Date.now();
    API.call('pawnRef', {}).then(r => { if (r && Array.isArray(r.c)) { r.c.forEach(u => { u[12] = String(u[12] || '').slice(-4); }); PAWN = r; CU_IDX = null; try { localStorage.setItem('jmb.pawnref', JSON.stringify(r)); } catch (e) {} } }).catch(() => { PAWN_AT = 0; });
  }
  const pnorm = s => String(s || '').toLowerCase().replace(/[\s.]+/g, '').replace(/[\u0e47-\u0e4e]/g, '');   // ไม่สนช่องว่าง/วรรณยุกต์ (พิมพ์ผิดวรรณยุกต์ก็เจอ)
  function custIdx() { return CU_IDX || (CU_IDX = PAWN.c.map(u => ({ u, n: pnorm(u[1]), s: pnorm(u[2]) }))); }
  function custFind(qn, qs) { // ชื่อ/นามสกุลตรงบางส่วน · ขึ้นต้นตรงมาก่อน แล้วใหม่สุดก่อน · สูงสุด 5
    qn = pnorm(qn); qs = pnorm(qs); if (qn.length + qs.length < 2) return [];
    const out = [];
    custIdx().forEach(x => { if (qn && x.n.indexOf(qn) < 0 && !(!qs && x.s.indexOf(qn) >= 0)) return; if (qs && x.s.indexOf(qs) < 0) return; out.push({ u: x.u, w: (qn && x.n.indexOf(qn) === 0 ? 2 : 0) + (qs && x.s.indexOf(qs) === 0 ? 1 : 0) }); });
    return out.sort((a, b) => b.w - a.w || b.u[10] - a.u[10]).slice(0, 5).map(x => x.u);
  }
  const outer = box => box.parentNode && box.parentNode.classList.contains('frow') ? box.parentNode : box;   // หัวข้อที่อยู่บรรทัดเดียวกัน: แทรกต่อท้ายทั้งแถว
  function custFindIdc(q) { // ในเครื่องมีแค่ 4 หลักท้าย: พิมพ์ 4 หลักท้าย หรือเลขเต็ม 13 หลัก → ลูกค้าที่ลงท้ายตรงกัน (ใหม่สุดก่อน สูงสุด 8) แล้วตรวจเลขเต็มตอนเลือก
    if (q.length !== 4 && q.length !== 13) return [];
    const k = q.slice(-4); return PAWN.c.filter(u => u[12] && String(u[12]).slice(-4) === k).sort((a, b) => b[10] - a[10]).slice(0, 8);
  }
  const custById = cid => PAWN.c.find(u => u[0] === cid);
  const pdt = d => d ? (d % 100) + '/' + (Math.floor(d / 100) % 100) + '/' + String(Math.floor(d / 10000)).slice(-2) : '';
  const maskTel = s => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-xxxx' : ''; };
  const hl = (s, q) => { q = String(q || '').trim(); const i = q ? String(s).indexOf(q) : -1; return i < 0 ? esc(s) : esc(s.slice(0, i)) + '<u>' + esc(q) + '</u>' + esc(s.slice(i + q.length)); };
  function pawnGet(st, c) { if (!c) return ''; if (c.f.type === 'model') { const p = modelParts(st, c.f); return c.part === 'ยี่ห้อ' ? p.b : c.part === 'รุ่น' ? p.m : st.v[c.id] || ''; } return [].concat(st.v[c.id] || '')[0] || ''; }
  function pawnSet(root, t, st, c, val) {
    if (!c || val == null) return; const f = c.f;
    if (f.type === 'model' && c.part) { const p = Object.assign({}, modelParts(st, f)); p[c.part === 'ยี่ห้อ' ? 'b' : 'm'] = String(val).toUpperCase(); (st.mp = st.mp || {})[f.id] = p; st.v[f.id] = p.b && p.m ? p.b + ' ' + p.m : (p.b || p.m); }
    else if (f.type === 'select') { const o = (f.opts || []).find(o => String(o.v).toUpperCase() === String(val).toUpperCase()); st.v[f.id] = o ? o.v : val; }   // APPLE → ชิป Apple
    else if (f.type === 'phone') { const d = String(val).replace(/\D/g, ''); st.v[f.id] = d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : val; }
    else st.v[f.id] = f.type === 'money' || f.type === 'number' ? String(val) : val;
    if (f.type === 'money') (st.man = st.man || {})[f.id] = 1;
    if (root.querySelector('[data-f="' + f.id + '"]')) rerenderField(root, t, st, [f], f);
  }
  function pawnAssist(root, t, st) {
    const c = pawnCfg(t); if (!c) return;
    loadPawnRef();
    if (root._pawn !== st) {   // ผูกครั้งเดียวต่อฟอร์ม (ช่องที่วาดใหม่ยังใช้ได้เพราะฟังที่ root)
      root._pawn = st;
      const ids = [c.name, c.sur, c.idc].filter(Boolean).map(x => 'f_' + x.id);
      root.addEventListener('input', e => { if (root._pawn !== st) return; if (ids.indexOf(e.target.id) >= 0) { if (st.pc && !st.pcLock) st.pc = ''; pawnBox(root, t, st); custDrop(root, t, st, e.target); } else pawnPrice(root, t, st); });
      root.addEventListener('click', e => { if (root._pawn === st) setTimeout(() => pawnPrice(root, t, st), 0); });
      root.addEventListener('focusout', e => { if (ids.indexOf(e.target.id) >= 0) setTimeout(() => { const d = root.querySelector('.cdrop'); if (d && !d.contains(document.activeElement) && ids.indexOf((document.activeElement || {}).id) < 0) d.remove(); }, 250); });
    }
    pawnClr(root, t, st, c); pawnBox(root, t, st); pawnPrice(root, t, st);
  }
  // ปุ่มถังขยะท้ายช่องเลขบัตร: ล้างเลขบัตร ชื่อ นามสกุล (และกล่องลูกค้าเดิม)
  function pawnClr(root, t, st, c) {
    const inp = c.idc && root.querySelector('#f_' + c.idc.id); if (!inp || inp.parentNode.classList.contains('pclrw')) return;
    const w = document.createElement('div'); w.className = 'pclrw'; inp.before(w); w.appendChild(inp);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'pclr'; b.title = 'ล้างเลขบัตร ชื่อ นามสกุล'; b.textContent = '🗑'; w.appendChild(b);
    b.onclick = () => { st.pc = ''; [c.idc, c.name, c.sur].forEach(x => { if (!x) return; st.v[x.id] = ''; if (st.auto) delete st.auto[x.id]; if (root.querySelector('[data-f="' + x.id + '"]')) rerenderField(root, t, st, [x.f], x.f); }); const d = root.querySelector('.cdrop'); if (d) d.remove(); pawnBox(root, t, st); refreshReq(root, t, st, t.fields); const n = root.querySelector('#f_' + c.name.id); if (n) n.focus(); };
  }
  function custDrop(root, t, st, inp) {
    const c = pawnCfg(t), old = root.querySelector('.cdrop'); if (old) old.remove();
    const byId = c.idc && inp.id === 'f_' + c.idc.id, qi = byId ? String(inp.value).replace(/\D/g, '') : '';   // พิมพ์เลขบัตร 4 ตัวขึ้นไป = ค้นจากเลขบัตร
    const qn = byId ? '' : pawnGet(st, c.name), qs = byId ? '' : pawnGet(st, c.sur), L = byId ? custFindIdc(qi) : custFind(qn, qs); if (!L.length) return;
    const d = document.createElement('div'); d.className = 'cdrop';
    d.innerHTML = (byId ? '<div class="hint" style="padding:4px 8px">เลขบัตรลงท้าย ' + esc(qi.slice(-4)) + (L.length > 1 ? ' มี ' + L.length + ' คน เลือกคนที่ใช่' : '') + ' · เลือกแล้วจะดึงเลขเต็มมาตรวจ</div>' : '') + L.map(u => '<button type="button" data-cid="' + esc(u[0]) + '"><b>' + hl(u[1], qn) + ' ' + hl(u[2], qs) + '</b><small>' + [byId ? '🪪 ' + esc(maskIdc('000000000' + u[12])) : '', maskTel(u[3]), 'จำนำ ' + u[6] + ' ครั้ง', u[8] ? '<span class="bad">หลุด ' + u[8] + '</span>' : '', u[4] ? '<span class="bad">⚠ Blacklist</span>' : '', u[11][0] ? 'ล่าสุด ' + esc((u[11][0][0] + ' ' + u[11][0][1]).trim()) + ' (' + pdt(u[11][0][3]) + ')' : ''].filter(Boolean).join(' · ') + '</small></button>').join('');
    d.onmousedown = e => e.preventDefault();   // ไม่ให้ช่องชื่อหลุดโฟกัสก่อนจิ้ม
    d.onclick = e => { const b = e.target.closest('[data-cid]'); if (b) { d.remove(); custPick(root, t, st, b.dataset.cid, true); } };
    outer(inp.closest('[data-f]')).after(d);
  }
  // เลือกลูกค้า: fill = กรอกชื่อ/สกุล/เบอร์ทันที แล้วดึงเลขบัตรตามมา · จากบัตร (fill=false) แสดงกล่องอย่างเดียว
  async function custPick(root, t, st, cid, fill) {
    const c = pawnCfg(t), u = custById(cid); st.pc = cid; st.pcLock = 1;
    if (fill && u) { pawnSet(root, t, st, c.name, u[1]); pawnSet(root, t, st, c.sur, u[2]); if (u[3]) pawnSet(root, t, st, c.tel, u[3]); }
    st.pcLock = 0; pawnBox(root, t, st); refreshReq(root, t, st, t.fields);
    if (fill && c.idc) { try { const r = await API.call('custGet', { cid }); if (r && st.pc === cid) { const cur = String(pawnGet(st, c.idc)).replace(/\D/g, ''), full = String(r.idc || '').replace(/\D/g, '');
        if (cur.length === 13 && full.length === 13 && cur !== full) { st.pc = ''; pawnBox(root, t, st); toast('⚠ เลขบัตรที่กรอกไม่ตรงกับ ' + (u ? u[1] + ' ' + u[2] : 'ลูกค้าคนนี้') + ' (ลงท้ายเหมือนกันแต่คนละคน) · ตรวจเลขบัตรอีกครั้ง', 5000); return; }
        if (r.idc && cur.length !== 13) pawnSet(root, t, st, c.idc, r.idc); if (r.tel && !pawnGet(st, c.tel)) pawnSet(root, t, st, c.tel, r.tel); } } catch (e) {} }
  }
  function pawnBox(root, t, st) {
    const c = pawnCfg(t), old = root.querySelector('.cbox'); if (old) old.remove();
    let anchor = root.querySelector('[data-f="' + (c.sur || c.name).id + '"]'); if (!anchor) return; anchor = outer(anchor);
    const u = st.pc && custById(st.pc);
    if (!u) { const n = pawnGet(st, c.name); if (n && PAWN.c.length && !custFind(n, pawnGet(st, c.sur)).length && pnorm(n).length >= 2) { const h = document.createElement('div'); h.className = 'hint cbox cnew'; h.textContent = 'ลูกค้าใหม่ (ไม่พบประวัติ)'; anchor.after(h); } return; }
    const b = document.createElement('div'); b.className = 'cbox';
    b.innerHTML = '<button type="button" class="cx">✕ ไม่ใช่</button>จำนำ ' + u[6] + ' · ไถ่ ' + u[7] + (u[9] ? ' · ค้าง ' + u[9] : '') + ' · ' + (u[8] ? '<span class="bad">หลุด ' + u[8] + '</span>' : '<span class="ok">ไม่เคยหลุด</span>') +
      (u[4] ? '<div class="bad">⚠ Blacklist' + (u[5] ? ': ' + esc(u[5]) : '') + '</div>' : '') +
      (u[11].length ? '<div class="hint">เครื่องที่เคยจำนำ (จิ้มเพื่อกรอกยี่ห้อ/รุ่น/ยอด)</div><div>' + u[11].map((x, i) => '<button type="button" class="chip sm" data-dv="' + i + '">' + (x[3] ? '<small>' + pdt(x[3]) + '</small> ' : '') + esc((x[0] + ' ' + x[1]).trim()) + (x[2] ? ' · ' + R.money(x[2]) : '') + '</button>').join(' ') + '</div>' : '');
    b.onclick = e => {
      if (e.target.closest('.cx')) { st.pc = ''; pawnBox(root, t, st); return; }
      const k = e.target.closest('[data-dv]'); if (!k) return; const x = u[11][+k.dataset.dv];
      pawnSet(root, t, st, c.brand, x[0]); pawnSet(root, t, st, c.model, x[1]); if (x[2]) pawnSet(root, t, st, c.amt, x[2]);
      refreshReq(root, t, st, t.fields); pawnPrice(root, t, st);
    };
    anchor.after(b);
  }
  function pawnPrice(root, t, st) {
    const c = pawnCfg(t); if (!c || !c.model) return;
    const box = root.querySelector('[data-f="' + c.model.id + '"]'); if (!box) return;
    let h = box.querySelector('.pprice'); if (!h) { h = document.createElement('div'); h.className = 'hint pprice'; box.appendChild(h); }
    const b = pawnGet(st, c.brand), m = pawnGet(st, c.model), r = m && PAWN.p[mkey(b, m)];
    const u = st.pc && custById(st.pc), mine = u && u[11].find(x => mkey(x[0], x[1]) === mkey(b, m)), amtEmpty = c.amt && !pawnGet(st, c.amt);
    if (!r && !mine) { h.hidden = true; return; }
    h.hidden = false;
    h.innerHTML = (r ? 'ราคาแนะนำ <b>' + R.money(r[0]) + '</b> · เฉลี่ย ' + R.money(r[1]) + ' (' + r[2] + ' ครั้งล่าสุด)' : '') + (mine && mine[2] ? (r ? ' · ' : '') + 'ลูกค้านี้เคย ' + R.money(mine[2]) : '') +
      (amtEmpty && root.querySelector('[data-f="' + c.amt.id + '"]') ? ' <button type="button" class="puse">ใช้ราคานี้</button>' : '');
    const pu = h.querySelector('.puse'); if (pu) pu.onclick = () => { pawnSet(root, t, st, c.amt, r ? r[0] : mine[2]); refreshReq(root, t, st, t.fields); pawnPrice(root, t, st); };
  }
  function rerenderField(root, t, st, list, f) { const box = root.querySelector('[data-f="' + f.id + '"]'); const tmp = document.createElement('div'); tmp.innerHTML = fieldHtml(t, f, st); box.replaceWith(tmp.firstChild); bindFields(root, t, st, [f]); }
  function readField(box, f, st) {
    if (f.type === 'passcode' || f.type === 'calc') return;
    const inp = box.querySelector('#f_' + f.id);
    if (f.type === 'check') { st.v[f.id] = inp && inp.checked ? 'ใช่' : ''; return; }
    if (f.type === 'model') {
      const b = box.querySelector('.mb').value.trim().toUpperCase(), m = box.querySelector('.mm').value.trim().toUpperCase();
      (st.mp = st.mp || {})[f.id] = { b, m }; st.v[f.id] = b && m ? b + ' ' + m : (b || m); return;
    }
    if (f.type === 'select' || f.type === 'multi') {
      const on = [...box.querySelectorAll('.chip.on')].map(c => c.dataset.o), ex = inp && inp.value.trim() ? inp.value.split(',').map(s => s.trim()).filter(Boolean) : [];
      const all = on.concat(ex); st.v[f.id] = f.type === 'multi' ? all : (all[all.length - 1] || '');
    } else if (inp) { let x = inp.value.trim(); if (f.type === 'money' || f.type === 'number') x = x.replace(/,/g, ''); st.v[f.id] = x; }
  }
  function isReq(f, st) { if (f.req) return true; if (f.reqIf) { const x = st.v[f.reqIf.f]; return [].concat(x || []).indexOf(f.reqIf.v) >= 0; } return false; }
  // ราคาแนะนำ: รุ่น + อาการ → ราคาจากชีทสรุปค่าซ่อม (หลายอาการ = รวมกัน) · กรอกให้เองถ้ายังไม่ได้แก้มือ
  const mkey = (b, m) => (String(b || '') + String(m || '')).toUpperCase().replace(/[\s\-_.()/]+/g, '');
  function priceCalc(t, st, f) {
    const mf = t.fields.find(x => x.id === f.sug.m), sf = t.fields.find(x => x.id === f.sug.s); if (!mf || !sf) return null;
    const p = modelParts(st, mf); if (!p.b || !p.m) return null;
    const syms = [].concat(st.v[sf.id] || []).filter(Boolean); if (!syms.length) return null;
    const row = (f.sug.k === 'c' ? PRICES['~c'] || {} : PRICES)[mkey(p.b, p.m)] || {}, keys = Object.keys(row), parts = [];
    syms.forEach(s => { const u = s.toUpperCase().replace(/\s/g, ''); const k = keys.find(k => k.toUpperCase().replace(/\s/g, '') === u) || keys.find(k => k.toUpperCase().replace(/\s/g, '').indexOf(u) >= 0); parts.push([s, k ? row[k] : null, k && f.sug.k === 'c' ? ((PRICES['~s'] || {})[mkey(p.b, p.m)] || {})[k] || '' : '']); });
    return { parts, sum: parts.reduce((a, x) => a + (x[1] || 0), 0), miss: parts.filter(x => x[1] == null).map(x => x[0]) };
  }
  function priceSug(root, t, st, list) {
    (list || []).filter(f => f.type === 'money' && f.sug).forEach(f => {
      const box = root.querySelector('[data-f="' + f.id + '"]'); if (!box) return;
      const inp = box.querySelector('#f_' + f.id), hint = box.querySelector('.psug'), r = priceCalc(t, st, f);
      if (f.sug.k === 'c' && (!r || !r.sum)) {   // ไม่มีทุนแนะนำ → ทุน = 50% ของราคาจริง (ไม่มี = ราคาประเมิน) + ข้อความสีส้ม
        const num = x => +String(x == null ? '' : x).replace(/,/g, '') || 0, pf = t.fields.find(x => x.type === 'money' && x.label === 'ราคาจริง'), ef = t.fields.find(x => x.type === 'money' && x.sug && !x.sug.k);
        const base = (pf && num(st.v[pf.id])) || (ef && num(st.v[ef.id])) || 0, c = Math.round(base / 2), man = st.man && st.man[f.id];
        if (!base) { hint.hidden = !r; if (r) hint.textContent = 'ไม่มีทุนแนะนำของรุ่นนี้'; return; }
        if (!man) { inp.value = R.money(c); readField(box, f, st); st.est = 1; }
        hint.hidden = false; hint.innerHTML = '<span class="pwarn">' + (st.est ? '≈ ทุนประเมิน (50% ของยอด) ยังไม่ใช่ทุนจริง รู้ทุนแล้วกดช่องนี้พิมพ์ทับ' : 'ไม่มีประวัติทุนของรุ่นนี้') + '</span>' + (man && num(st.v[f.id]) !== c ? ' <button type="button" class="btn sm psu">ใช้ 50% (' + R.money(c) + ')</button>' : '');
        const b = hint.querySelector('.psu'); if (b) b.onclick = () => { st.man[f.id] = 0; priceSug(root, t, st, list); };
        return;
      }
      if (!r) { hint.hidden = true; return; }
      if (PRICE_ERR && !Object.keys(PRICES).length) { hint.hidden = false; hint.textContent = 'โหลดราคาแนะนำไม่ได้: ' + PRICE_ERR; return; }
      const man = st.man && st.man[f.id];
      if (!man && r.sum) { inp.value = R.money(r.sum); readField(box, f, st); if (f.sug.k === 'c') st.est = 0; }
      hint.hidden = false; const W = f.sug.k === 'c' ? 'ทุน' : 'ราคา';   // k:'c' = ทุนอะไหล่แนะนำ
      hint.innerHTML = (f.sug.k === 'c' && st.est ? '<span class="pwarn">≈ ตอนนี้เป็นทุนประเมิน</span> · ' : '') + (r.sum ? W + 'แนะนำ ' + r.parts.filter(x => x[1] != null).map(x => esc(x[0]) + ' ' + R.money(x[1]) + (x[2] ? ' (' + esc(x[2]) + ')' : '')).join(' + ') + (r.parts.length > 1 ? ' = <b>' + R.money(r.sum) + '</b>' : '') : 'ไม่มี' + W + 'แนะนำของรุ่นนี้') +
        (r.miss.length && r.sum ? ' · ไม่มี' + W + ': ' + esc(r.miss.join(', ')) : '') + (man && r.sum && +st.v[f.id] !== r.sum ? ' <button type="button" class="btn sm psu">ใช้' + W + 'แนะนำ</button>' : '');
      const b = hint.querySelector('.psu'); if (b) b.onclick = () => { st.man[f.id] = 0; priceSug(root, t, st, list); };
    });
  }
  function refreshCalc(root, t, st) {
    t.fields.filter(f => f.type === 'calc').forEach(f => { const el = root.querySelector('#f_' + f.id); if (!el) return; const x = R.calcVal(t, f, Object.assign({}, st.bill ? st.bill.v : {}, st.v)); el.textContent = x === '' ? '-' : x <= 0 && (f.calc.minus || []).length ? '✓ จ่ายแล้ว' + (x < 0 ? ' (เกิน ' + R.money(-x) + ' บาท)' : '') : R.money(x) + ' บาท'; el.classList.toggle('paid', x !== '' && x <= 0 && (f.calc.minus || []).length > 0); });
  }
  // แสดงช่องตามเงื่อนไข f.showIf = { f: id, op: 'has'|'eq'|'ne', v }
  function showOk(t, f, v) {
    const c = f.showIf; if (!c || !c.f) return true; if (c.f === '@hide') return false;   // ซ่อนเสมอ (ยังคำนวณ/บันทึกค่าได้)
    const sf = t.fields.find(x => x.id === c.f); let x = sf && sf.type === 'calc' ? R.calcVal(t, sf, v) : v[c.f];
    const arr = [].concat(x == null ? [] : x).map(y => String(y).replace(/,/g, '').trim()).filter(y => y !== '');
    if (!c.op || c.op === 'has') return arr.some(y => !(sf && (sf.type === 'money' || sf.type === 'number' || sf.type === 'calc') && +y === 0));
    const hit = arr.indexOf(String(c.v == null ? '' : c.v).replace(/,/g, '').trim()) >= 0 || (!isNaN(+c.v) && arr.some(y => +y === +c.v));
    return c.op === 'eq' ? hit : !hit;
  }
  function refreshShow(root, t, st) { const v = Object.assign({}, st.bill ? st.bill.v : {}, st.v); t.fields.forEach(f => { if (!f.showIf) return; const b = root.querySelector('[data-f="' + f.id + '"]'); if (b) b.hidden = !showOk(t, f, v); }); }
  function applyCalc(t, v, base) { t.fields.filter(f => f.type === 'calc').forEach(f => { v[f.id] = R.calcVal(t, f, Object.assign({}, base || {}, v)); }); return v; }
  function refreshReq(root, t, st, list) { priceSug(root, t, st, list); refreshCalc(root, t, st); refreshShow(root, t, st); list.forEach(f => { if (!f.reqIf) return; const l = root.querySelector('[data-f="' + f.id + '"] > label'); if (l) l.innerHTML = esc(f.label) + (isReq(f, st) ? ' <i>*</i>' : ' <span class="hint">(ไม่บังคับ)</span>'); }); }
  function validate(root, t, st, list) {
    let bad = null;
    list.forEach(f => {
      const box = root.querySelector('[data-f="' + f.id + '"]'); if (!box) return;
      if (box.hidden) { box.classList.remove('err'); return; }
      if (f.type !== 'image' && f.type !== 'signature') readField(box, f, st);
      const x = (f.type === 'image' || f.type === 'signature') ? (st.img[f.id] || []).length : f.type === 'passcode' ? (parsePass(st.v[f.id]).m === 'ไม่มีรหัส' || parsePass(st.v[f.id]).c ? 1 : 0) : [].concat(st.v[f.id] == null ? [] : st.v[f.id]).filter(y => y !== '').length;
      if (f.type === 'passcode' && st.v[f.id] && !parsePass(st.v[f.id]).c && parsePass(st.v[f.id]).m !== 'ไม่มีรหัส') st.v[f.id] = '';
      const err = isReq(f, st) && (!x || (f.type === 'model' && !(modelParts(st, f).b && modelParts(st, f).m))); box.classList.toggle('err', err); if (err && !bad) bad = box;
      if (!err && (f.type === 'money' || f.type === 'number') && st.v[f.id] && isNaN(+st.v[f.id])) { box.classList.add('err'); bad = bad || box; }
    });
    if (bad) { bad.scrollIntoView({ behavior: 'smooth', block: 'center' }); toast('กรอกช่องที่มีกรอบแดงให้ครบ'); }
    return !bad;
  }
  function payloadImgs(st, list) { const out = {}; list.forEach(f => { if ((f.type === 'image' || f.type === 'signature') && st.img[f.id]) out[f.id] = st.img[f.id].map(p => p.id ? { id: p.id } : { data: p.data }); }); return out; }
  // กล้องในแอปมีกรอบบัตร (สัดส่วนบัตร 85.6×54) → ตัดรูปตามกรอบเป็นแนวนอน · เปิดกล้องไม่ได้ = ใช้กล้องปกติของเครื่อง (fallback)
  async function cardCam(onShot, fallback, gallery, zcfg) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { fallback('เครื่อง/เบราว์เซอร์นี้ไม่รองรับกล้องในแอป'); return; }
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); }
    catch (e) { fallback(/NotAllowed|Permission/i.test(e.name + e.message) ? 'ยังไม่ได้อนุญาตให้แอปใช้กล้อง (อนุญาตได้ที่ตั้งค่าเบราว์เซอร์)' : 'กล้องไม่ว่างหรือไม่พบกล้อง'); return; }
    const o = document.createElement('div'); o.className = 'ccam';
    o.innerHTML = '<video playsinline muted autoplay></video><div class="cc-top"><button type="button" class="cc-x">✕</button><b>ถ่ายบัตรประชาชน</b><span></span></div><div class="cc-hint">' + (window.IdCard ? 'วางบัตรให้เลขอยู่ในกรอบน้ำเงิน<br>ชื่ออยู่ในกรอบเขียว แล้วกดถ่าย' : 'วางบัตรให้พอดีกรอบ แล้วกดถ่าย') + '</div><div class="cc-fr">' + (window.IdCard ? (Z => window.IdCard.FIELDS.filter(f => f.must).map(f => { const z = Z[f.k].z; return '<div class="zb" style="--k:' + f.color + ';left:' + z[0] * 100 + '%;top:' + z[1] * 100 + '%;width:' + z[2] * 100 + '%;height:' + z[3] * 100 + '%"></div>'; }).join(''))(window.IdCard.zones(zcfg || ZN)) : '') + '</div>' +
      '<div class="cc-bar"><button type="button" class="cc-gal">🖼 เลือกรูป</button><button type="button" class="cc-sh" aria-label="ถ่าย"></button><span></span></div>';
    document.body.appendChild(o);
    const v = o.querySelector('video'), stop = () => { stream.getTracks().forEach(x => x.stop()); o.remove(); };
    v.srcObject = stream; try { await v.play(); } catch (e) {}
    o.querySelector('.cc-x').onclick = stop;
    o.querySelector('.cc-gal').onclick = () => { stop(); gallery(); };
    o.querySelector('.cc-sh').onclick = () => {
      const vw = v.videoWidth, vh = v.videoHeight; if (!vw) return;
      const vr = v.getBoundingClientRect(), fr = o.querySelector('.cc-fr').getBoundingClientRect(), k = Math.max(vr.width / vw, vr.height / vh), ox = vr.left + (vr.width - vw * k) / 2, oy = vr.top + (vr.height - vh * k) / 2;
      const sx = Math.max(0, (fr.left - ox) / k), sy = Math.max(0, (fr.top - oy) / k), sw = Math.min(vw - sx, fr.width / k), sh = Math.min(vh - sy, fr.height / k);
      const W = Math.min(1600, Math.round(sw)), c = document.createElement('canvas'); c.width = W; c.height = Math.round(W * sh / sw);
      c.getContext('2d').drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
      stop(); onShot(c.toDataURL('image/jpeg', 0.88));
    };
  }
  // ปิดข้อมูลศาสนาบนรูปบัตร (ข้อมูลอ่อนไหว ม.26) ก่อนเก็บ: แถบดำวางตำแหน่งศาสนาของบัตรที่ถ่ายผ่านกรอบ · แตะ/ลากย้ายได้ · ปิดแล้วเขียนลงรูปเลย
  function maskPop(data, gal) {
    return new Promise(done => {
      const o = ov('<h3>ปิดข้อมูลศาสนาบนบัตร</h3><div class="hint">แถบดำต้องทับคำว่า <b>ศาสนา</b> และข้อความหลังคำนั้น' + (gal ? ' · รูปจากอัลบั้ม ตำแหน่งอาจไม่ตรง' : '') + ' · แตะหรือลากเพื่อย้ายแถบ</div><div class="mkw" style="position:relative;margin:8px 0;touch-action:none;line-height:0"><img src="' + data + '" style="width:100%;border-radius:6px"><div class="mkb" style="position:absolute;background:#000;border:1px dashed #f59e0b"></div></div>' +
        '<div class="row"><button class="btn" id="mksz">ขยายแถบ</button><button class="btn p" id="mkok">✓ ปิดตรงนี้</button></div>');
      o.addEventListener('click', e => { if (e.target === o) e.stopImmediatePropagation(); }, true);   // แตะนอกกรอบไม่ปิด (ต้องกดปิดก่อนเก็บรูป)
      const w = o.querySelector('.mkw'), bar = o.querySelector('.mkb'), img = o.querySelector('img');
      const P = { cx: 0.22, cy: 0.66, w: 0.3, h: 0.085 };   // ตำแหน่งศาสนา (สัดส่วนของบัตร) · ใต้วันเกิด ฝั่งซ้าย
      const put = () => { Object.assign(bar.style, { left: (P.cx - P.w / 2) * 100 + '%', top: (P.cy - P.h / 2) * 100 + '%', width: P.w * 100 + '%', height: P.h * 100 + '%' }); };
      const mv = e => { const r = w.getBoundingClientRect(); P.cx = Math.min(1 - P.w / 2, Math.max(P.w / 2, (e.clientX - r.left) / r.width)); P.cy = Math.min(1 - P.h / 2, Math.max(P.h / 2, (e.clientY - r.top) / r.height)); put(); };
      w.onpointerdown = e => { mv(e); w.setPointerCapture(e.pointerId); w.onpointermove = mv; }; w.onpointerup = () => { w.onpointermove = null; };
      o.querySelector('#mksz').onclick = () => { P.w = P.w > 0.45 ? 0.3 : P.w + 0.08; P.h = P.h > 0.13 ? 0.085 : P.h + 0.02; put(); };
      put();
      const fin = () => { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const g = c.getContext('2d'); g.drawImage(img, 0, 0); g.fillStyle = '#000'; g.fillRect((P.cx - P.w / 2) * c.width, (P.cy - P.h / 2) * c.height, P.w * c.width, P.h * c.height); close(o); done(c.toDataURL('image/jpeg', 0.88)); };
      o.querySelector('#mkok').onclick = () => img.complete ? fin() : (img.onload = fin);
      const x = o.querySelector('.x'); if (x) x.remove();
    });
  }
  function shrink(file) {
    return new Promise(res => {
      const url = URL.createObjectURL(file), im = new Image();
      im.onload = () => { const M = 1600, r = Math.min(1, M / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * r); c.height = Math.round(im.height * r); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.82)); };
      im.onerror = () => { URL.revokeObjectURL(url); res(''); }; im.src = url;
    });
  }
  // ---- ชนิด "รุ่น": ยี่ห้อ + รุ่น เลือกจากชิป (เรียงตามที่ใช้บ่อย เหมือนแอปซ่อมหลัก) ----
  function modelParts(st, f) { const k = st.mp && st.mp[f.id]; return k || R.splitModel(st.v[f.id]); }
  // ฐานกลาง: ยังไม่เลือกยี่ห้อ = ปุ่มยี่ห้อที่ผ่านเกณฑ์ (ไม่เกิน nb, ปักหมุดอยู่หน้า) · พิมพ์ = ค้นทุกยี่ห้อ
  // เลือกยี่ห้อแล้ว = ปุ่มรุ่นที่ผ่านเกณฑ์ (ไม่เกิน nm) + ดูทั้งหมด · พิมพ์ = ค้นทุกรุ่นของยี่ห้อ รวมชื่อเรียกอื่น · ตรงรุ่นแล้วซ่อนปุ่ม
  const bmZ = x => String(x || '').toUpperCase().replace(/[\s\-_.]/g, '');
  function bmChips(box, f, st) {
    const p = modelParts(st, f), bz = bmZ(p.b), mz = bmZ(p.m), c = BM.c || {}, br = BM.B.find(x => bmZ(x[0]) === bz);
    const chip = (attr, txt, n, pin) => '<button type="button" class="chip sm" ' + attr + '>' + esc(txt) + (n ? ' <small>' + n + '</small>' : '') + '</button>';
    let h = '';
    if (!br) {
      const bs = bz ? BM.B.filter(x => bmZ(x[0]).indexOf(bz) >= 0).sort((a, b) => (bmZ(b[0]).indexOf(bz) === 0) - (bmZ(a[0]).indexOf(bz) === 0)).slice(0, 30) : BM.B.filter(x => x[2]).slice(0, c.nb || 12);
      h = bs.length ? '<div class="hint">ยี่ห้อ</div><div class="chips">' + bs.map(x => chip('data-b="' + esc(x[0]) + '"', x[0], 0, x[1])).join('') + '</div>' : (bz ? '<div class="hint">ไม่พบยี่ห้อนี้ในรายการ จะบันทึกเป็นยี่ห้อใหม่</div>' : '');
    } else {
      const ms = BM.M.filter(x => bmZ(x[0]) === bz), exact = mz && ms.some(x => bmZ(x[1]) === mz);   // พิมพ์ชื่อเรียกอื่น = ขึ้นปุ่มรุ่นหลักให้กดแทน
      let show, all = ms.length;
      if (exact) show = [];
      else if (mz) { show = ms.filter(x => bmZ(x[1]).indexOf(mz) >= 0 || String(x[5] || '').split(',').some(a => bmZ(a).indexOf(mz) >= 0)); all = show.length; }
      else show = st.mOpen ? ms : ms.filter(x => x[3]).slice(0, c.nm || 24);
      h = '<div class="hint">รุ่นของ ' + esc(br[0]) + (mz && !exact && !show.length ? ' · ไม่พบในรายการ จะเพิ่มเป็นรุ่นใหม่' : '') + '</div><div class="chips">' + show.map(x => chip('data-m="' + esc(x[1]) + '"', x[1], x[4], x[2])).join('') +
        (!exact && !mz && all > show.length ? chip('data-all="1"', 'ดูทั้งหมด (' + all + ')', 0) : '') + '</div>';
    }
    box.querySelector('.mchips').innerHTML = h;
  }
  function modelChips(box, f, st) {
    if (BM && BM.B && BM.B.length) return bmChips(box, f, st);
    const p = modelParts(st, f), B = p.b.toUpperCase(), M = p.m.toUpperCase(), cnt = {};
    MODELS.forEach(r => { const b = String(r[0]).toUpperCase(); cnt[b] = (cnt[b] || 0) + (+r[2] || 0); });
    (f.opts || []).forEach(o => { const b = String(o.v).toUpperCase(); if (cnt[b] == null) cnt[b] = 0; });
    const chip = (attr, txt, n, c) => '<button type="button" class="chip sm" ' + attr + '>' + esc(txt) + (n ? ' <small>' + n + '</small>' : '') + '</button>';
    let h = '';
    if (!B || !cnt.hasOwnProperty(B)) {
      const bs = Object.keys(cnt).filter(b => !B || b.indexOf(B) === 0).sort((a, b) => cnt[b] - cnt[a] || (a < b ? -1 : 1)).slice(0, 16);
      if (bs.length) h += '<div class="hint">ยี่ห้อ</div><div class="chips">' + bs.map(b => chip('data-b="' + esc(b) + '"', b, 0, R.optColor(f, b))).join('') + '</div>';
    } else {
      let ms = MODELS.filter(r => String(r[0]).toUpperCase() === B).map(r => [String(r[1]).toUpperCase(), +r[2] || 0]);
      const has = !M || ms.some(r => r[0] === M);   // พิมพ์/เลือกรุ่นที่มีอยู่แล้ว = ไม่ต้องเตือน "ไม่พบ"
      if (M) ms = ms.filter(r => r[0].indexOf(M) >= 0 && r[0] !== M);
      ms.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
      const all = ms.length, show = st.mOpen ? ms : ms.slice(0, 24);
      h += '<div class="hint">รุ่นของ ' + esc(B) + (!has && !all ? ' · ไม่พบในรายการ จะเพิ่มเป็นรุ่นใหม่' : '') + '</div><div class="chips">' + show.map(r => chip('data-m="' + esc(r[0]) + '"', r[0], r[1])).join('') +
        (all > show.length ? chip('data-all="1"', 'ดูทั้งหมด (' + all + ')', 0) : '') + '</div>';
    }
    box.querySelector('.mchips').innerHTML = h;
  }
  const PC_MODES = ['ไม่มีรหัส', 'ตัวเลข', 'ตัวอักษร', 'วาด'];
  function parsePass(v) { return R.parsePass(v); }
  // แผงวาดรหัส 3×3 (จุด 1-9 เรียงซ้ายไปขวา บนลงล่าง) ผ่านจุดกลางอัตโนมัติแบบ Android
  function patPad(box, init, onChange) {
    const c = box.querySelector('canvas'), g = c.getContext('2d'), N = 3;
    let seq = String(init || '').split('-').map(Number).filter(n => n >= 1 && n <= 9), on = false, cur = null;
    const fit = () => { const r = box.getBoundingClientRect(); c.width = r.width * 2; c.height = r.height * 2; paint(); };
    const P = n => { const w = c.width, s = w / N; return [((n - 1) % N + 0.5) * s, (Math.floor((n - 1) / N) + 0.5) * s]; };
    function paint() {
      g.clearRect(0, 0, c.width, c.height); const s = c.width / N;
      if (seq.length) { g.strokeStyle = '#ea580c'; g.lineWidth = s * 0.08; g.lineCap = g.lineJoin = 'round'; g.beginPath(); seq.forEach((n, i) => { const p = P(n); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); if (on && cur) g.lineTo(cur[0], cur[1]); g.stroke(); }
      for (let n = 1; n <= 9; n++) { const p = P(n), i = seq.indexOf(n); g.beginPath(); g.arc(p[0], p[1], s * (i >= 0 ? 0.13 : 0.08), 0, 7); g.fillStyle = i === 0 ? '#16a34a' : i > 0 ? '#ea580c' : '#9ca3af'; g.fill();
        if (i >= 0) { g.fillStyle = '#fff'; g.font = 'bold ' + s * 0.13 + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(i + 1, p[0], p[1]); } }
    }
    const pos = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * 2, (e.clientY - r.top) * 2]; };
    const hit = q => { const s = c.width / N; for (let n = 1; n <= 9; n++) { const p = P(n); if (Math.hypot(p[0] - q[0], p[1] - q[1]) < s * 0.3) return n; } return 0; };
    const add = n => { if (!n || seq.indexOf(n) >= 0) return; const l = seq[seq.length - 1]; if (l) { const m = (l + n) / 2; if (Number.isInteger(m) && (l - 1) % 3 + (n - 1) % 3 === 2 * ((m - 1) % 3) && Math.floor((l - 1) / 3) + Math.floor((n - 1) / 3) === 2 * Math.floor((m - 1) / 3) && seq.indexOf(m) < 0) seq.push(m); } seq.push(n); };
    c.onpointerdown = e => { e.preventDefault(); on = true; seq = []; c.setPointerCapture(e.pointerId); cur = pos(e); add(hit(cur)); paint(); };
    c.onpointermove = e => { if (!on) return; cur = pos(e); add(hit(cur)); paint(); };
    c.onpointerup = c.onpointercancel = () => { if (!on) return; on = false; paint(); onChange(seq.join('-')); };
    setTimeout(fit, 0);
  }
  function sigPad(box, onChange) {
    const c = box.querySelector('canvas'), g = c.getContext('2d'); let drawing = false, dirty = false, last = null;
    const fit = () => { const r = box.getBoundingClientRect(); c.width = Math.round(r.width * 2); c.height = Math.round(r.height * 2); g.lineWidth = 5; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#111'; };
    setTimeout(fit, 0);
    const pos = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * 2, (e.clientY - r.top) * 2]; };
    c.onpointerdown = e => { drawing = true; last = pos(e); c.setPointerCapture(e.pointerId); g.beginPath(); g.arc(last[0], last[1], 2.5, 0, 7); g.fillStyle = '#111'; g.fill(); };
    c.onpointermove = e => { if (!drawing) return; const p = pos(e); g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(p[0], p[1]); g.stroke(); last = p; dirty = true; };
    c.onpointerup = c.onpointercancel = () => { if (!drawing) return; drawing = false; dirty = true; onChange(trimSig(c)); };
    box.querySelector('.cl').onclick = () => { g.clearRect(0, 0, c.width, c.height); dirty = false; onChange(null); };
  }
  function trimSig(c) { // ตัดขอบว่าง เก็บเป็น PNG พื้นใส
    const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
    for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) if (d[(y * c.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 <= x0) return null;
    const p = 10, o = document.createElement('canvas'); x0 = Math.max(0, x0 - p); y0 = Math.max(0, y0 - p); x1 = Math.min(c.width, x1 + p); y1 = Math.min(c.height, y1 + p);
    o.width = x1 - x0; o.height = y1 - y0; o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height); return o.toDataURL('image/png');
  }

  // ---------- หน้าออกบิล ----------
  function drawIssue(m) {
    const t = tpl(); if (!t) { m.innerHTML = '<div class="empty">ไม่พบแม่แบบ</div>'; return; }
    if (!form || form.tpl !== t.code) form = newForm(t, null);
    const editing = !!form.bill, list = editing ? fieldsFor(t, '*') : fieldsFor(t, '@issue');
    const issueF = list.filter(f => f.at.indexOf('@issue') >= 0), laterF = list.filter(f => f.at.indexOf('@issue') < 0);
    m.innerHTML = (editing ? '<div class="warn">กำลังแก้ไขบิล <b>' + esc(form.bill.no) + '</b> <button class="btn sm" id="cancelEdit">ยกเลิกแก้ไข</button></div>' : '<div class="nextno">ผู้ออกบิล: ' + esc(S.user || '-') + ' · เลขบิลถัดไป <b id="nxno">' + esc(rsvGet(t.code) || 'JMB' + t.code + '…') + '</b></div>') +
      '<form id="frm" autocomplete="off">' + rowsHtml(t, issueF, form) +
      (laterF.length ? '<div class="sec">หัวข้อที่กรอกตอนเปลี่ยนสถานะ</div>' + rowsHtml(t, laterF, form) : '') +
      '</form><div class="bar"><button class="btn" id="clr">' + (editing ? 'ยกเลิก' : 'ล้าง') + '</button><button class="btn p" id="sv">' + (editing ? 'บันทึกการแก้ไข' : 'บันทึก + ดูบิล') + '</button></div>';
    const root = $('frm'); bindFields(root, t, form, list);
    if (!editing) rsvEnsure(t.code);
    form.bill && form.bill.img && Object.values(form.bill.img).length && loadFiles([].concat(...Object.values(form.bill.img))).then(() => list.filter(f => f.type === 'image').forEach(f => rerenderField(root, t, form, list, f)));
    root.onsubmit = e => e.preventDefault();
    root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); const ins = [...root.querySelectorAll('input:not([type=file]),textarea')]; const i = ins.indexOf(e.target); if (ins[i + 1]) ins[i + 1].focus(); else $('sv').click(); } });
    $('clr').onclick = () => { if (!editing && !confirm('ล้างข้อมูลที่กรอก?')) return; form = null; drawIssue(m); };
    if ($('cancelEdit')) $('cancelEdit').onclick = () => { form = null; drawIssue(m); };
    $('sv').onclick = async () => {
      if (!S.user) { if (window.API.DEMO) askUser(); else { localStorage.removeItem('jmb.ses'); location.reload(); } return; }
      if (!validate(root, t, form, editing ? list.filter(f => f.at.indexOf('@issue') >= 0) : list)) return;
      applyCalc(t, form.v, form.bill ? form.bill.v : null);
      if (!editing && !form.idAsked) { const pf = t.fields.find(f => idcardOf(t, f)); if (pf && t.pages.some(p => p.ifField === pf.label) && !(form.img[pf.id] || []).length) { idAsk(root, t, form, list, pf); return; } }
      const no = !editing && rsvGet(t.code);
      if (no) { // ปริ้นก่อน บันทึกเบื้องหลัง
        rsvTake(t.code); let rq = null;
        // เลขคิวขอตอนออกบิลจริงเท่านั้น (เดิมจองล่วงหน้าพร้อมเลขบิล ทำให้คิวข้าม) · หน้าปริ้นไม่มี {คิว} = ไม่ต้องรอ เซิร์ฟเวอร์แจกตอนบันทึก
        if (/\{คิว[}|]|"@คิว"/.test(JSON.stringify(t.pages.filter(p => (p.at || []).indexOf('@issue') >= 0)))) { const btn0 = $('sv'); busy(btn0, 1, 'กำลังขอเลขคิว…'); try { rq = await Promise.race([API.call('qnext', { tpl: t.code }), new Promise((_, rj) => setTimeout(() => rj(new Error('t')), 5000))]); } catch (e) { rq = null; } busy(btn0, 0); }
        const now = new Date().toISOString(), st0 = (t.statuses[0] || {}).name || '', img = {}, images = payloadImgs(form, list);
        Object.keys(images).forEach(fid => { img[fid] = images[fid].map((p, i) => { if (p.id) return p.id; const id = 'tmp_' + no + '_' + fid + '_' + i; FILES[id] = p.data; return id; }); });   // รูปเดิม (เช่น ใช้รูปบัตรเก่า) ใช้ไฟล์เดิม
        const b = { no, q: rq ? +rq.q : 0, tpl: t.code, at: now, by: S.user, st: st0, sat: now, done: false, ref: '', est: estOf(t, form), v: JSON.parse(JSON.stringify(form.v)), img, pending: true, log: [{ at: now, from: '', to: st0, by: S.user, note: 'ออกบิล' }] };
        upsert(b); saveCache(); form = null; draw();
        preview(b, t.pages.filter(p => (p.at || []).indexOf('@issue') >= 0).map(p => p.id));
        qAdd({ no, bill: { no, rsv: 1, at: now, tpl: t.code, by: S.user, v: b.v, est: b.est, q: rq ? +rq.q : 0, qd: rq ? rq.qd : '' }, images });
        rsvEnsure(t.code);
        return;
      }
      if (editing) { // แก้ไขบิล: อัปเดตบนจอทันที ส่งบันทึกเบื้องหลัง
        const ob = form.bill, images = payloadImgs(form, list), v = Object.assign({}, ob.v, JSON.parse(JSON.stringify(form.v)));
        const est = estOf(t, form), nb = Object.assign({}, ob, { v, est, img: tmpImgs(ob, images), pending: true });
        upsert(nb); saveCache(); form = null; draw(); toast('บันทึกการแก้ไขแล้ว');
        qAdd({ no: 'E|' + ob.no + '|' + Date.now(), bno: ob.no, kind: 'edit', bill: { no: ob.no, tpl: t.code, by: S.user, v, est }, images });
        return;
      }
      const btn = $('sv'); busy(btn, 1);
      try {
        const b = await API.call('save', { bill: { no: editing ? form.bill.no : '', tpl: t.code, by: S.user, v: form.v, est: estOf(t, form) }, images: payloadImgs(form, list) });
        keepLocalFiles(form, b);
        upsert(b); saveCache(); const was = editing; form = null; draw(); toast(was ? 'บันทึกการแก้ไขแล้ว' : 'บันทึกบิล ' + b.no + ' แล้ว');
        if (!was) preview(b, t.pages.filter(p => (p.at || []).indexOf('@issue') >= 0).map(p => p.id));
      } catch (e) { busy(btn, 0); toast('บันทึกไม่สำเร็จ: ' + e.message, 5000); }
    };
  }
  // ---------- จองเลขบิล + คิวบันทึกเบื้องหลัง ----------
  const rsvAll = () => { try { return JSON.parse(localStorage.getItem('jmb.rsv') || '{}'); } catch (e) { return {}; } };
  function rsvGet(code) {
    const no = rsvAll()[code], d = new Date(), ym = String(d.getFullYear() + 543).slice(-2) + String(d.getMonth() + 1).padStart(2, '0');
    return no && no.slice(3 + code.length, 7 + code.length) === ym ? no : '';   // เลขของเดือนก่อน = ทิ้ง จองใหม่
  }
  function rsvTake(code) { const a = rsvAll(); delete a[code]; localStorage.setItem('jmb.rsv', JSON.stringify(a)); const qa = rsvQAll(); delete qa[code]; localStorage.setItem('jmb.rsvq', JSON.stringify(qa)); }
  const rsvQAll = () => { try { return JSON.parse(localStorage.getItem('jmb.rsvq') || '{}'); } catch (e) { return {}; } };
  const qToday = () => { const d = new Date(); return String(d.getFullYear() + 543).slice(-2) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); };
  function rsvQ(code) { const o = rsvQAll()[code]; return o && o.q && o.qd === qToday() ? o : null; }   // คิวที่จองพร้อมเลขบิล ใช้ได้เฉพาะวันเดียวกัน
  const rsvBusy = {};
  async function rsvEnsure(code) {
    if (rsvGet(code) || rsvBusy[code]) return; rsvBusy[code] = 1;
    try { const r = await API.call('reserve', { tpl: code }); const a = rsvAll(); a[code] = r.no; localStorage.setItem('jmb.rsv', JSON.stringify(a)); const n = $('nxno'); if (n && S.cur === code) n.textContent = r.no; }
    catch (e) {} finally { rsvBusy[code] = 0; }
  }
  // คิวเก็บใน IndexedDB (มีรูป) ปิดแอปแล้วเปิดใหม่ก็ส่งต่อได้
  let Q = [], qRun = false, qErr = '', qWait = 0;
  const idb = () => new Promise((res, rej) => { const r = indexedDB.open('jmbill', 1); r.onupgradeneeded = () => r.result.createObjectStore('q', { keyPath: 'no' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function idbDo(mode, fn) { try { const d = await idb(); return await new Promise((res, rej) => { const tx = d.transaction('q', mode), st = tx.objectStore('q'), r = fn(st); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); }); } catch (e) { return null; } }
  async function qLoad() {
    Q = ((await idbDo('readonly', st => st.getAll())) || []).sort((a, b) => (a.seq || 0) - (b.seq || 0));
    Q.forEach(q => { if (q.kind) return; if (!S.bills.some(b => b.no === q.no)) { const t = tpl(q.bill.tpl); if (!t) return; const st0 = (t.statuses[0] || {}).name || ''; S.bills.push({ no: q.no, tpl: q.bill.tpl, at: q.bill.at, by: q.bill.by, st: st0, sat: q.bill.at, done: false, ref: '', v: q.bill.v, img: {}, pending: true, log: [] }); } });
    qBadge(); qPump();
  }
  async function qAdd(item) { item.seq = Date.now() + Q.length / 1000; Q.push(item); await idbDo('readwrite', st => st.put(item)); qBadge(); qPump(); }
  async function qPump() {
    if (qRun || !Q.length) return; qRun = true;
    while (Q.length) {
      const it = Q[0];
      try {
        const bno = qBno(it);
        const b = it.kind === 'del' ? await API.call('billDel', it.req) : it.kind === 'status' ? await API.call('status', Object.assign({}, it.req, { images: fixTmp(it.req.images) })) : await API.call('save', { bill: it.bill, images: fixTmp(it.images) });
        const old = S.bills.find(x => x.no === bno);
        if (old) Object.keys(old.img || {}).forEach(fid => (old.img[fid] || []).forEach((id, i) => { const nid = (b.img[fid] || [])[i]; if (!nid) return; if (FILES[id]) FILES[nid] = FILES[id]; if (/^tmp_/.test(id)) TMPMAP[id] = nid; }));
        if (!Q.slice(1).some(x => qBno(x) === bno)) upsert(b);   // ยังมีรายการของบิลนี้รอในคิว = คงหน้าจอตามที่แก้ล่าสุดไว้ก่อน
        saveCache(); Q.shift(); await idbDo('readwrite', st => st.delete(it.no)); qErr = ''; qWait = 0;
        if (S.view !== 'issue') draw();
      } catch (e) {
        qErr = e.message; qWait = Math.min(60000, (qWait || 3000) * 2); qBadge();
        qRun = false; setTimeout(qPump, qWait); return;
      }
      qBadge();
    }
    qRun = false; qBadge();
  }
  const qBno = q => q.bno || q.no, TMPMAP = {};
  // รูปที่ยังมีแต่ไอดีชั่วคราว (บิลยังไม่บันทึกตอนกด) -> ไอดีจริง หรือส่งข้อมูลรูปไปแทน
  function fixTmp(images) { const out = {}; Object.keys(images || {}).forEach(fid => { out[fid] = images[fid].map(p => p.id && /^tmp_/.test(p.id) ? (TMPMAP[p.id] ? { id: TMPMAP[p.id] } : FILES[p.id] ? { data: FILES[p.id] } : null) : p).filter(Boolean); }); return out; }
  // รูปใหม่ในฟอร์ม -> ไอดีชั่วคราวเพื่อแสดง/ปริ้นได้ทันที
  function tmpImgs(b, images) { const img = Object.assign({}, b.img || {}), k = Date.now(); Object.keys(images).forEach(fid => { img[fid] = images[fid].map((p, i) => { if (p.id) return p.id; const id = 'tmp_' + b.no + '_' + fid + '_' + k + '_' + i; FILES[id] = p.data; return id; }); }); return img; }
  // ป้ายงานเบื้องหลัง (มุมขวาบน ข้างป้ายคิวบิล): หมุน "กำลัง…" → "✓ …" แล้วหายไป · ใช้กับบันทึกลูกค้า และส่งปริ้นเครื่องกลาง
  let cbN = 0;
  function bgBadge() {
    let el = $('cb'); if (!el) { el = document.createElement('span'); el.id = 'cb'; const qb = $('qb'); qb.parentNode.insertBefore(el, qb); }
    const n = ++cbN; clearTimeout(el._t); el.hidden = false; el.onclick = null;
    const live = () => n === cbN;
    return {
      spin: txt => { if (!live()) return; el.className = 'qb cbb'; el.innerHTML = '<i class="spin"></i>' + esc(txt); },
      ok: (txt, ms) => { if (!live()) return; el.className = 'qb cbb ok'; el.textContent = '✓ ' + txt; el.onclick = null; el._t = setTimeout(() => el.hidden = true, ms || 3000); },
      bad: (txt, why) => { if (!live()) return; el.className = 'qb bad'; el.textContent = '⚠ ' + txt; el.onclick = () => { toast(why, 5000); el.hidden = true; }; el._t = setTimeout(() => el.hidden = true, 20000); }
    };
  }
  function custBg(pr) {
    const B = bgBadge(); B.spin('กำลังบันทึกข้อมูล');
    pr.then(r => B.ok('บันทึกเสร็จ' + (r && r.cid ? ' ' + r.cid : '')), e => B.bad('บันทึกลูกค้าไม่สำเร็จ', 'บันทึกข้อมูลลูกค้าไม่สำเร็จ: ' + e.message + ' · ข้อมูลอยู่ในฟอร์มแล้ว ระบบจะบันทึกให้ตอนออกบิล'));
  }
  // ส่งแผ่นบิลที่วาดแล้วไปเครื่องปริ้นกลาง แล้วคอยดูสถานะจนปริ้นเสร็จ
  // ไม่พบเครื่องกลาง (ไม่ได้มาดึงคิวเกิน 30 วิ หรือไม่รับงานภายใน 20 วิ) → ยกเลิกงานนี้เลย ไม่ค้างไว้ปริ้นทีหลัง
  // ส่งตรงผ่านไวไฟ (ทดลอง · Chrome Android/คอม): มือถือส่งรูปเข้าคอมที่ร้านโดยตรง ไม่ผ่านเซิร์ฟเวอร์ · ส่งไม่ได้ → ส่งผ่านเซิร์ฟเวอร์เหมือนเดิม
  // iPhone (Safari) ยังบล็อกการเรียกเครื่องในวงแลนจากหน้า https จึงใช้ทางเซิร์ฟเวอร์อย่างเดียว
  const IOSD = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), IOS = IOSD && location.protocol === 'https:';   // iPhone บล็อกเฉพาะตอนเปิดจากเว็บ https · เปิดผ่านเครื่องกลาง http://IP:8787 ส่งไวไฟได้
  const lanOn = () => !IOS && localStorage.getItem('jmb.lan') !== '0';
  async function lanFetch(url, opt, ms) {
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms);
    try { const r = await fetch(url, Object.assign({ signal: ac.signal, cache: 'no-store', targetAddressSpace: 'local' }, opt || {})); return await r.json(); } finally { clearTimeout(tm); }
  }
  let lanWhy = '';
  async function lanSend(b, imgs, names, t0, lid, B, force, po) {
    lanWhy = IOS ? 'iPhone ส่งไวไฟไม่ได้เมื่อเปิดแอปจากเว็บปกติ · ให้เปิดแอปที่ http://IP-เครื่องกลาง:8787 แทน' : 'ปิดส่งตรงไวไฟไว้'; if (IOS || (!force && !lanOn())) return null;
    if (force || !stLast || Date.now() - (stLast.at || 0) > 45000) await stCheck(true);
    const sts = ((stLast && stLast.st) || []).filter(x => !x.off && x.lan && x.lk && x.port && (!po || !po.sid || !x.sid || x.sid === po.sid));   // ปริ้นไฟล์: ส่งตรงไปคอมที่มีเครื่องปริ้นที่เลือก
    lanWhy = sts.length ? '' : 'เครื่องกลางไม่ได้เปิดรับงานไวไฟ (ต้องเป็นโปรแกรม v3.0 ขึ้นไป + Code.gs v0.1.90)';
    for (const st of sts) for (const ip of String(st.lan).split(',').filter(Boolean)) {
      const base = 'http://' + ip + ':' + st.port, k = encodeURIComponent(st.lk);
      let p; try { p = await lanFetch(base + '/ping?k=' + k, null, 1500); } catch (e) { lanWhy = 'ต่อ ' + ip + ':' + st.port + ' ไม่ได้ (คนละวงไวไฟ / Firewall / ยังไม่กดอนุญาตใน Chrome)'; continue; }
      if (!p || !p.ok || !p.auto) { lanWhy = (p && p.error) || 'เครื่องกลางหยุดปริ้นอัตโนมัติอยู่'; continue; }
      B.spin('กำลังส่งตรงทางไวไฟ ' + b.no);
      try { const r = await lanFetch(base + '/print', { method: 'POST', body: JSON.stringify({ k: st.lk, id: lid, bno: b.no, by: S.user || '', names: names.join(', '), t0, imgs, po }) }, po ? 60000 : 20000); if (r && r.ok) return { base, k, sn: p.n || st.n }; lanWhy = (r && r.error) || 'เครื่องกลางไม่รับงาน'; }
      catch (e) { return null; }   // ส่งไปแล้วแต่ไม่รู้ผล → ส่งผ่านเซิร์ฟเวอร์ต่อ (เครื่องกลางเช็ครหัสงานเดียวกัน ไม่ปริ้นซ้ำ)
    }
    return null;
  }
  async function lanWatch(b, L, lid, t0, B) {
    B.spin('กำลังปริ้นที่ ' + L.sn + ' (ไวไฟ)'); let miss = 0;
    for (let i = 0; i < 120; i++) {
      await new Promise(z => setTimeout(z, 1000));
      let x; try { x = await lanFetch(L.base + '/stat?k=' + L.k + '&id=' + encodeURIComponent(lid), null, 3000); miss = 0; } catch (e) { if (++miss >= 8) break; continue; }
      const sec = Math.round((Date.now() - t0) / 1000);
      if (x.st === 'ปริ้นแล้ว') return B.ok('ปริ้นแล้ว ' + b.no + ' ที่ ' + (x.sn || L.sn) + ' ทางไวไฟ (' + sec + ' วิ)', 5000);
      if (x.st === 'ผิดพลาด') return B.bad('ปริ้นไม่สำเร็จ', 'เครื่องกลางปริ้น ' + b.no + ' ไม่สำเร็จ: ' + (x.err || '-') + ' · กดปริ้นซ้ำที่โปรแกรมเครื่องกลางหรือส่งใหม่');
    }
    B.bad('ไม่รู้ผลปริ้น', 'ส่งบิล ' + b.no + ' ทางไวไฟแล้ว แต่ยังไม่ได้ผลปริ้น · ดูที่โปรแกรมเครื่องกลาง');
  }
  // opt.mode: auto = ไวไฟก่อนแล้วค่อยเซิร์ฟเวอร์ · lan = ไวไฟอย่างเดียว · srv = เซิร์ฟเวอร์อย่างเดียว · opt.draw(via) = วาดแผ่นตามทางที่ส่ง (ทดลองปริ้น) · opt.on(ข้อความ, 1/0/-1) = แจ้งผล
  async function stationSend(b, canvases, names, opt) {
    opt = opt || {}; const B0 = bgBadge(), on = opt.on || (() => {}), t0 = Date.now(), mode = opt.mode || 'auto';
    const B = { spin: t => { B0.spin(t); on(t, 0); }, ok: (t, ms) => { B0.ok(t, ms); on(t, 1); }, bad: (t, w) => { B0.bad(t, w); on(t + ' · ' + w, -1); } };
    B.spin('กำลังส่งปริ้น ' + b.no);
    const imgsOf = via => (opt.draw ? opt.draw(via) : canvases).map(c => c.toDataURL('image/jpeg', 0.85)), lid = 'L' + t0.toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6);
    if (mode !== 'srv' && !IOS && (mode === 'lan' || lanOn())) {
      const L = await lanSend(b, imgsOf('ไวไฟ (ส่งตรง)'), names, t0, lid, B, mode === 'lan', opt.po).catch(e => { lanWhy = e.message; return null; });
      if (L) return lanWatch(b, L, lid, t0, B);
      if (mode === 'lan') return B.bad('ส่งทางไวไฟไม่ได้', lanWhy || 'ไม่พบเครื่องกลางในวงไวไฟ');
    } else if (mode === 'lan') { return B.bad('ส่งทางไวไฟไม่ได้', IOS ? 'iPhone ส่งไวไฟไม่ได้เมื่อเปิดแอปจากเว็บปกติ · ให้เปิดแอปที่ http://IP-เครื่องกลาง:8787 แทน' : 'ปิดส่งตรงไวไฟไว้');
    }
    B.spin('กำลังส่งปริ้นผ่านเซิร์ฟเวอร์ ' + b.no);
    const imgs = imgsOf('เซิร์ฟเวอร์');
    if (opt.po && imgs.length > 20) return B.bad('ส่งผ่านเซิร์ฟเวอร์ได้ไม่เกิน 20 หน้า', 'ไฟล์นี้ ' + imgs.length + ' หน้า ส่งผ่านเซิร์ฟเวอร์ได้ครั้งละไม่เกิน 20 หน้า · เลือกหน้าน้อยลง หรือส่งทางไวไฟ' + (lanWhy ? ' (ไวไฟ: ' + lanWhy + ')' : ''));
    let r; try { r = await API.call('printQ', { bno: b.no, by: S.user || '', names: names.join(', '), t0, lid, imgs, po: opt.po }); }
    catch (e) { B.bad('ส่งปริ้นไม่สำเร็จ', 'ส่งปริ้นไม่สำเร็จ: ' + e.message + ' · ลองกดปริ้นซ้ำ หรือเอาติ๊ก "ส่งไปเครื่องปริ้นกลาง" ออกเพื่อปริ้นจากเครื่องนี้'); return; }
    const cancel = async why => { let st = ''; try { st = await API.call('printCancel', { id: r.id, why }); } catch (e) {} if (st && st !== 'ยกเลิก') return false; B.bad('ไม่พบเครื่องปริ้นกลาง · ยกเลิกแล้ว', 'ยกเลิกงานปริ้น ' + b.no + ' แล้ว: ' + why + ' · ตรวจว่าเปิดโปรแกรมเครื่องปริ้นกลางที่คอมไว้ แล้วกดปริ้นซ้ำ หรือเอาติ๊ก "ส่งไปเครื่องปริ้นกลาง" ออกเพื่อปริ้นจากเครื่องนี้'); return true; };
    if (r.seen < 0 || r.seen > 30) { if (await cancel('เครื่องกลางไม่ได้ออนไลน์' + (r.seen > 0 ? ' (ล่าสุด ' + Math.round(r.seen / 60) + ' นาทีก่อน)' : ''))) return; }
    B.spin('รอเครื่องกลางรับงาน');
    for (let i = 0; i < 45; i++) {
      await new Promise(z => setTimeout(z, 2000));
      let x = null; try { x = await API.call('printStat', { id: r.id }); } catch (e) { continue; }
      if (!x) return;
      const sec = Math.round((Date.now() - t0) / 1000);
      if (x.st === 'ปริ้นแล้ว') return B.ok('ปริ้นแล้ว ' + b.no + (x.sn ? ' ที่ ' + x.sn : '') + ' ผ่านเซิร์ฟเวอร์ (' + sec + ' วิ)', 5000);
      if (x.st === 'ผิดพลาด') return B.bad('ปริ้นไม่สำเร็จ · ยกเลิกแล้ว', 'เครื่องกลางปริ้น ' + b.no + ' ไม่สำเร็จ: ' + (x.note || '-') + ' · งานนี้ยกเลิกแล้ว กดปริ้นซ้ำที่โปรแกรมเครื่องกลางหรือส่งใหม่');
      if (x.st === 'ยกเลิก') return B.bad('ยกเลิกแล้ว', 'งานปริ้น ' + b.no + ' ถูกยกเลิก');
      if (x.st === 'รอ' && Date.now() - t0 > 20000) { if (await cancel('เครื่องกลางไม่รับงานภายใน 20 วินาที')) return; }
      B.spin(x.st === 'กำลังปริ้น' ? 'กำลังปริ้นที่ ' + (x.sn || 'เครื่องกลาง') : 'รอเครื่องกลางรับงาน');
    }
    B.bad('ไม่รู้ผลปริ้น', 'ยังไม่ได้ผลปริ้นบิล ' + b.no + ' จากเครื่องกลาง · ดูที่โปรแกรมเครื่องกลาง');
  }
  // ไอคอนเครื่องปริ้นกลางบนหัวแอป: เช็กทุก 30 วิ (เฉพาะเครื่องที่ติ๊กส่งไปเครื่องปริ้นกลาง) · ไม่ออนไลน์ = เครื่องปริ้นมีกากบาทแดง
  let stLast = null;
  async function stCheck(force) {
    let el = $('stb'); if (!el) { el = document.createElement('span'); el.id = 'stb'; const qb = $('qb'); if (!qb) return; qb.parentNode.insertBefore(el, qb); el.onclick = () => testPrint(); }
    el.hidden = false; if (!force && document.hidden) return;   // ไอคอนแสดงเสมอ (กดเพื่อทดลองปริ้น)
    try { const r = await API.call('printSt', {}); const on = (r.st || []).some(x => !x.off) && r.seen >= 0 && r.seen < 30; stLast = { on, seen: r.seen, st: r.st || [], at: Date.now() }; }
    catch (e) { if (stLast) return; stLast = { on: false, seen: -1, st: [] }; }
    el.className = 'stb' + (stLast.on ? ' on' : ' off'); el.title = stLast.on ? 'เครื่องปริ้นกลางออนไลน์' : 'เครื่องปริ้นกลางไม่ได้เปิด';
    el.innerHTML = '🖨' + (stLast.on ? '<i class="ok"></i>' : '<i class="x">✕</i>');
  }
  setInterval(stCheck, 30000); [1500, 5000].forEach(ms => setTimeout(() => stCheck(), ms));   // เปิดแอปแล้วขึ้นไอคอนเลย ไม่ต้องรอ 30 วิ document.addEventListener('visibilitychange', () => { if (!document.hidden) stCheck(); });
  // ---------- ทดลองปริ้น (กดไอคอนเครื่องปริ้นบนหัวแอป) ----------
  function devName() {
    const u = navigator.userAgent, os = /Android/.test(u) ? 'Android' : IOSD ? (/iPad/.test(u) || navigator.maxTouchPoints > 1 && !/iPhone/.test(u) ? 'iPad' : 'iPhone') : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'อื่นๆ';
    const br = /EdgA?\//.test(u) ? 'Edge' : /SamsungBrowser/.test(u) ? 'Samsung' : /CriOS|Chrome\//.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'เบราว์เซอร์';
    return os + ' · ' + br;
  }
  function testPage(via) {   // แบบประหยัดหมึก: ขอบส้มบาง 4 ด้าน + ข้อความ 3 บรรทัดชิดซ้ายบน
    const W = 1240, H = 1748, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), F = "'Sarabun', 'Noto Sans Thai', sans-serif";
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.strokeStyle = '#ea580c'; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6);
    const now = new Date(); g.fillStyle = '#111'; g.textAlign = 'left'; g.textBaseline = 'top';
    g.font = 'bold 44px ' + F; g.fillText('ทดลองปริ้น', 40, 36);
    g.font = '30px ' + F; g.fillText(R.thDateTime(now.toISOString()) + ':' + String(now.getSeconds()).padStart(2, '0') + ' น. · ' + (S.user || '-') + ' · ' + devName(), 40, 96);
    g.fillText('ส่งทาง: ' + via + ' · แอป ' + VERSION, 40, 138);
    return c;
  }
  async function testPrint() {
    const o = ov('<h3>🖨 เครื่องปริ้นกลาง <button class="x" data-close>✕</button></h3><div class="tabs2"><button class="on" data-t2="t">ทดลองปริ้น</button><button data-t2="f">📄 ปริ้นไฟล์</button></div><div id="tpT"><div id="tpst" class="hint">กำลังเช็กเครื่องปริ้นกลาง…</div>' +
      '<div class="hint" style="margin:8px 0">เครื่องนี้: ' + esc(devName()) + ' · ส่งแผ่นทดสอบกรอบส้มไปเครื่องปริ้นกลาง ในแผ่นจะบอกวันเวลา ผู้สั่ง และทางที่ส่ง</div>' +
      '<div class="row" style="flex-wrap:wrap;gap:8px"><button class="btn p" data-m="auto">ทดลองปริ้น (ไวไฟก่อน)</button>' + (IOS ? '' : '<button class="btn" data-m="lan">📶 เฉพาะไวไฟ</button>') + '<button class="btn" data-m="srv">☁ เฉพาะเซิร์ฟเวอร์</button></div>' +
      '<div id="tpres" class="hint" style="margin-top:10px"></div></div><div id="tpF" hidden></div>');
    const st = o.querySelector('#tpst'), res = o.querySelector('#tpres');
    o.querySelectorAll('[data-t2]').forEach(b => b.onclick = () => { o.querySelectorAll('[data-t2]').forEach(x => x.classList.toggle('on', x === b)); o.querySelector('#tpT').hidden = b.dataset.t2 !== 't'; o.querySelector('#tpF').hidden = b.dataset.t2 !== 'f'; if (b.dataset.t2 === 'f' && !o._pf) { o._pf = 1; printFile(o.querySelector('#tpF')); } });
    await stCheck(true); const r = stLast || { st: [] }, sv = showVer.sv, svOld = !window.API.DEMO && vnum(sv) < vnum('v0.1.90');
    st.innerHTML = (svOld ? '<b style="color:#dc2626">⚠ Code.gs ยังเป็น ' + esc(sv || 'รุ่นเก่า') + ' ต้องอัปเดตเป็น v0.1.90 ขึ้นไป ถึงจะส่งไวไฟได้</b><br>' : '') + (r.on ? 'เครื่องปริ้นกลางออนไลน์: ' + r.st.map(x => esc(x.p + '. ' + x.n) + (x.off ? ' (หยุดอยู่)' : x.b ? ' (กำลังปริ้น)' : '') + (x.lan ? ' · 📶 รับไวไฟที่ ' + esc(String(x.lan).split(',').map(ip => ip + ':' + x.port).join(', ')) : ' · ไม่ได้เปิดรับไวไฟ')).join('<br>') : 'เครื่องปริ้นกลางไม่ได้เปิด' + (r.seen > 0 ? ' (ออนไลน์ล่าสุด ' + (r.seen < 3600 ? Math.round(r.seen / 60) + ' นาที' : Math.round(r.seen / 3600) + ' ชม.') + 'ก่อน)' : ''));
    if (IOS) { const s0 = (r.st || []).find(x => x.lan && x.port); st.innerHTML += '<div style="margin-top:8px;padding:8px;background:#fff7ed;border-radius:8px">📶 iPhone ปริ้นทางไวไฟได้ ต้องเปิดแอปผ่านเครื่องปริ้นกลาง (ต่อไวไฟร้าน)' + (s0 ? ': <a href="http://' + esc(String(s0.lan).split(',')[0]) + ':' + s0.port + '/" target="_blank">http://' + esc(String(s0.lan).split(',')[0]) + ':' + s0.port + '</a> แล้วกด แชร์ → เพิ่มไปยังหน้าจอโฮม · ล็อกอินใหม่ 1 ครั้ง' : ' (เครื่องกลางยังไม่เปิดรับไวไฟ)') + '</div>'; }
    o.querySelectorAll('[data-m]').forEach(bt => bt.onclick = () => {
      const m = bt.dataset.m; res.style.color = ''; res.textContent = 'กำลังส่ง…';
      stationSend({ no: 'ทดลองปริ้น' }, null, ['ทดลอง · ' + devName()], { mode: m, draw: via => [testPage(via)], on: (t, k) => { res.textContent = t; res.style.color = k > 0 ? '#16a34a' : k < 0 ? '#dc2626' : ''; } });
    });
  }
  // ---------- ปริ้นไฟล์ (PDF / JPG / PNG) ไปเครื่องปริ้นกลาง ด้วยค่าปริ้นที่เลือกในแอป ----------
  const MEDIA_TH = { Plain: 'กระดาษธรรมดา', Photographic: 'กระดาษภาพ', PhotographicGlossy: 'ภาพมัน', PhotographicHighGloss: 'ภาพมันพิเศษ', PhotographicSemiGloss: 'ภาพกึ่งมัน', PhotographicSatin: 'ภาพซาติน', PhotographicMatte: 'ภาพด้าน', PhotographicFilm: 'ฟิล์มภาพ', CardStock: 'กระดาษการ์ด', Bond: 'กระดาษปอนด์', Label: 'สติกเกอร์/ฉลาก', EnvelopePlain: 'ซองจดหมาย', EnvelopeWindow: 'ซองมีช่อง', Transparency: 'แผ่นใส', Stationery: 'กระดาษหัวจดหมาย', Archival: 'กระดาษเก็บถาวร', HighResolution: 'กระดาษความละเอียดสูง', TShirtTransfer: 'กระดาษรีดเสื้อ', Fabric: 'ผ้า', Continuous: 'กระดาษต่อเนื่อง', BackPrintFilm: 'ฟิล์มปริ้นหลัง' };
  const QUAL = [['Draft', 'ร่าง', 100], ['Medium', 'ปกติ', 150], ['High', 'สูง', 200]];
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return loadPdfJs.p = loadPdfJs.p || new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'lib/pdfjs/pdf.min.js'; sc.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdfjs/pdf.worker.min.js'; ok(window.pdfjsLib); }; sc.onerror = () => { loadPdfJs.p = null; no(new Error('โหลดตัวอ่าน PDF ไม่สำเร็จ')); }; document.head.appendChild(sc); });
  }
  async function printFile(box) {
    const P = { pages: [], sel: [], name: '', kind: '', pdf: null, q: 'Medium', c: true, or: 'auto', fit: 'fit', n: 1, z: '', m: '', key: '' };
    let prns = [];
    box.innerHTML = '<label class="pfbox"><input type="file" id="pffile" accept="application/pdf,image/jpeg,image/png" hidden><span class="pfi">📄</span><span id="pfname"><b>เลือกไฟล์ PDF หรือรูป (JPG/PNG)</b><br><span class="hint">แตะเพื่อเลือกไฟล์จากเครื่อง</span></span><span class="pfch">เลือกไฟล์</span></label>' +
      '<div id="pfpg"></div><div id="pfopt" class="hint" style="margin-top:8px">กำลังดูเครื่องปริ้นที่เปิดอยู่…</div><div id="pfres" class="hint" style="margin-top:8px"></div>';
    const $b = q => box.querySelector(q), res = $b('#pfres');
    const chips = (k, list, cur) => '<div class="chips">' + list.map(x => '<button type="button" class="chip sm' + (String(cur) === String(x[0]) ? ' on' : '') + '" data-pk="' + k + '" data-pv="' + esc(x[0]) + '">' + esc(x[1]) + '</button>').join('') + '</div>';
    const cur = () => prns.find(x => x.key === P.key) || prns[0];
    function drawOpts() {
      const el = $b('#pfopt'); if (!prns.length) { el.innerHTML = '⚠ ไม่พบเครื่องปริ้นกลางที่ส่งรายชื่อเครื่องปริ้นมา (ต้องเปิดโปรแกรมเครื่องปริ้นกลาง v3.12 ขึ้นไป + Code.gs v0.1.106)'; return; }
      const p = cur(); P.key = p.key; if (p.z.indexOf(P.z) < 0) P.z = (p.z.find(z => /^A4\b/i.test(z)) || p.z[0] || ''); if (p.m.indexOf(P.m) < 0) P.m = p.m.indexOf('Plain') >= 0 ? 'Plain' : (p.m[0] || ''); if (!p.c) P.c = false;
      const n = P.sel.length;
      el.className = ''; el.innerHTML =
        '<div class="f"><label>เครื่องปริ้น</label><select id="pfprn">' + prns.map(x => '<option value="' + esc(x.key) + '"' + (x.key === P.key ? ' selected' : '') + '>' + esc(x.p + ' · ' + x.sn) + '</option>').join('') + '</select></div>' +
        '<div class="f"><label>ขนาดกระดาษ</label><select id="pfz">' + p.z.map(z => '<option' + (z === P.z ? ' selected' : '') + '>' + esc(z) + '</option>').join('') + '</select></div>' +
        (p.m.length ? '<div class="f"><label>ประเภทกระดาษ</label>' + chips('m', p.m.map(m => [m, MEDIA_TH[m] || m]), P.m) + '</div>' : '') +
        '<div class="f"><label>คุณภาพ</label>' + chips('q', QUAL.map(x => [x[0], x[1]]), P.q) + '</div>' +
        '<div class="grid2"><div class="f"><label>สี</label>' + (p.c ? chips('c', [[1, 'สี'], [0, 'ขาวดำ']], P.c ? 1 : 0) : '<div class="hint">เครื่องนี้ปริ้นขาวดำ</div>') + '</div><div class="f"><label>แนวกระดาษ</label>' + chips('or', [['auto', 'ตามไฟล์'], ['P', 'ตั้ง'], ['L', 'นอน']], P.or) + '</div></div>' +
        '<div class="grid2"><div class="f"><label>ขนาดบนกระดาษ</label>' + chips('fit', P.kind === 'img' ? [['fit', 'พอดีกระดาษ']] : [['fit', 'พอดีกระดาษ'], ['100', '100%']], P.fit) + '</div><div class="f"><label>จำนวนชุด</label><div class="pfn"><button type="button" class="pm" data-n="-1">−</button><b>' + P.n + '</b><button type="button" class="pm" data-n="1">+</button></div></div></div>' +
        '<button class="btn p" id="pfgo" style="width:100%;margin-top:6px"' + (n ? '' : ' disabled') + '>🖨 ' + (n ? 'ปริ้น ' + n + ' หน้า' + (P.n > 1 ? ' × ' + P.n + ' ชุด' : '') : 'เลือกไฟล์ก่อน') + '</button>' +
        '<div class="hint" style="margin-top:6px;color:#9a3412">ตัวเลือกกระดาษ/ประเภท ดึงจากไดรเวอร์ของเครื่องปริ้นที่เลือก · ค่าเหล่านี้ใช้กับงานนี้งานเดียว ไม่เปลี่ยนค่าตั้งของบิล · ส่งผ่านเซิร์ฟเวอร์ได้ไม่เกิน 20 หน้า</div>';
      $b('#pfprn').onchange = e => { P.key = e.target.value; drawOpts(); };
      $b('#pfz').onchange = e => { P.z = e.target.value; };
      el.querySelectorAll('[data-pk]').forEach(c => c.onclick = () => { const k = c.dataset.pk, v = c.dataset.pv; P[k] = k === 'c' ? v === '1' : v; drawOpts(); });
      el.querySelectorAll('[data-n]').forEach(c => c.onclick = () => { P.n = Math.max(1, Math.min(20, P.n + +c.dataset.n)); drawOpts(); });
      $b('#pfgo').onclick = go;
    }
    function drawPages() {
      const el = $b('#pfpg'); if (!P.pages.length) { el.innerHTML = ''; return; }
      el.innerHTML = '<div class="hint" style="margin:8px 0 4px">หน้าที่จะปริ้น (แตะเพื่อติ๊ก/เอาออก) · เลือกแล้ว ' + P.sel.length + '/' + P.pages.length + ' <button type="button" class="btn sm" id="pfall">' + (P.sel.length === P.pages.length ? 'เอาออกทั้งหมด' : 'ติ๊กทั้งหมด') + '</button></div><div class="pfpgs"></div>';
      const g = el.querySelector('.pfpgs');
      P.pages.forEach((th, i) => { const d = document.createElement('div'); d.className = 'pfpg' + (P.sel.indexOf(i) >= 0 ? '' : ' off'); d.appendChild(th); const t = document.createElement('i'); t.textContent = P.sel.indexOf(i) >= 0 ? '✓' : (i + 1); d.appendChild(t); d.onclick = () => { const k = P.sel.indexOf(i); if (k >= 0) P.sel.splice(k, 1); else { P.sel.push(i); P.sel.sort((a, b) => a - b); } drawPages(); drawOpts(); }; g.appendChild(d); });
      el.querySelector('#pfall').onclick = () => { P.sel = P.sel.length === P.pages.length ? [] : P.pages.map((x, i) => i); drawPages(); drawOpts(); };
    }
    const thumb = (src, w, h) => { const c = document.createElement('canvas'), k = 120 / Math.max(w, h); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c; };
    $b('#pffile').onchange = async e => {
      const f = e.target.files && e.target.files[0]; if (!f) return; res.textContent = ''; P.pages = []; P.sel = []; P.pdf = null; P.img = null; P.name = f.name;
      $b('#pfname').innerHTML = '<b>' + esc(f.name) + '</b><br><span class="hint">กำลังอ่านไฟล์…</span>';
      try {
        if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) {
          P.kind = 'pdf'; const lib = await loadPdfJs(); P.pdf = await lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
          const N = P.pdf.numPages;
          for (let i = 1; i <= Math.min(N, 60); i++) { const pg = await P.pdf.getPage(i), vp = pg.getViewport({ scale: 1 }), k = 120 / Math.max(vp.width, vp.height), v2 = pg.getViewport({ scale: k }), c = document.createElement('canvas'); c.width = Math.ceil(v2.width); c.height = Math.ceil(v2.height); await pg.render({ canvasContext: c.getContext('2d'), viewport: v2 }).promise; P.pages.push(c); }
          if (N > 60) toast('ไฟล์มี ' + N + ' หน้า แสดงได้ 60 หน้าแรก', 4000);
        } else {
          P.kind = 'img'; P.fit = 'fit'; const url = URL.createObjectURL(f); P.img = await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('เปิดรูปไม่ได้')); im.src = url; });
          P.pages = [thumb(P.img, P.img.naturalWidth, P.img.naturalHeight)];
        }
        P.sel = P.pages.map((x, i) => i);
        $b('#pfname').innerHTML = '<b>' + esc(f.name) + '</b><br><span class="hint">' + (P.kind === 'pdf' ? P.pdf.numPages + ' หน้า · ' : 'รูป · ') + Math.round(f.size / 1024) + ' KB</span>';
      } catch (er) { $b('#pfname').innerHTML = '<b>' + esc(f.name) + '</b><br><span style="color:#dc2626">อ่านไฟล์ไม่ได้: ' + esc(er.message) + '</span>'; P.pages = []; P.sel = []; }
      drawPages(); drawOpts(); e.target.value = '';
    };
    async function render(i) {   // แปลงหน้าเป็นรูปตาม dpi ของคุณภาพ (ด้านยาวไม่เกิน 3500 px)
      const dpi = (QUAL.find(x => x[0] === P.q) || QUAL[1])[2];
      if (P.kind === 'img') { const im = P.img, k = Math.min(1, 3000 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); return { c, dpi: 0 }; }
      const pg = await P.pdf.getPage(i + 1), v1 = pg.getViewport({ scale: 1 }); let sc = dpi / 72; if (Math.max(v1.width, v1.height) * sc > 3500) sc = 3500 / Math.max(v1.width, v1.height);
      const vp = pg.getViewport({ scale: sc }), c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      await pg.render({ canvasContext: g, viewport: vp }).promise; return { c, dpi: sc * 72 };
    }
    async function go() {
      const p = cur(); if (!p || !P.sel.length) return; const bt = $b('#pfgo'); bt.disabled = true; res.style.color = ''; res.textContent = 'กำลังเตรียมหน้า…';
      try {
        const cs = []; let dpi = 0; for (const i of P.sel) { res.textContent = 'กำลังเตรียมหน้า ' + (cs.length + 1) + '/' + P.sel.length + '…'; const r = await render(i); cs.push(r.c); dpi = r.dpi; }
        const ql = (QUAL.find(x => x[0] === P.q) || [])[1], po = { sid: p.sid, prn: p.p, z: P.z, m: P.m, mt: MEDIA_TH[P.m] || P.m, q: P.q, ql, c: !!P.c, or: P.or, fit: P.fit, dpi: Math.round(dpi), n: P.n, file: P.name };
        const names = P.sel.map(i => 'หน้า ' + (i + 1));
        stationSend({ no: '📄 ' + P.name.slice(0, 60) }, cs, [names.length > 6 ? P.sel.length + ' หน้า' : names.join(', ')], { mode: 'auto', po, on: (t, k) => { res.textContent = t; res.style.color = k > 0 ? '#16a34a' : k < 0 ? '#dc2626' : ''; if (k) bt.disabled = false; } });
      } catch (er) { res.style.color = '#dc2626'; res.textContent = 'เตรียมไฟล์ไม่สำเร็จ: ' + er.message; bt.disabled = false; }
    }
    try { const r = await API.call('printSt', { caps: 1 }); (r.st || []).filter(x => !x.off).forEach(x => (x.caps || []).forEach(c => prns.push({ key: (x.sid || x.n) + '|' + c.p, sid: x.sid || '', sn: x.n, p: c.p, z: c.z || [], m: c.m || [], c: !!c.c }))); }
    catch (e) { $b('#pfopt').textContent = 'เช็กเครื่องปริ้นกลางไม่ได้: ' + e.message; return; }
    drawOpts();
  }
  function qBadge() {
    const el = $('qb'); if (!el) return;
    el.hidden = !Q.length; if (!Q.length) return;
    el.className = 'qb' + (qErr ? ' bad' : '');
    el.textContent = qErr ? '⚠ ยังไม่ได้บันทึก ' + Q.length : '⏳ กำลังบันทึก ' + Q.length;
    el.onclick = () => { if (qErr) { toast('บันทึกไม่สำเร็จ: ' + qErr + ' · กำลังลองใหม่', 4000); qWait = 0; qPump(); } else toast('กำลังบันทึกบิล ' + [...new Set(Q.map(qBno))].join(', ') + ' เบื้องหลัง'); };
  }
  window.addEventListener('online', () => { qWait = 0; qPump(); });
  window.addEventListener('beforeunload', e => { if (Q.length) { e.preventDefault(); e.returnValue = ''; } });
  function keepLocalFiles(st, b) { Object.keys(st.img).forEach(fid => (st.img[fid] || []).forEach((p, i) => { const id = (b.img[fid] || [])[i]; if (p.data && id) FILES[id] = p.data; })); }
  function upsert(b) { const i = S.bills.findIndex(x => x.no === b.no); if (i >= 0) S.bills[i] = b; else S.bills.push(b); }
  async function loadFiles(ids) {
    const need = ids.filter(id => !FILES[id]); if (!need.length) return;
    let lk = 0; for (let i = 0; i < need.length; i += 6) { try { (await API.call('files', { ids: need.slice(i, i + 6), pin: pinNow() || undefined })).forEach(x => { if (x.data) FILES[x.id] = x.data; if (x.lock) lk++; }); } catch (e) { toast('โหลดรูปไม่สำเร็จ' + (/รหัส/.test(e.message) ? ': ' + e.message : '')); } }
    return lk;   // จำนวนรูปบัตรที่ล็อก (เกิน 24 ชม. ยังไม่ใส่รหัส)
  }

  // ---------- โหมดปริ้นอย่างเดียว (เปิดจากแอปหลัก) ----------
  // ลิงก์: index.html?print=B#<base64url ของ JSON แบบ UTF-8> หรือ #<JSON ที่ encodeURIComponent>
  // JSON: { no: 'P-000123', at: ISO, by: 'ชื่อผู้บันทึก', v: { 'ชื่อหัวข้อในแม่แบบ': ค่า, ... } } · ไม่บันทึกบิล ไม่ส่งเข้าชีท
  function decodeHash(h) {
    h = String(h || '').replace(/^#/, '').replace(/^d=/, ''); if (!h) throw new Error('ไม่มีข้อมูลบิลในลิงก์');
    if (/^(\{|%7B)/i.test(h)) return JSON.parse(decodeURIComponent(h));
    const b = atob(h.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '') + '==='.slice((h.length + 3) % 4));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(b, c => c.charCodeAt(0))));
  }
  const pmBill = (t, d) => R.fromRaw(t, d);   // ย้ายไปไว้ใน render.js ให้แอปหลักใช้ร่วม
  async function printMode(code) {
    document.body.classList.add('pm');
    const m = $('main'); if (m) m.innerHTML = '<div class="empty">กำลังเตรียมบิลจากแอปหลัก…</div>';
    let d; try { d = decodeHash(location.hash); } catch (e) { if (m) m.innerHTML = '<div class="empty">ลิงก์ปริ้นไม่ถูกต้อง: ' + esc(e.message) + '</div>'; return; }
    const show = () => { const t = tpl(code); if (!t) return false; document.querySelectorAll('.ov').forEach(close); const b = pmBill(t, d); $('ttl').textContent = 'ปริ้นบิล' + t.name; if (m) { m.innerHTML = '<div class="empty">บิล' + esc(t.name) + ' ' + esc(b.no) + ' จากแอปหลัก<br><br><button class="btn g" id="pmre">🖨 เปิดหน้าปริ้นอีกครั้ง</button></div>'; $('pmre').onclick = show; } preview(b, t.pages.filter(p => (p.at || []).indexOf('@issue') >= 0).map(p => p.id), { done: () => { try { window.close(); } catch (e) {} } }); return t.updated || '1'; };
    let shown = show();
    try { // ดึงแม่แบบล่าสุด ถ้าแก้หลังจากที่จำไว้ ให้วาดใหม่
      const r = await API.call('init'); const old = tpl(code); S.tpls = r.tpls; migTpls(); S.bills = r.bills; S.since = r.since; saveCache();
      const nt = tpl(code); if (!nt) { if (m) m.innerHTML = '<div class="empty">ไม่พบแม่แบบ ' + esc(code) + '</div>'; return; }
      if (!shown || (old && old.updated !== nt.updated)) shown = show();
    } catch (e) { if (!shown && m) m.innerHTML = '<div class="empty">โหลดแม่แบบไม่สำเร็จ: ' + esc(e.message) + '</div>'; }
  }

  // ---------- ดูตัวอย่าง + ปริ้น ----------
  async function preview(b, pageIds, opt) {
    opt = opt || {};
    const t = tpl(b.tpl), pages = t.pages;
    const okIf = p => { if (!p.ifField) return true; const f = t.fields.find(x => x.label === p.ifField); if (!f) return true; return f.type === 'image' || f.type === 'signature' ? !!((b.img || {})[f.id] || []).length : [].concat(b.v[f.id] == null ? [] : b.v[f.id]).join('').trim() !== ''; };   // แผ่นที่ตั้ง "ปริ้นเฉพาะเมื่อ"
    let sel = new Set((pageIds && pageIds.length ? pageIds : pages.filter(p => (p.at || []).indexOf('@issue') >= 0).map(p => p.id)).filter(id => okIf(pages.find(p => p.id === id) || {})));
    const o = ov('<h3>บิล ' + esc(b.no) + ' <button class="x" data-close>✕</button></h3><div class="row pvbar"><button class="btn" data-close>ปิด</button><button class="btn g" id="prn" disabled>🖨 ปริ้น</button></div><div class="strow">' + (IOS ? '' : '<label class="chip sm"><input type="checkbox" id="pvlan"' + (lanOn() ? ' checked' : '') + '> 📶 ปริ้นผ่าน WiFi</label>') + '<label class="chip sm"><input type="checkbox" id="pvst1"' + (localStorage.getItem('jmb.station') !== '0' ? ' checked' : '') + '> 🖧 ปริ้นผ่านเครื่องปริ้นกลาง</label></div>' + '<div class="pgchips"><span class="hint">แผ่นที่จะปริ้น (แตะเลือก/เอาออก)</span> <button class="chip sm" id="pgall">ทุกแผ่น</button>' + pages.map(p => '<button class="chip sm' + (sel.has(p.id) ? ' on' : '') + '" data-p="' + p.id + '">' + esc(p.name) + '</button>').join('') +
      '</div><div class="pv" id="pv"><div class="loading">กำลังเตรียมบิล…</div></div><div class="hint" style="margin-top:8px">' +
      '<span class="pvhint">' + '</span></div>');
    const stOn = () => o.querySelector('#pvst1').checked, hintTxt = () => stOn() ? 'ส่งรูปบิลไปคอมที่ร้าน ปริ้นให้เองด้วยค่ากระดาษที่ตั้งไว้ที่คอม' : (R.method(cfg.PRINT) === 'pdf' ? 'iPhone: กดปริ้นแล้วเลือก "พิมพ์" ในหน้าแชร์ · ต้องตั้ง Paper Size ที่เครื่อง Brother เป็น A6' : 'เลือกเครื่อง Brother และกระดาษ A6 ในหน้าต่างปริ้น · ระยะขอบ: ไม่มี');
    o.querySelector('.pvhint').textContent = hintTxt();
    const ids = []; Object.values(b.img || {}).forEach(a => ids.push(...a));
    await R.prepare(t, IMGCACHE);
    await loadFiles(ids);
    const imgs = {}; await Promise.all(Object.keys(b.img || {}).map(async fid => { imgs[fid] = await Promise.all(b.img[fid].map(id => FILES[id] ? R.loadImg(FILES[id]) : null)); }));
    const canv = {}; pages.forEach(p => canv[p.id] = R.drawPage(p, t, b, imgs, IMGCACHE));
    const pv = o.querySelector('#pv'), btn = o.querySelector('#prn');
    const show = () => { pv.innerHTML = ''; pages.filter(p => sel.has(p.id)).forEach(p => pv.appendChild(canv[p.id])); if (!sel.size) pv.innerHTML = '<div class="empty">เลือกแผ่นที่จะปริ้น</div>'; btn.disabled = !sel.size; btn.textContent = (stOn() ? '🖧 ส่งปริ้น ' : '🖨 ปริ้น ') + sel.size + ' แผ่น'; };
    if (o.querySelector('#pvlan')) o.querySelector('#pvlan').onchange = e => localStorage.setItem('jmb.lan', e.target.checked ? '1' : '0');
    o.querySelector('#pvst1').onchange = e => { localStorage.setItem('jmb.station', e.target.checked ? '1' : '0'); stCheck(); o.querySelector('.pvhint').textContent = hintTxt(); show(); };
    const okP = pages.filter(p => okIf(p)), allBtn = () => { const a = o.querySelector('#pgall'), all = okP.every(p => sel.has(p.id)); a.classList.toggle('on', all); a.textContent = all ? 'ทุกแผ่น ✓' : 'ทุกแผ่น'; };
    o.querySelectorAll('[data-p]').forEach(c => c.onclick = () => { const id = c.dataset.p; sel.has(id) ? sel.delete(id) : sel.add(id); c.classList.toggle('on', sel.has(id)); allBtn(); show(); });
    o.querySelector('#pgall').onclick = () => { const all = okP.every(p => sel.has(p.id)); sel = new Set(all ? [] : okP.map(p => p.id)); o.querySelectorAll('[data-p]').forEach(c => c.classList.toggle('on', sel.has(c.dataset.p))); allBtn(); show(); };
    allBtn();
    show();
    btn.onclick = () => {
      const ps = pages.filter(p => sel.has(p.id));
      if (stOn()) { stationSend(b, ps.map(p => canv[p.id]), ps.map(p => p.name)); close(o); if (opt.done) opt.done(); return; }
      R.print(ps.map(p => canv[p.id]), b.no, cfg.PRINT); setTimeout(() => { close(o); if (opt.done) opt.done(); }, 400); };   // สั่งปริ้นแล้วปิดหน้านี้เอง
  }

  // ---------- จัดการบิล ----------
  function drawManage(m) {
    const t = tpl();
    if (!t.manage) { m.innerHTML = '<div class="empty">บิล' + esc(t.name) + ' ยังไม่เปิดใช้หน้าจัดการบิล<br><span class="hint">(จัดการในแอปหลัก · เปิดได้ในแม่แบบ ⚙ > ทั่วไป)</span></div>'; return; }
    const open = S.bills.filter(b => b.tpl === t.code && !b.done);
    const cnt = {}; open.forEach(b => cnt[b.st] = (cnt[b.st] || 0) + 1);
    const qn = M.q.no.trim().toLowerCase(), qa = M.q.name.trim().toLowerCase(), qm = M.q.model.trim().toLowerCase();
    let list = open.filter(b => {
      if (M.st && b.st !== M.st) return false;
      const s = sumOf(t, b);
      if (qn && b.no.toLowerCase().indexOf(qn) < 0) return false;
      if (qa && (s.name + ' ' + s.tel).toLowerCase().indexOf(qa) < 0 && (s.tel || '').replace(/\D/g, '').indexOf(qa.replace(/\D/g, '') || '§') < 0) return false;
      if (qm && JSON.stringify(b.v).toLowerCase().indexOf(qm) < 0) return false;
      return true;
    });
    const [, k, dir] = /^(\w+?)(-?1)$/.exec(M.sort) || [, 'd', '-1']; const sg = dir === '-1' ? -1 : 1;
    const key = b => { const s = sumOf(t, b); return k === 'd' ? b.at : k === 'n' ? s.name : k === 'a' ? (+String(s.amt).replace(/,/g, '') || 0) : b.st; };
    list.sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * sg; });
    const chip = (kk, label) => { const on = k === kk; return '<button class="chip sm' + (on ? ' on' : '') + '" data-sort="' + kk + '">' + label + (on ? (sg < 0 ? ' ↓' : ' ↑') : '') + '</button>'; };
    m.innerHTML = '<div class="qf"><input id="mn" placeholder="เลขบิล" value="' + esc(M.q.no) + '"><input id="ma" placeholder="ชื่อ/เบอร์" value="' + esc(M.q.name) + '"><input id="mm" placeholder="รุ่น/อาการ" value="' + esc(M.q.model) + '"><button class="tr" id="mclr">🗑</button></div>' +
      '<div class="chips st1"><button class="chip sm' + (!M.st ? ' on' : '') + '" data-s="">ทั้งหมด ' + open.length + '</button>' +
      t.statuses.filter(s => !s.done).map(s => '<button class="chip sm' + (M.st === s.name ? ' on' : '') + '" data-s="' + esc(s.name) + '"><span class="dot" style="background:' + esc(s.color) + '"></span>' + esc(s.name) + ' ' + (cnt[s.name] || 0) + '</button>').join('') + '</div>' +
      '<div class="srow"><span class="hint">เรียง</span>' + chip('d', 'วันที่') + chip('n', 'ชื่อ') + chip('a', 'ยอด') + chip('s', 'สถานะ') + '</div>' +
      '<div id="ml">' + (list.length ? list.map(b => cardHtml(t, b, 1)).join('') : '<div class="empty">ไม่มีบิลค้าง</div>') + '</div>';
    const bindQ = (id, setter) => { const i = $(id); i.oninput = () => { setter(i.value); const pos = i.selectionStart; drawManage(m); const n = $(id); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} }; };
    bindQ('mn', v => M.q.no = v); bindQ('ma', v => M.q.name = v); bindQ('mm', v => M.q.model = v);
    $('mclr').onclick = () => { M.q = { no: '', name: '', model: '' }; M.st = ''; drawManage(m); };
    m.querySelectorAll('[data-s]').forEach(c => c.onclick = () => { M.st = c.dataset.s; drawManage(m); });
    m.querySelectorAll('[data-sort]').forEach(c => c.onclick = () => { const kk = c.dataset.sort; M.sort = k === kk ? kk + (sg < 0 ? '1' : '-1') : kk + (kk === 'd' || kk === 'a' ? '-1' : '1'); drawManage(m); });
    m.querySelectorAll('.card').forEach(c => c.onclick = () => billPop(c.dataset.no));
  }
  async function billPop(no, noFull) {
    let b = S.bills.find(x => x.no === no);
    if (b && b._m && !noFull && !(oldPawn(b) && !pinNow())) {   // เปิดจากข้อมูลในเครื่อง (เลขบัตรถูกตัด): ดึงบิลเต็มก่อน · จำนำเกิน 24 ชม. ดึงตอนกดแก้/ปริ้น (ใส่รหัส)
      const w = ov('<h3>บิล ' + esc(no) + ' <button class="x" data-close>✕</button></h3><div class="loading">กำลังโหลดข้อมูลบิล…</div>');
      try { const r = await API.call('bill', { tpl: b.tpl, no, pin: pinNow() || undefined }); close(w); if (r && r.no) { const cur = S.bills.find(x => x.no === no); if (!(cur && cur.pending)) upsert(r); return billPop(no, 1); } }
      catch (e) { close(w); toast('โหลดเลขบัตรเต็มไม่ได้ (' + e.message + ') · แก้ไข/ปริ้นได้เมื่อต่อเน็ต', 4000); }
      return billPop(no, 2);
    }
    const t = tpl(b.tpl), s = sumOf(t, b), lock = oldPawn(b);   // lock = จำนำเกิน 24 ชม.: แก้ไข/ปริ้น/ดูรูปบัตร ต้องใส่รหัสแอดมิน (เปลี่ยนสถานะได้ปกติ)
    const kv = t.fields.filter(f => f.type !== 'image' && f.type !== 'signature' && b.v[f.id] != null && b.v[f.id] !== '' && [].concat(b.v[f.id]).length)
      .map(f => '<b>' + esc(f.label) + '</b><span>' + esc(R.fmtVal(f, b.v[f.id])) + (b.est && f.sug && f.sug.k === 'c' ? ' <b style="color:#ea580c">≈ ทุนประเมิน</b>' : '') + '</span>').join('');
    const imgIds = []; t.fields.forEach(f => (b.img[f.id] || []).forEach(id => imgIds.push(id)));
    const others = t.statuses.filter(x => x.name !== b.st);
    const refErr = b.ref && /ผิดพลาด/.test(b.ref), isDel = b.st === 'ลบแล้ว';
    const o = ov('<h3><span class="tag" style="background:' + esc(t.color) + '">' + t.code + '</span>' + esc(b.no) + '<span class="badge" style="background:' + esc(stColor(t, b.st)) + '">' + esc(b.st) + '</span><button class="x" data-close>✕</button></h3>' +
      '<div class="pact">' + (s.tel ? '<a class="btn" href="tel:' + esc(String(s.tel).replace(/[^\d+]/g, '')) + '">📞 โทร</a>' : '') + (isDel ? '' : '<button class="btn" id="bed">' + (lock ? '🔒 ' : '✏️ ') + 'แก้ไข</button>') + '<button class="btn" id="bpr">' + (lock ? '🔒' : '🖨') + ' ปริ้นซ้ำ</button>' + (isDel ? '' : '<button class="btn r" id="bdel">🗑 ลบบิล</button>') + '</div>' +
      '<div class="kv">' + kv + '</div>' + (imgIds.length ? '<div class="thumbs" id="th"></div>' : '') +
      (b.ref ? '<div class="hint">แอปหลัก: ' + esc(b.ref) + '</div>' : '') +
      '<div class="tl">' + (b.log || []).map(l => esc(R.thDateTime(l.at)) + ' · ' + esc(l.to) + (l.note ? ' (' + esc(l.note) + ')' : '') + ' · ' + esc(l.by)).join('<br>') + '</div>' +
      (b.done ? '' : '<div class="hint">เปลี่ยนสถานะเป็น</div>') + '<div class="stbtns">' + others.map((x, i) => '<button class="btn" data-st="' + esc(x.name) + '"><span class="dot" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + esc(x.color) + '"></span>' + esc(x.name) + (x.done ? ' (จบงาน)' : '') + '</button>').join('') + '</div>' +
      (refErr || (t.sync && t.sync.to !== 'none' && !b.ref && (t.sync.when === 'issue' || b.done)) ? '<button class="btn sm" id="bsync" style="margin-top:8px">ส่งไปแอปหลักอีกครั้ง</button>' : ''));
    if (imgIds.length) loadFiles(imgIds).then(lk => { const th = o.querySelector('#th'); if (th) th.innerHTML = imgIds.map(id => FILES[id] ? '<img src="' + FILES[id] + '">' : '').join('') + (lk ? '<span class="hint">🔒 รูปบัตรเกิน 24 ชม. กดแก้ไข/ปริ้นแล้วใส่รหัสแอดมินเพื่อดู</span>' : ''); });
    // แก้ไข/ปริ้น: จำนำเกิน 24 ชม. ถามรหัสแอดมินก่อน · บิลที่เลขบัตรถูกตัดในเครื่อง ดึงบิลเต็มก่อน
    const act = fn => () => { const go2 = async pin => { let bb = S.bills.find(x => x.no === b.no) || b; if (bb._m) { try { const r = await API.call('bill', { tpl: b.tpl, no: b.no, pin: pin || undefined }); if (!r || !r.no) throw new Error('ไม่พบบิล'); upsert(r); bb = r; } catch (e) { return toast('โหลดบิลเต็มไม่ได้: ' + e.message, 3500); } } close(o); fn(bb); };
      if (lock) askPin(go2, '🔒 บิลเกิน 24 ชม. (มีรูปบัตร)', 'ใส่รหัสแอดมินเพื่อแก้ไข/ปริ้นบิลนี้'); else go2(); };
    const wait = () => false;   // บิลที่ยังบันทึกไม่เสร็จก็เปลี่ยนสถานะ/แก้ได้ คิวส่งตามลำดับ
    o.querySelectorAll('[data-st]').forEach(x => x.onclick = () => { if (wait()) return; close(o); statusForm(b, x.dataset.st); });
    const bd = o.querySelector('#bdel'); if (bd) bd.onclick = () => { close(o); delPop(b, t); };
    if (isDel) o.querySelectorAll('[data-st],#bsync').forEach(x => x.remove());
    const be = o.querySelector('#bed'); if (be) be.onclick = act(b => { if (wait()) return; form = newForm(t, b); S.cur = t.code; S.view = 'issue'; draw(); window.scrollTo(0, 0); });
    o.querySelector('#bpr').onclick = act(b => { const sto = t.statuses.find(x => x.name === b.st) || {}, ps = t.pages.filter(p => (p.at || []).indexOf('@issue') >= 0 || (sto.print || []).indexOf(p.id) >= 0).map(p => p.id); preview(b, ps); });
    const sy = o.querySelector('#bsync'); if (sy) sy.onclick = async () => { busy(sy, 1, 'กำลังส่ง…'); try { const nb = await API.call('resync', { tpl: t.code, no: b.no }); upsert(nb); saveCache(); close(o); draw(); toast('แอปหลัก: ' + (nb.ref || '-')); } catch (e) { busy(sy, 0); toast(e.message); } };
  }
  // ลบบิลที่ออกผิด: บิลขึ้นสถานะ ลบแล้ว (ไม่หายจากประวัติ) · บิลที่ส่งแอปหลักแล้ว ระบบเขียนหมายเหตุในแอปหลักให้มินตรวจ
  function delPop(b, t) {
    const sent = /^([PR]-\d+$|สต็อกเครื่อง)/.test(b.ref || ''), pend = !!b.pending || (t.sync && t.sync.to !== 'none' && !b.ref && t.sync.when === 'issue');
    const o = ov('<h3>🗑 ลบบิล ' + esc(b.no) + '<button class="x" data-close>✕</button></h3>' +
      '<div class="hint">ใช้กับบิลที่ออกผิด บิลจะขึ้นสถานะ <b>ลบแล้ว</b> ยังดูย้อนหลังได้ในประวัติ' + (sent ? '<br>แอปหลัก ' + esc(b.ref) + ' จะไม่ถูกลบ แต่ช่องหมายเหตุจะขึ้นว่า <b>ลบ ออกบิลผิด: …</b> พร้อมชื่อผู้ลบ' : pend ? '<br>ถ้าบิลส่งเข้าแอปหลักแล้ว ระบบจะเขียนหมายเหตุในแอปหลักให้' : '') + '</div>' +
      '<div class="f"><label>เหตุผลที่ลบ *</label><textarea id="dwhy" rows="2" placeholder="เช่น ใส่ยอดผิด ออกบิลใหม่แล้วเลขที่ ..."></textarea></div>' +
      '<div class="row"><button class="btn" data-close>ยกเลิก</button><button class="btn rf" id="dok">🗑 ยืนยันลบ</button></div>');
    const w = o.querySelector('#dwhy'); setTimeout(() => w.focus(), 50);
    o.querySelector('#dok').onclick = () => {
      const why = w.value.trim(); if (!why) { w.focus(); toast('ใส่เหตุผลที่ลบก่อน'); return; }
      const now = new Date().toISOString();
      upsert(Object.assign({}, b, { st: 'ลบแล้ว', sat: now, done: true, pending: true, log: (b.log || []).concat([{ at: now, from: b.st, to: 'ลบแล้ว', by: S.user, note: 'ออกบิลผิด: ' + why }]) }));
      saveCache(); close(o); draw(); toast('ลบบิล ' + b.no + ' แล้ว');
      qAdd({ no: 'D|' + b.no + '|' + Date.now(), bno: b.no, kind: 'del', req: { tpl: t.code, no: b.no, why, by: S.user } });
    };
  }
  function statusForm(b, stName) {
    const t = tpl(b.tpl), st = t.statuses.find(s => s.name === stName), list = fieldsFor(t, stName);
    const fs = newForm(t, b);
    list.forEach(f => { if (f.copyFrom && (fs.v[f.id] == null || fs.v[f.id] === '')) fs.v[f.id] = b.v[f.copyFrom] || ''; if (f.def && (fs.v[f.id] == null || fs.v[f.id] === '')) fs.v[f.id] = defVal(f); });
    // บิลซ่อม สถานะคืนเครื่อง (ซ่อมไม่ผ่าน รอคืน / คืนเครื่องแล้ว): ราคาจริง และทุน เริ่มที่ 0 (แก้ได้)
    if (t.sync && t.sync.to === 'repair' && (window.BILL_REPRES(t)[stName] === 'คืน' || /^คืน/.test(stName))) list.forEach(f => { if (f.type === 'money' && (f.label === 'ราคาจริง' || /ทุน/.test(f.label))) { fs.v[f.id] = '0'; (fs.man = fs.man || {})[f.id] = 1; if (f.sug && f.sug.k === 'c') fs.est = 0; } });
    const s = sumOf(t, b);
    const o = ov('<h3>' + esc(stName) + ' · ' + esc(b.no) + '<button class="x" data-close>✕</button></h3><div class="kv">' + esc([s.name, s.tel].filter(Boolean).join(' · ')) + '<br>' + esc([s.item, s.sym].filter(Boolean).join(' · ')) + (s.amt ? ' · ' + esc(s.amtL) + ' ' + esc(s.amt) : '') + '</div>' +
      '<form id="sf">' + rowsHtml(t, list, fs) + '<div class="f"><label>หมายเหตุการเปลี่ยนสถานะ</label><input type="text" id="snote"></div></form>' +
      '<div class="row"><button class="btn" data-close>ยกเลิก</button><button class="btn g" id="sok">✓ บันทึก' + ((st.print || []).length ? ' + ปริ้น' : '') + '</button></div>');
    const root = o.querySelector('#sf'); bindFields(root, t, fs, list); root.onsubmit = e => e.preventDefault();
    o.querySelector('#sok').onclick = async () => {
      if (!validate(root, t, fs, list)) return;
      const v = {}; list.forEach(f => { if (f.type !== 'image' && f.type !== 'signature') v[f.id] = fs.v[f.id]; }); applyCalc(t, v, b.v);
      // อัปเดตบนจอทันที ส่งเปลี่ยนสถานะเบื้องหลัง (คิวเดียวกับบันทึกบิล เรียงตามลำดับ)
      const now = new Date().toISOString(), note = o.querySelector('#snote').value.trim(), images = payloadImgs(fs, list);
      const cf = costF(t), est = cf && list.indexOf(cf) >= 0 ? estOf(t, fs) : undefined;   // สถานะนี้ไม่ได้ถามทุน = คงเครื่องหมายเดิม
      const nb = Object.assign({}, b, { est: est === undefined ? b.est : est, v: Object.assign({}, b.v, v), img: tmpImgs(b, images), st: stName, sat: now, done: !!st.done, pending: true, log: (b.log || []).concat([{ at: now, from: b.st, to: stName, by: S.user, note }]) });
      upsert(nb); saveCache(); close(o); draw(); toast(b.no + ' → ' + stName);
      if ((st.print || []).length) preview(nb, st.print);
      qAdd({ no: 'S|' + b.no + '|' + Date.now(), bno: b.no, kind: 'status', req: { tpl: t.code, no: b.no, st: stName, v, est, images, by: S.user, note } });
    };
    return o;
  }

  // ---------- ประวัติบิล ----------
  function drawHistory(m) {
    const t = tpl();
    const all = S.bills.filter(b => b.tpl === t.code);
    const qn = H.q.no.trim().toLowerCase(), qa = H.q.name.trim().toLowerCase(), qm = H.q.model.trim().toLowerCase();
    let list = all.filter(b => {
      const s = sumOf(t, b);
      if (qn && b.no.toLowerCase().indexOf(qn) < 0) return false;
      if (qa && (s.name + ' ' + s.tel).toLowerCase().indexOf(qa) < 0 && (s.tel || '').replace(/\D/g, '').indexOf(qa.replace(/\D/g, '') || '§') < 0) return false;
      if (qm && JSON.stringify(b.v).toLowerCase().indexOf(qm) < 0) return false;
      const d = b.at.slice(0, 10); if (H.from && d < H.from) return false; if (H.to && d > H.to) return false;
      if (H.st === 'open' && b.done) return false; if (H.st === 'done' && !b.done) return false;
      return true;
    });
    const [, k, dir] = /^(\w+?)(-?1)$/.exec(H.sort) || [, 'd', '-1']; const sg = dir === '-1' ? -1 : 1;
    const key = b => { const s = sumOf(t, b); return k === 'd' ? b.at : k === 'n' ? s.name : k === 'a' ? (+String(s.amt).replace(/,/g, '') || 0) : b.st; };
    list.sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * sg; });
    const chip = (kk, label) => { const on = k === kk; return '<button class="chip sm' + (on ? ' on' : '') + '" data-sort="' + kk + '">' + label + (on ? (sg < 0 ? ' ↓' : ' ↑') : '') + '</button>'; };
    m.innerHTML = '<div class="qf"><input id="hn" placeholder="เลขบิล" value="' + esc(H.q.no) + '"><input id="ha" placeholder="ชื่อ/เบอร์" value="' + esc(H.q.name) + '"><input id="hm" placeholder="รุ่น/อื่นๆ" value="' + esc(H.q.model) + '"><button class="tr" id="hclr">🗑</button></div>' +
      '<div class="qf"><input type="date" id="hf" value="' + esc(H.from) + '"><input type="date" id="ht" value="' + esc(H.to) + '"></div>' +
      '<div class="srow">' + chip('d', 'วันที่') + chip('n', 'ชื่อ') + chip('a', 'ยอด') + chip('s', 'สถานะ') + '<span class="sp"></span><button class="chip sm' + (H.st === 'open' ? ' on' : '') + '" data-f="open">ค้างอยู่</button><button class="chip sm' + (H.st === 'done' ? ' on' : '') + '" data-f="done">จบแล้ว</button></div>' +
      '<div class="hint" style="margin-bottom:6px">' + list.length + ' บิล (โหลดถึง ' + esc(R.thDate(S.since)) + ')</div>' +
      (list.length ? list.slice(0, 300).map(b => cardHtml(t, b)).join('') : '<div class="empty">ไม่พบบิล</div>') +
      '<button class="btn sm more" id="older">โหลดบิลเก่ากว่านี้</button>';
    const bindQ = (id, setter) => { const i = $(id); i.oninput = () => { setter(i.value); const pos = i.selectionStart; drawHistory(m); const n = $(id); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} }; };
    bindQ('hn', v => H.q.no = v); bindQ('ha', v => H.q.name = v); bindQ('hm', v => H.q.model = v);
    $('hf').onchange = () => { H.from = $('hf').value; drawHistory(m); }; $('ht').onchange = () => { H.to = $('ht').value; drawHistory(m); };
    $('hclr').onclick = () => { H.q = { no: '', name: '', model: '' }; H.from = H.to = H.st = ''; drawHistory(m); };
    m.querySelectorAll('[data-sort]').forEach(c => c.onclick = () => { const kk = c.dataset.sort; H.sort = k === kk ? kk + (sg < 0 ? '1' : '-1') : kk + (kk === 'd' || kk === 'a' ? '-1' : '1'); drawHistory(m); });
    m.querySelectorAll('[data-f]').forEach(c => c.onclick = () => { H.st = H.st === c.dataset.f ? '' : c.dataset.f; drawHistory(m); });
    m.querySelectorAll('.card').forEach(c => c.onclick = () => billPop(c.dataset.no));
    $('older').onclick = async () => { const b = $('older'); busy(b, 1, 'กำลังโหลด…'); try { const r = await API.call('older', { before: S.since }); r.bills.forEach(x => { if (!S.bills.find(y => y.no === x.no)) S.bills.push(x); }); S.since = r.since; drawHistory(m); toast('โหลดเพิ่ม ' + r.bills.length + ' บิล'); } catch (e) { busy(b, 0); toast(e.message); } };
  }

  // ตัวอย่างฟอร์มในหน้าแก้แม่แบบ (กดเล่นได้ ไม่บันทึก)
  function formPreview(root, t, stage, onCh) {
    const st = newForm(t), list = fieldsFor(t, stage); root.innerHTML = rowsHtml(t, list, st) || '<div class="hint">ไม่มีหัวข้อที่กรอกตอนนี้</div>'; bindFields(root, t, st, list);
    if (onCh) { let tm = 0; const fire = () => { clearTimeout(tm); tm = setTimeout(() => { list.forEach(f => { const box = root.querySelector('[data-f="' + f.id + '"]'); if (box && f.type !== 'image' && f.type !== 'signature') readField(box, f, st); }); onCh(st); }, 120); };
      ['input', 'change', 'click'].forEach(ev => root.addEventListener(ev, fire)); root.addEventListener('jmb-img', fire); onCh(st); }
    return st;
  }
  window.App = { S, toast, ov, close, esc, busy, draw, tpl, formPreview, cardHtml };
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  document.addEventListener('gesturestart', e => e.preventDefault());   // กันซูมสองนิ้วบน iPhone (iPhone ไม่สนค่าใน viewport) · แตะสองครั้งกันด้วย touch-action ใน CSS
  // คีย์บอร์ดมือถือเด้ง: แถบเมนูล่าง (fixed) จะลอยขึ้นมากลางจอเหนือคีย์บอร์ด → ซ่อนไว้ระหว่างพิมพ์
  (() => {
    const typing = el => el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|file|color|range)$/.test(el.type)) || el.isContentEditable);
    const touch = window.matchMedia && matchMedia('(pointer:coarse)').matches;   // คอมไม่มีคีย์บอร์ดจอ ไม่ต้องซ่อน
    let tm = 0; const set = () => { clearTimeout(tm); tm = setTimeout(() => { const vv = window.visualViewport, kb = (touch && typing(document.activeElement)) || (vv && window.innerHeight - vv.height > 140); document.body.classList.toggle('kb', !!kb); }, 60); };
    document.addEventListener('focusin', set); document.addEventListener('focusout', set);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', set);
  })();
  document.addEventListener('DOMContentLoaded', boot);
})();
