// ติดต่อ Apps Script · ถ้ายังไม่ได้ใส่ API_URL ใน config.js จะทำงานแบบ "ทดลอง" เก็บข้อมูลในเครื่องนี้เท่านั้น
(function () {
  const cfg = window.JMB_CONFIG || {};
  const DEMO = !cfg.API_URL;

  async function post(a, d) {
    const r = await fetch(cfg.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ a, key: cfg.API_KEY || '', tok: localStorage.getItem('jmb.tok') || '', ses: localStorage.getItem('jmb.ses') || '' }, d || {})) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'ผิดพลาด');
    return j.r;
  }
  async function remote(a, d) {
    for (let i = 0; ; i++) {
      try { return await post(a, d); }
      catch (e) { if (i > 2 || !/^NEED_(ADMIN|MEMBER)$/.test(e.message)) throw e; await login(e.message === 'NEED_ADMIN' ? 'admin' : 'member'); }   // ยังไม่ได้ใส่รหัส → ถามแล้วลองคำขอเดิมใหม่
    }
  }
  // หน้าใส่รหัส 2 ชั้น: admin = แอดมินใส่ให้ครั้งเดียวต่อเครื่อง · member = สมาชิกใส่เองวันละครั้ง · ตรวจที่ Apps Script เท่านั้น รหัสไม่อยู่ในโค้ดนี้
  let LOGIN = null;
  function login(step) {
    if (LOGIN) return LOGIN;
    return LOGIN = new Promise(res => {
      const T = { admin: ['🛡️', 'ให้แอดมินใส่รหัสอนุญาตเครื่อง', 'เครื่องนี้ยังไม่ได้รับอนุญาต · ใส่ครั้งเดียวต่อเครื่อง'], member: ['🔒', 'เข้าใช้งาน', 'ใส่ชื่อผู้ใช้และรหัส วันละครั้ง · ชื่อนี้จะเป็นผู้ออกบิล'] };
      const o = document.createElement('div');
      o.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#f6f7fb;display:flex;align-items:center;justify-content:center;padding:20px';
      const draw = () => { const t = T[step]; o.innerHTML = '<form style="background:#fff;border-radius:14px;padding:22px 18px;width:100%;max-width:320px;box-shadow:0 6px 24px #0002;text-align:center"><div style="font-size:34px">' + t[0] + '</div><h3 style="margin:6px 0 4px">' + t[1] + '</h3><div class="hint">' + t[2] + '</div>' + (step === 'member' ? '<input class="lname" type="text" placeholder="ชื่อผู้ใช้" autocomplete="off" style="width:100%;margin:14px 0 0;padding:10px;font-size:18px;text-align:center;border:1px solid #cfd5df;border-radius:10px">' : '') + '<input type="password" placeholder="รหัส" inputmode="numeric" autocomplete="off" style="width:100%;margin:14px 0 6px;padding:10px;font-size:22px;text-align:center;letter-spacing:6px;border:1px solid #cfd5df;border-radius:10px"><div class="lerr" style="color:#dc2626;font-size:13px;min-height:18px"></div><button style="width:100%;background:#ea580c;color:#fff;border-radius:10px;padding:10px;font-weight:700;font-size:16px">' + (step === 'admin' ? 'อนุญาตเครื่องนี้' : 'เข้าใช้') + '</button></form>'; bind(); };
      const bind = () => {
        const f = o.querySelector('form'), i = f.querySelector('input[type=password]'), nm = f.querySelector('.lname'), er = f.querySelector('.lerr'), bt = f.querySelector('button');
        if (nm) nm.value = localStorage.getItem('jmb.user') || ''; setTimeout(() => (nm && !nm.value ? nm : i).focus(), 50);
        f.onsubmit = async e => {
          e.preventDefault(); if (nm && !nm.value.trim()) { nm.focus(); return; } if (!i.value.trim()) return; const lbl = bt.textContent; bt.disabled = true; bt.textContent = 'กำลังตรวจ…'; er.textContent = '';
          try {
            const r = await post('login', { step, pin: i.value.trim(), name: nm ? nm.value.trim() : '' });
            if (step === 'admin') { localStorage.setItem('jmb.tok', r.tok); localStorage.removeItem('jmb.ses'); step = 'member'; draw(); return; }   // อนุญาตเครื่องแล้ว ต่อด้วยรหัสสมาชิก
            localStorage.setItem('jmb.ses', r.ses); localStorage.setItem('jmb.user', r.name); window.dispatchEvent(new CustomEvent('jmb-user', { detail: r.name })); o.remove(); LOGIN = null; res();
          } catch (x) {
            if (x.message === 'NEED_ADMIN') { localStorage.removeItem('jmb.tok'); step = 'admin'; draw(); return; }
            er.textContent = x.message; (/ชื่อ/.test(x.message) && nm ? nm : i).select(); bt.disabled = false; bt.textContent = lbl;
          }
        };
      };
      document.body.appendChild(o); draw();
    });
  }

  // ---------- โหมดทดลอง (เลียนแบบ Code.gs) ----------
  const LS = 'jmb.demo';
  const db = () => JSON.parse(localStorage.getItem(LS) || '{"tpls":[],"bills":[],"num":{},"files":{}}');
  const put = x => { try { localStorage.setItem(LS, JSON.stringify(x)); } catch (e) { throw new Error('พื้นที่ในเครื่องเต็ม (โหมดทดลองเก็บรูปในเครื่อง)'); } };
  const be = () => { const d = new Date(); return { y: d.getFullYear() + 543, m: String(d.getMonth() + 1).padStart(2, '0'), d: String(d.getDate()).padStart(2, '0') }; };
  const PIN = cfg.EDIT_PIN ? '1234' : '';   // โหมดทดลองเท่านั้น
  function saveImgs(D, t, b, list, f) {
    const out = [], k = be();
    (list || []).slice(0, f.max || 4).forEach(x => {
      if (x.id) { out.push(x.id); return; }
      const id = b.no + '_' + (f.abbr || (f.type === 'signature' ? 'SG' : 'IMG')) + (out.length + 1) + '_' + String(k.y).slice(-2) + k.m + k.d;
      D.files[id] = x.data; out.push(id);
    });
    if (out.length) b.img[f.id] = out; else delete b.img[f.id];
  }
  const qDay = () => { const k = be(); return String(k.y).slice(-2) + k.m + k.d; };
  function nextQ(D, code) { const o = D.num['Q' + code] || {}, day = qDay(), n = o.d === day ? (o.n || 0) + 1 : 1; D.num['Q' + code] = { n, d: day }; return { q: n, qd: day }; }
  const local = {
    init: () => { const D = db(); return { tpls: D.tpls, bills: D.bills, since: '2000-01-01T00:00:00Z', sv: 'ทดลอง', zones: D.zones || null }; },
    bill: d => db().bills.find(b => b.no === d.no) || null,
    older: () => ({ bills: [], since: '2000-01-01T00:00:00Z' }),
    reserve: d => { const D = db(), k = be(), key = d.tpl + String(k.y).slice(-2) + k.m; D.num[key] = (D.num[key] || 0) + 1; const q = nextQ(D, d.tpl); put(D); return Object.assign({ no: 'JMB' + key + '-' + String(D.num[key]).padStart(3, '0') }, q); },
    qnext: d => { const D = db(), q = nextQ(D, d.tpl); put(D); return q; },
    save: d => {
      const D = db(), t = D.tpls.find(x => x.code === d.bill.tpl), rsv = !!(d.bill.rsv && d.bill.no), isNew = !d.bill.no || rsv;
      let b;
      if (rsv && D.bills.find(x => x.no === d.bill.no)) return D.bills.find(x => x.no === d.bill.no);
      if (isNew) {
        const k = be(), key = t.code + String(k.y).slice(-2) + k.m; if (!rsv) D.num[key] = (D.num[key] || 0) + 1;
        const now = rsv && d.bill.at ? d.bill.at : new Date().toISOString();
        b = { no: rsv ? d.bill.no : 'JMB' + key + '-' + String(D.num[key]).padStart(3, '0'), q: +d.bill.q && d.bill.qd === qDay() ? +d.bill.q : nextQ(D, t.code).q, tpl: t.code, at: now, by: d.bill.by, st: t.statuses[0].name, sat: now, done: false, ref: '', est: d.bill.est, v: d.bill.v, img: {}, log: [{ at: now, from: '', to: t.statuses[0].name, by: d.bill.by, note: 'ออกบิล' }] };
        D.bills.push(b);
        if (t.sync && t.sync.to !== 'none' && t.sync.when === 'issue') b.ref = '(ทดลอง ไม่ได้ส่งจริง)';
      } else {
        b = D.bills.find(x => x.no === d.bill.no); b.v = d.bill.v; if (d.bill.est != null) b.est = d.bill.est;
        b.log.push({ at: new Date().toISOString(), from: b.st, to: b.st, by: d.bill.by, note: 'แก้ไขบิล' });
      }
      t.fields.forEach(f => { if (d.images && d.images[f.id]) saveImgs(D, t, b, d.images[f.id], f); });
      put(D); return b;
    },
    status: d => {
      const D = db(), t = D.tpls.find(x => x.code === d.tpl), b = D.bills.find(x => x.no === d.no), st = t.statuses.find(s => s.name === d.st);
      Object.assign(b.v, d.v || {}); if (d.est != null) b.est = d.est;
      t.fields.forEach(f => { if (d.images && d.images[f.id]) saveImgs(D, t, b, d.images[f.id], f); });
      const now = new Date().toISOString();
      b.log.push({ at: now, from: b.st, to: st.name, by: d.by, note: d.note || '' });
      b.st = st.name; b.sat = now; b.done = !!st.done;
      if (!b.ref && t.sync && t.sync.when === 'done' && window.BILL_SYNCNOW(t, b)) b.ref = '(ทดลอง ไม่ได้ส่งจริง)';
      put(D); return b;
    },
    resync: d => db().bills.find(x => x.no === d.no),
    billDel: d => { const D = db(), b = D.bills.find(x => x.no === d.no); if (b.st !== 'ลบแล้ว') { b.log.push({ at: new Date().toISOString(), from: b.st, to: 'ลบแล้ว', by: d.by, note: 'ออกบิลผิด: ' + d.why }); b.st = 'ลบแล้ว'; b.done = true; } put(D); return b; },
    tplSave: d => {
      if (PIN && d.pin !== PIN) throw new Error('รหัสแก้แม่แบบไม่ถูกต้อง');
      const D = db(); d.tpl.updated = new Date().toISOString();
      Object.keys(d.ren || {}).forEach(o => D.bills.forEach(b => { if (b.tpl === d.tpl.code && b.st === o) b.st = d.ren[o]; }));
      D.tpls = D.tpls.filter(x => x.code !== d.tpl.code).concat([d.tpl]).sort((a, b) => a.code < b.code ? -1 : 1); put(D); return d.tpl;
    },
    tplDel: d => { if (PIN && d.pin !== PIN) throw new Error('รหัสไม่ถูกต้อง'); const D = db(); D.tpls = D.tpls.filter(x => x.code !== d.code); put(D); return true; },
    prices: () => ({ '~c': { APPLEIPHONE13: { 'จอ': 1400, 'แบต': 550 } }, APPLEIPHONE11: { 'จอ': 1500, 'แบต': 900 }, APPLEIPHONE13: { 'จอ': 2500, 'แบต': 1200, 'ตูดชาร์จ': 800 }, VIVOY36: { 'จอ': 1300 } }),
    custPic: d => String(d.idc) === '1103701234563' ? { cid: 'C-000123', name: 'สมชาย', sur: 'ใจดี', has: true, pic: 'pin' in d ? Object.keys(db().files || {})[0] || '' : '', bill: 'JMBB6911-014', date: '14/11/69' } : null,
    cleanIdPics: d => ({ found: 0, done: 0, kept: 0 }),
    custSave: d => ({ cid: String(d.idc) === '1103701234563' || d.cid ? (d.cid || 'C-000123') : 'C-000999', isNew: !(String(d.idc) === '1103701234563' || d.cid) }),
    cust: d => String(d.idc) === '1103701234563' ? { cid: 'C-000123', name: 'สมชาย', sur: 'ใจดี', tel: '081-234-5678' } : null,
    pawnRef: () => ({ c: [['C-000123', 'สมชาย', 'ใจดี', '0812345678', 0, '', 4, 3, 0, 1, 25691202, [['APPLE', 'IPHONE 13', 8000, 25691202], ['SAMSUNG', 'A54', 3500, 25680510]], '4563'], ['C-000088', 'สมชาย', 'ใจเย็น', '0895551234', 0, '', 1, 0, 1, 0, 25680301, [['VIVO', 'Y36', 2500, 25680301]], '4563'], ['C-000045', 'สมชัย', 'ใจกล้า', '0621112222', 1, 'ค้างหนี้', 2, 2, 0, 0, 25690915, [['OPPO', 'A78', 3000, 25690915]]]], p: { APPLEIPHONE13: [8000, 7600, 10], SAMSUNGA55: [4000, 3850, 7], SAMSUNGA54: [3500, 3300, 6] } }),
    custGet: d => ({ 'C-000123': { cid: 'C-000123', name: 'สมชาย', sur: 'ใจดี', tel: '081-234-5678', idc: '1103701234563' }, 'C-000088': { cid: 'C-000088', name: 'สมชาย', sur: 'ใจเย็น', tel: '089-555-1234', idc: '3100501234563' } })[d.cid] || null,
    symStats: () => [['จอ', 40, 95, 180, 420], ['แบต', 30, 70, 130, 300], ['ตูดชาร์จ', 12, 25, 50, 140], ['ซอฟต์แวร์', 9, 18, 30, 60], ['ลำโพง/ไมค์', 5, 11, 20, 70], ['ฝาหลัง', 4, 9, 15, 33], ['กล้อง', 2, 6, 12, 40], ['เปลี่ยนเลนส์กล้อง', 3, 5, 8, 9]].map(r => ({ s: r[0], m3: r[1], m6: r[2], m12: r[3], all: r[4], last: 25691218 })),
    bmList: d => (d.ver === 'demo1' ? { v: 'demo1', same: 1 } : { v: 'demo1', c: { nb: 12, nm: 4 }, B: [['VIVO', 1, 1, 15], ['APPLE', 0, 1, 75], ['SAMSUNG', 0, 1, 21], ['OPPO', 0, 1, 16], ['NOKIA', 0, 0, 1]],
      M: [['APPLE', 'IPHONE 13', 1, 1, 25, 'IP13'], ['APPLE', 'IPHONE 11', 0, 1, 30, ''], ['APPLE', 'IPHONE 12', 0, 1, 20, ''], ['APPLE', 'IPHONE 15 PRO MAX', 0, 1, 9, '15PM'], ['APPLE', 'IPHONE 7', 0, 1, 5, ''], ['APPLE', 'IPHONE 6S', 0, 0, 1, ''], ['SAMSUNG', 'A54', 0, 1, 12, ''], ['SAMSUNG', 'A14', 0, 1, 9, ''], ['OPPO', 'A58', 0, 1, 10, ''], ['VIVO', 'Y36', 0, 1, 15, '']] }),
    models: () => [['APPLE', 'IPHONE 11', 30], ['APPLE', 'IPHONE 13', 25], ['APPLE', 'IPHONE 12', 20], ['SAMSUNG', 'A54', 12], ['SAMSUNG', 'A14', 9], ['OPPO', 'A58', 10], ['OPPO', 'RENO 8', 6], ['VIVO', 'Y36', 15], ['VIVO', 'Y17', 8], ['XIAOMI', 'REDMI NOTE 12', 9], ['REALME', 'C55', 5]],
    zoneSave: d => { if (PIN && d.pin !== PIN) throw new Error('รหัสไม่ถูกต้อง'); const D = db(); D.zones = d.z; put(D); return d.z; },
    checkPin: d => { if (PIN && d.pin !== PIN) throw new Error('รหัสไม่ถูกต้อง'); return true; },
    // คิวปริ้นกลาง (โหมดทดลองเก็บใน localStorage ของเครื่องนี้ · เปิด ?station ในแท็บอื่นของเครื่องเดียวกันเพื่อลอง)
    printQ: d => { const D = db(), id = 'Q' + Date.now().toString(36).toUpperCase(); (D.pq = D.pq || []).push({ id, at: new Date().toISOString(), t0: d.t0 || 0, by: d.by || '', bno: d.bno || '', names: d.names || '', imgs: d.imgs || [], st: 'รอ', po: d.po || null }); put(D); return { id, seen: D.pqSeen ? Math.round((Date.now() - D.pqSeen) / 1000) : -1 }; },
    printSt: () => { const D = db(), sec = D.pqSeen ? Math.round((Date.now() - D.pqSeen) / 1000) : -1; return { seen: sec, st: sec >= 0 && sec < 30 ? [{ sid: 'demo1', n: 'เครื่องทดลอง', p: 1, b: false, off: false, caps: [{ p: 'EPSON L3210', z: ['A4', 'A5', 'A6', 'Letter', '4 x 6'], m: ['Plain', 'PhotographicGlossy', 'PhotographicMatte'], c: true }, { p: 'Brother HL-L2370', z: ['A4', 'A5'], m: [], c: false }] }] : [] }; },
    printStat: d => { const D = db(), j = (D.pq || []).find(x => x.id === d.id); return j ? { st: j.st, sn: j.sn || '', note: j.note || '', seen: D.pqSeen ? Math.round((Date.now() - D.pqSeen) / 1000) : -1 } : null; },
    printCancel: d => { const D = db(), j = (D.pq || []).find(x => x.id === d.id); if (!j || j.st !== 'รอ') return j ? j.st : ''; j.st = 'ยกเลิก'; j.imgs = []; put(D); return 'ยกเลิก'; },
    printPoll: d => { const D = db(); D.pqSeen = Date.now(); const q = D.pq || [], jobs = d && d.take === false ? [] : q.filter(x => x.st === 'รอ').slice(0, 2); jobs.forEach(x => { x.st = 'กำลังปริ้น'; x.pick = new Date().toISOString(); x.sn = (d && d.name) || 'เครื่องทดลอง'; }); put(D); return { jobs: jobs.map(x => Object.assign({}, x)), done: q.filter(x => x.st !== 'รอ' && jobs.indexOf(x) < 0).slice(-15).reverse().map(x => ({ id: x.id, bno: x.bno, by: x.by, names: x.names, st: x.st, at: x.pat })) }; },
    printDone: d => { const D = db(), j = (D.pq || []).find(x => x.id === d.id); if (!j) return false; j.st = d.ok ? 'ปริ้นแล้ว' : 'ผิดพลาด'; j.note = d.err || ''; j.pat = new Date().toISOString(); put(D); return true; },
    printImgs: d => { const j = (db().pq || []).find(x => x.id === d.id); return j ? j.imgs || [] : []; },
    files: d => { const D = db(); return (d.ids || []).map(id => ({ id, data: D.files[id] })); }
  };

  window.API = {
    DEMO,
    call(a, d) {
      if (!DEMO) return remote(a, d);
      return new Promise((res, rej) => setTimeout(() => { try { if ((a === 'save' || a === 'status') && localStorage.getItem('jmb.demoFail')) throw new Error('ทดสอบ: เน็ตหลุด'); res(JSON.parse(JSON.stringify(local[a](JSON.parse(JSON.stringify(d || {})))))); } catch (e) { rej(e); } }, a === 'save' || a === 'status' ? +(localStorage.getItem('jmb.demoDelay') || 250) : 250));
    }
  };
})();
