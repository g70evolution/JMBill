// แม่แบบเริ่มต้น A จำนำ / B ซ่อม / C มัดจำ (ใช้ติดตั้งครั้งแรก แล้วไปแก้ต่อในหน้าแม่แบบ)
(function () {
  const C = (v, c) => ({ v, c });
  const BRANDS = [C('Apple', '#6b7280'), C('Samsung', '#0f172a'), C('OPPO', '#16a34a'), C('vivo', '#2563eb'), C('Xiaomi', '#ea580c'), C('realme', '#ca8a04'), C('HUAWEI', '#b91c1c'), C('Infinix', '#7c3aed'), C('อื่นๆ', '#a16207')];
  const SYMS = [C('จอ', '#e11d48'), C('แบต', '#eab308'), C('ตูดชาร์จ', '#38bdf8'), C('เปิดไม่ติด', '#7c3aed'), C('ลำโพง/ไมค์', '#0d9488'), C('กล้อง', '#c026d3'), C('ปุ่ม', '#65a30d'), C('ซอฟต์แวร์', '#0284c7'), C('น้ำเข้า', '#1e3a8a'), C('ฝาหลัง', '#a16207')];
  const F = (id, label, type, o) => Object.assign({ id, label, type, at: ['@issue'] }, o || {});
  const T = (x, y, w, text, o) => Object.assign({ t: 'text', x, y, w, text, size: 9 }, o || {});
  const L = (y, o) => Object.assign({ t: 'line', x: 0, y, w: 97, bw: 0.35 }, o || {});
  const HEAD = [T(6, 4, 85, 'จาโมบายคอม', { size: 15, bold: true, role: 'head' }), T(6, 11.5, 85, 'ซ่อม · จำนำ · ซื้อขายมือถือ   โทร 0xx-xxx-xxxx', { size: 7, color: '#444', role: 'head' }), L(17.5)];
  const TITLE = t => [T(0, 19, 97, t, { size: 11, bold: true, align: 'c', role: 'title' }), L(25.5)];
  const STRIPE = parts => ({ t: 'stripe', side: 'r', thick: 8, parts, label: true, x: 97, y: 0, w: 8, h: 148 });
  const clone = o => JSON.parse(JSON.stringify(o));

  // ---------------- B ซ่อม ----------------
  const pickF = ['ลูกค้ารับแล้ว', 'คืนเครื่องแล้ว'];
  const B = {
    code: 'B', name: 'ซ่อม', color: '#dc2626', manage: true,
    fields: [
      F('b_date', 'วันที่รับเครื่อง', 'date', { def: 'today', req: true }),
      F('b_name', 'ชื่อลูกค้า', 'text', { req: true, remember: true }),
      F('b_tel', 'เบอร์โทร', 'phone', { req: true }),
      F('b_brand', 'ยี่ห้อ', 'select', { opts: clone(BRANDS), other: true, req: true }),
      F('b_model', 'รุ่น', 'text', { req: true, remember: true }),
      F('b_sym', 'อาการ', 'multi', { opts: clone(SYMS), other: true, req: true }),
      F('b_pass', 'รหัสปลดล็อก', 'passcode'),
      F('b_est', 'ราคาประเมิน', 'money'),
      F('b_dep', 'มัดจำ', 'money'),
      F('b_due', 'นัดรับ', 'date', { def: 'today+1' }),
      F('b_idpic', 'รูปบัตรลูกค้า', 'image', { abbr: 'ID', max: 1 }),
      F('b_bf', 'รูปก่อนซ่อม', 'image', { abbr: 'BF', max: 2 }),
      F('b_note', 'หมายเหตุ', 'textarea'),
      F('b_tech', 'ช่างผู้ซ่อม', 'select', { opts: [], other: true, remember: true, at: ['กำลังซ่อม', 'ซ่อมเสร็จ รอรับ', 'ซ่อมไม่ผ่าน รอคืน'] }),
      F('b_price', 'ราคาจริง', 'money', { at: ['ซ่อมเสร็จ รอรับ'] }),
      F('b_cost', 'ทุนอะไหล่', 'money', { at: ['ซ่อมเสร็จ รอรับ'] }),
      F('b_af', 'รูปหลังซ่อม', 'image', { abbr: 'AF', max: 2, at: ['ซ่อมเสร็จ รอรับ'] }),
      F('b_why', 'เหตุผลซ่อมไม่ผ่าน', 'text', { at: ['ซ่อมไม่ผ่าน รอคืน'] }),
      F('b_hasbill', 'ลูกค้านำบิลมาไหม', 'select', { opts: [C('มีบิล', '#16a34a'), C('ไม่มีบิล', '#dc2626')], req: true, at: pickF }),
      F('b_pu', 'รูปผู้รับเครื่อง', 'image', { abbr: 'PU', max: 2, reqIf: { f: 'b_hasbill', v: 'ไม่มีบิล' }, at: pickF }),
      F('b_rname', 'ชื่อผู้รับ', 'text', { req: true, at: pickF, copyFrom: 'b_name' }),
      F('b_rtel', 'เบอร์ผู้รับ', 'phone', { req: true, at: pickF, copyFrom: 'b_tel' }),
      F('b_sig', 'ลายเซ็นผู้รับ', 'signature', { abbr: 'SG', req: true, at: pickF }),
      F('b_paid', 'ยอดรับเงิน', 'money', { at: pickF })
    ],
    statuses: [
      { name: 'รับเครื่อง', color: '#f59e0b' }, { name: 'กำลังซ่อม', color: '#3b82f6' },
      { name: 'ซ่อมเสร็จ รอรับ', color: '#16a34a' }, { name: 'ซ่อมไม่ผ่าน รอคืน', color: '#dc2626' },
      { name: 'ลูกค้ารับแล้ว', color: '#15803d', done: true, print: ['p_back'] }, { name: 'คืนเครื่องแล้ว', color: '#6b7280', done: true, print: ['p_back'] },
      { name: 'ยกเลิก', color: '#9ca3af', done: true }
    ],
    pages: [],
    sync: { to: 'repair', when: 'done', result: { 'ลูกค้ารับแล้ว': 'ผ่าน', 'คืนเครื่องแล้ว': 'คืน' },
      map: { 'วันที่': '{วันที่รับเครื่อง}', 'คนซ่อม': '{ช่างผู้ซ่อม}', 'ชื่อลูกค้า': '{ชื่อลูกค้า}', 'เบอร์โทร': '{เบอร์โทร}', 'ยี่ห้อ': '{ยี่ห้อ}', 'รุ่น': '{รุ่น}',
        'ประเภทเครื่อง': 'ลูกค้า', 'อาการ': '{อาการ}', 'ทุน': '{ทุนอะไหล่}', 'ราคาซ่อม': '{ราคาจริง}', 'รูปเครื่อง(ไฟล์)': 'รูปหลังซ่อม', 'หมายเหตุ': 'บิล {เลขบิล} {หมายเหตุ}' } }
  };
  const bBody = tel => [
    T(6, 28, 85, 'เลขที่ {เลขบิล}\nวันที่ {วันที่รับเครื่อง}\nลูกค้า {ชื่อลูกค้า}  โทร {เบอร์โทร' + (tel ? '' : '|ปิดกลาง') + '}\nเครื่อง {ยี่ห้อ} {รุ่น}\nอาการ {อาการ}', { size: 9.5, lh: 1.5 }),
    T(6, 66, 85, 'ราคาประเมิน {ราคาประเมิน} บาท', { size: 12, bold: true, border: true }),
    T(6, 76, 85, 'มัดจำ {มัดจำ} บาท   นัดรับ {นัดรับ}', { size: 9 })
  ];
  B.pages = [
    { id: 'p_cust', name: 'ลูกค้า', at: ['@issue'], els: [...HEAD, ...TITLE('ใบรับซ่อม (ลูกค้า)'), ...bBody(false),
      T(6, 112, 85, 'เงื่อนไข: กรุณานำบิลนี้มาแสดงเมื่อรับเครื่อง ร้านรับประกันงานซ่อม 30 วัน เครื่องที่ไม่มารับเกิน 60 วัน ร้านขอสงวนสิทธิ์ในการจัดการเครื่อง', { size: 6.5, color: '#444' }),
      T(6, 138, 85, 'ผู้รับเครื่อง {ผู้ออกบิล}', { size: 7.5 }), STRIPE(['@แบบบิล', 'ยี่ห้อ', 'อาการ']),
      { t: 'stamp', status: ['ลูกค้ารับแล้ว'], text: 'รับเครื่องแล้ว\n{วันเวลาสถานะ} · ผู้รับ {ชื่อผู้รับ}', color: '#16a34a', op: 0.85, angle: -28, size: 16, x: 0, y: 72, w: 105, h: 18 },
      { t: 'stamp', status: ['คืนเครื่องแล้ว'], text: 'คืนเครื่องแล้ว (ซ่อมไม่ผ่าน)\n{วันเวลาสถานะ} · ผู้รับ {ชื่อผู้รับ}', color: '#6b7280', op: 0.85, angle: -28, size: 14, x: 0, y: 72, w: 105, h: 18 }] },
    { id: 'p_shop', name: 'ร้าน', at: ['@issue'], els: [...TITLE('ใบรับซ่อม (ร้าน)').map(e => Object.assign(e, { y: e.y - 15 })), ...bBody(true).map(e => Object.assign(e, { y: e.y - 15 })),
      T(6, 68, 58, 'รหัสปลดล็อก {รหัสปลดล็อก}\nหมายเหตุ {หมายเหตุ}', { size: 9, lh: 1.5 }), { t: 'fpattern', field: 'รหัสปลดล็อก', x: 68, y: 63, w: 22, h: 22 },
      { t: 'fimage', field: 'รูปก่อนซ่อม', idx: 0, x: 6, y: 86, w: 40, h: 50 }, { t: 'fimage', field: 'รูปก่อนซ่อม', idx: 1, x: 50, y: 86, w: 40, h: 50 },
      T(6, 139, 85, 'ผู้รับเครื่อง {ผู้ออกบิล} · {เวลาออกบิล}', { size: 7 }), STRIPE(['@แบบบิล', 'ยี่ห้อ', 'อาการ'])] },
    { id: 'p_back', name: 'ใบรับคืน', at: [], els: [...HEAD, ...TITLE('ใบรับเครื่องคืน'),
      T(6, 28, 85, 'เลขที่ {เลขบิล}\nรับเครื่องคืนเมื่อ {วันเวลาสถานะ}\nเครื่อง {ยี่ห้อ} {รุ่น} · {อาการ}\nค่าซ่อม {ราคาจริง} บาท · มัดจำ {มัดจำ} · รับเพิ่ม {ยอดรับเงิน}\nผู้รับเครื่อง {ชื่อผู้รับ}  โทร {เบอร์ผู้รับ|ปิดกลาง}\nนำบิลมา: {ลูกค้านำบิลมาไหม}', { size: 9, lh: 1.5 }),
      { t: 'fimage', field: 'ลายเซ็นผู้รับ', idx: 0, x: 20, y: 80, w: 57, h: 24 }, L(105, { x: 18, w: 61, bw: 0.25 }),
      T(18, 106, 61, 'ลายเซ็นผู้รับเครื่อง', { size: 7.5, align: 'c' }), T(6, 138, 85, 'ผู้คืนเครื่อง {ผู้เปลี่ยนสถานะ}', { size: 7.5 }), STRIPE(['@แบบบิล', 'ยี่ห้อ', 'อาการ'])] }
  ];

  // ---------------- A จำนำ ----------------
  const A = {
    code: 'A', name: 'จำนำ', color: '#ea580c', manage: false,
    fields: [
      F('a_date', 'วันที่', 'date', { def: 'today', req: true }),
      F('a_name', 'ชื่อ', 'text', { req: true }), F('a_sur', 'นามสกุล', 'text'),
      F('a_idc', 'เลขบัตรประชาชน', 'text'), F('a_tel', 'เบอร์โทร', 'phone', { req: true }),
      F('a_brand', 'ยี่ห้อ', 'select', { opts: clone(BRANDS), other: true, req: true }),
      F('a_model', 'รุ่น', 'text', { req: true, remember: true }), F('a_imei', 'IMEI', 'imei'),
      F('a_flaw', 'ตำหนิ', 'multi', { opts: [C('จอสวย', '#16a34a'), C('มีรอย', '#ca8a04'), C('จอแตก', '#e11d48'), C('แบตเสื่อม', '#eab308'), C('มีกล่อง', '#0284c7')], other: true }),
      F('a_amt', 'ยอดจำนำ', 'money', { req: true }), F('a_due', 'ครบกำหนด', 'date', { def: 'today+30' }),
      F('a_idpic', 'รูปบัตร', 'image', { abbr: 'ID', max: 1 }), F('a_dv', 'รูปเครื่อง', 'image', { abbr: 'DV', max: 3 }),
      F('a_note', 'หมายเหตุ', 'textarea')
    ],
    statuses: [{ name: 'จำนำอยู่', color: '#f59e0b' }, { name: 'ไถ่คืนแล้ว', color: '#16a34a', done: true }, { name: 'หลุดจำนำ', color: '#6b7280', done: true }],
    pages: [
      { id: 'p_cust', name: 'ลูกค้า', at: ['@issue'], els: [...HEAD, ...TITLE('ใบรับจำนำ (ลูกค้า)'),
        T(6, 28, 85, 'เลขที่ {เลขบิล}\nวันที่ {วันที่}\nลูกค้า {ชื่อ} {นามสกุล}  โทร {เบอร์โทร|ปิดกลาง}\nเครื่อง {ยี่ห้อ} {รุ่น}\nIMEI {IMEI|7ท้าย} · {ตำหนิ}', { size: 9.5, lh: 1.5 }),
        T(6, 66, 85, 'ยอดจำนำ {ยอดจำนำ} บาท', { size: 13, bold: true, border: true }), T(6, 77, 85, 'ครบกำหนด {ครบกำหนด}', { size: 10, bold: true }),
        T(6, 112, 85, 'เงื่อนไข: กรุณานำบิลมาแสดงเมื่อไถ่คืน ต่อดอกได้ก่อนครบกำหนด', { size: 6.5, color: '#444' }),
        T(6, 138, 85, 'ผู้ออกบิล {ผู้ออกบิล}', { size: 7.5 }), STRIPE(['@แบบบิล', 'ยี่ห้อ'])] },
      { id: 'p_shop', name: 'ร้าน', at: ['@issue'], same: 'p_cust', title: 'ใบรับจำนำ (ร้าน)', els: [] }
    ],
    sync: { to: 'pawn', when: 'issue', map: { 'ชื่อ': '{ชื่อ}', 'นามสกุล': '{นามสกุล}', 'เลขบัตรประชาชน': '{เลขบัตรประชาชน}', 'เบอร์โทร': '{เบอร์โทร}', 'ยี่ห้อ': '{ยี่ห้อ}', 'รุ่น': '{รุ่น}', 'ตำหนิ': '{ตำหนิ}', 'ยอดจำนำ': '{ยอดจำนำ}', 'หมายเหตุ': 'บิล {เลขบิล} {หมายเหตุ}' } }
  };

  // ---------------- C มัดจำ ----------------
  const Cc = {
    code: 'C', name: 'มัดจำ', color: '#16a34a', manage: false,
    fields: [
      F('c_date', 'วันที่', 'date', { def: 'today', req: true }), F('c_name', 'ชื่อลูกค้า', 'text', { req: true }), F('c_tel', 'เบอร์โทร', 'phone', { req: true }),
      F('c_item', 'สินค้าที่สั่ง', 'text', { req: true }), F('c_full', 'ราคาเต็ม', 'money'), F('c_dep', 'มัดจำ', 'money', { req: true }),
      F('c_due', 'นัดรับ', 'date', { def: 'today+3' }), F('c_note', 'หมายเหตุ', 'textarea')
    ],
    statuses: [{ name: 'รอของ', color: '#f59e0b' }, { name: 'ของมาแล้ว รอลูกค้า', color: '#3b82f6' }, { name: 'รับของแล้ว', color: '#16a34a', done: true }, { name: 'ยกเลิก คืนมัดจำ', color: '#6b7280', done: true }],
    pages: [
      { id: 'p_cust', name: 'ลูกค้า', at: ['@issue'], els: [...HEAD, ...TITLE('ใบมัดจำ (ลูกค้า)'),
        T(6, 28, 85, 'เลขที่ {เลขบิล}\nวันที่ {วันที่}\nลูกค้า {ชื่อลูกค้า}  โทร {เบอร์โทร|ปิดกลาง}\nสินค้า {สินค้าที่สั่ง}\nราคาเต็ม {ราคาเต็ม} บาท', { size: 9.5, lh: 1.5 }),
        T(6, 62, 85, 'มัดจำ {มัดจำ} บาท', { size: 13, bold: true, border: true }), T(6, 73, 85, 'นัดรับ {นัดรับ}', { size: 10 }),
        T(6, 138, 85, 'ผู้ออกบิล {ผู้ออกบิล}', { size: 7.5 }), STRIPE(['@แบบบิล'])] },
      { id: 'p_shop', name: 'ร้าน', at: ['@issue'], same: 'p_cust', title: 'ใบมัดจำ (ร้าน)', els: [] }
    ],
    sync: { to: 'none', when: 'issue', map: {} }
  };
  window.BILL_DEFAULTS = [A, B, Cc];
})();
