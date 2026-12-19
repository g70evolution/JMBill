// ตั้งค่าแอป JMBill
// API_URL: ลิงก์ Web App ของ Apps Script (ลงท้ายด้วย /exec) · เว้นว่าง = โหมดทดลอง เก็บข้อมูลในเครื่องนี้เท่านั้น
window.JMB_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbycKRHMRAIuu0-kUoi9lAS7sOvlJWwwh1FuUz6iu3RWrhAlS3RWNzeiA17xQvbgjFW1eA/exec',
  API_KEY: 'jmbill',   // ต้องตรงกับ CFG.KEY ใน apps-script/Code.gs
  EDIT_PIN: false,     // ใช้กับโหมดทดลองเท่านั้น · ใช้จริงต้องใส่รหัสแอดมิน (ADMIN_PIN ใน Script Properties) ก่อนแก้แม่แบบเสมอ
  PRINT: 'auto'        // auto (iPhone = แชร์ PDF, อื่นๆ = หน้าต่างปริ้น) / dialog / pdf
};
