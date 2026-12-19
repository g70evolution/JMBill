// ตั้งค่าแอป JMBill
// API_URL: ลิงก์ Web App ของ Apps Script (ลงท้ายด้วย /exec) · เว้นว่าง = โหมดทดลอง เก็บข้อมูลในเครื่องนี้เท่านั้น
window.JMB_CONFIG = {
  API_URL: '',
  API_KEY: 'jmbill',   // ต้องตรงกับ CFG.KEY ใน apps-script/Code.gs
  PRINT: 'auto'        // auto (iPhone = แชร์ PDF, อื่นๆ = หน้าต่างปริ้น) / dialog / pdf
};
