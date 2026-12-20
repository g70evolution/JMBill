#!/bin/sh
# สร้าง zip โปรแกรมเครื่องปริ้นกลาง ชื่อไฟล์มีเลขเวอร์ชัน (อ่านจาก $VER ใน JMBill-Print.ps1)
cd "$(dirname "$0")"
V=$(grep -o "^\$VER = '[^']*'" JMBill-Print.ps1 | cut -d"'" -f2)
rm -f JMBill-Print*.zip
python3 -c "import zipfile,sys; v=sys.argv[1]; z=zipfile.ZipFile('JMBill-Print-'+v+'.zip','w',zipfile.ZIP_DEFLATED); [z.write(f,'JMBill-Print-'+v+'/'+f) for f in ['JMBill-Print.bat','JMBill-Print.vbs','JMBill-Print.ps1','JMBill-Print-debug.bat']]; z.close()" "$V"
echo "JMBill-Print-$V.zip"
