// เครื่องปริ้นกลาง: เปิดหน้านี้ (ลิงก์แอป + ?station) ค้างไว้ที่คอมที่ต่อเครื่องปริ้น
// มือถือกด "ส่งปริ้น" → รูปแผ่นบิลเข้าคิวในชีท → หน้านี้ดึงมาปริ้นเองด้วยค่ากระดาษของคอมเครื่องนี้ (A6 ตั้งครั้งเดียว)
// ปริ้นแบบไม่ต้องกดยืนยัน: เปิด Chrome ด้วย --kiosk-printing (ดูวิธีในหน้า)
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const tm = x => { const d = x ? new Date(x) : null; return d && !isNaN(d) ? d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : ''; };
  let auto = localStorage.getItem('jmb.stAuto') !== '0', busy = false, lastOk = 0, err = '', recent = [], printed = 0;

  function ui() {
    document.title = 'เครื่องปริ้นกลาง · JMBill';
    const app = $('app'); if (app) app.style.display = 'none';
    const d = document.createElement('div'); d.id = 'station'; document.body.insertBefore(d, $('layer'));
    d.innerHTML = '<header class="sth"><b>🖧 เครื่องปริ้นกลาง</b><span id="stOn" class="ston">กำลังเชื่อมต่อ…</span></header>' +
      '<div class="stbig" id="stNow">⏳ กำลังเริ่ม…</div>' +
      '<div class="strow"><label class="chip"><input type="checkbox" id="stAuto"' + (auto ? ' checked' : '') + '> ปริ้นอัตโนมัติ</label>' +
      '<button class="btn" id="stTest">🖨 ปริ้นทดสอบ A6</button><span class="hint">ปริ้นวันนี้ <b id="stCnt">0</b> งาน</span></div>' +
      '<h4>งานล่าสุด</h4><div id="stList" class="stlist"><div class="hint">ยังไม่มีงาน</div></div>' +
      '<details class="sthelp"><summary>วิธีตั้งให้ปริ้นเองโดยไม่ต้องกดยืนยัน (ทำครั้งเดียว)</summary><ol>' +
      '<li>กด <b>ปริ้นทดสอบ A6</b> ในหน้าต่างปริ้นเลือกเครื่อง Brother · ขนาดกระดาษ A6 · ระยะขอบ ไม่มี · สี แล้วกดปริ้น (Chrome จะจำค่านี้)</li>' +
      '<li>ตั้งเครื่อง Brother เป็นเครื่องปริ้นเริ่มต้นของ Windows (ตั้งค่า > บลูทูธและอุปกรณ์ > เครื่องพิมพ์) และตั้งคุณภาพ/สีที่ <b>กำหนดลักษณะการพิมพ์</b> ของเครื่องนั้น</li>' +
      '<li>สร้างทางลัด Chrome ใหม่ ช่องเป้าหมายใส่<br><code>"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --kiosk-printing --app="' + esc(location.href) + '"</code></li>' +
      '<li>ปิด Chrome ทุกหน้าต่าง แล้วเปิดจากทางลัดนี้ · ต่อไปงานจากมือถือจะปริ้นออกเองทันที</li></ol></details>';
    $('stAuto').onchange = e => { auto = e.target.checked; localStorage.setItem('jmb.stAuto', auto ? '1' : '0'); now(); };
    $('stTest').onclick = () => printImgs([testPage()]);
  }
  function testPage() {
    const c = document.createElement('canvas'); c.width = 1260; c.height = 1776; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = '#ea580c'; g.lineWidth = 12; g.strokeRect(30, 30, c.width - 60, c.height - 60);
    g.fillStyle = '#111'; g.font = 'bold 90px sans-serif'; g.textAlign = 'center'; g.fillText('ทดสอบ A6', c.width / 2, 700);
    g.font = '50px sans-serif'; g.fillText('105 × 148 มม. · กรอบส้มควรอยู่ในกระดาษพอดี', c.width / 2, 820); g.fillText(new Date().toLocaleString('th-TH'), c.width / 2, 900);
    return c.toDataURL('image/jpeg', 0.9);
  }
  // ใส่รูปลงที่ปริ้นแล้วสั่งปริ้น (Chrome บนคอมจะหยุดรอจนหน้าต่างปริ้นปิด · kiosk-printing = ส่งเข้าเครื่องทันที)
  async function printImgs(srcs) {
    const box = $('printArea'); box.innerHTML = '';
    await Promise.all(srcs.map(src => new Promise(res => { const im = new Image(); im.onload = im.onerror = res; im.src = src; box.appendChild(im); })));
    await new Promise(r => setTimeout(r, 80));
    window.print();
    await new Promise(r => setTimeout(r, 300)); box.innerHTML = '';
  }
  function now(txt) { $('stNow').textContent = txt || (busy ? '🖨 กำลังปริ้น…' : auto ? '✓ พร้อม · รองานจากมือถือ' : '⏸ หยุดปริ้นอัตโนมัติอยู่'); }
  function list() {
    $('stList').innerHTML = recent.length ? recent.map(j => '<div class="stj ' + (j.st === 'ปริ้นแล้ว' ? 'ok' : j.st === 'รอ' ? 'wait' : 'bad') + '"><b>' + esc(j.bno) + '</b> <span>' + esc(j.names) + '</span><span class="hint">' + esc(j.by) + ' · ' + esc(tm(j.at)) + '</span><span class="sts">' + esc(j.st) + '</span></div>').join('') : '<div class="hint">ยังไม่มีงาน</div>';
  }
  async function tick() {
    if (busy) return;
    let r; try { r = await API.call('printPoll', { take: auto }); lastOk = Date.now(); err = ''; } catch (e) { err = e.message; }
    $('stOn').textContent = err ? '⚠ ต่อไม่ได้: ' + err : '● ออนไลน์ ' + tm(lastOk); $('stOn').className = 'ston' + (err ? ' bad' : '');
    if (!r) return;
    recent = r.jobs.map(j => Object.assign({ st: 'รอ' }, j)).concat(r.done || []).slice(0, 15); list();
    if (!auto || !r.jobs.length) return now();
    busy = true;
    for (const j of r.jobs) {
      now('🖨 กำลังปริ้น ' + j.bno + ' (' + j.imgs.length + ' แผ่น)');
      let ok = true, why = '';
      try { if (!j.imgs.length) throw new Error('ไม่มีรูปแผ่นบิล'); await printImgs(j.imgs); } catch (e) { ok = false; why = e.message; }
      try { await API.call('printDone', { id: j.id, ok, err: why }); } catch (e) {}
      if (ok) $('stCnt').textContent = ++printed;
    }
    busy = false; now(); setTimeout(tick, 500);
  }
  function start() {
    ui(); now();
    try { navigator.wakeLock && navigator.wakeLock.request('screen').catch(() => {}); } catch (e) {}
    tick(); setInterval(tick, 4000);
  }
  window.Station = { start };
})();
