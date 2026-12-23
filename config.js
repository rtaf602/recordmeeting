// ตั้งค่าหน้าเว็บบันทึกการประชุม
window.MEETING_CONFIG = {
  // รหัสเว็บนี้ในรายชื่อเว็บของหน้า Admin ของ eadmin (ต้องตรงกับ CFG.WEB_CODE ใน apps-script/Code.gs)
  webCode: 'WEB16',
  // ที่อยู่ Web app ของ Apps Script (ได้หลัง Deploy ลงท้ายด้วย /exec) วางระหว่างเครื่องหมาย ' ' แล้วกด Commit changes
  apiUrl: 'https://script.google.com/macros/s/AKfycbzN0bYKXPXttgHQKXekMgTGpguAh3HKYesr8joUyLnYo1bW2bA6E6fCkUG3FYKAjCNm/exec'
};
