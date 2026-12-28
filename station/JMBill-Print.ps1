# JMBill เครื่องปริ้นกลาง (Windows) - รับงานปริ้นจากมือถือผ่านคิวในชีท แล้วปริ้นออกเครื่องปริ้นนี้เอง
# ตั้งค่ากระดาษ/สี/คุณภาพในโปรแกรมครั้งเดียว ทุกงานใช้ค่าเดิมตลอด
# เปิดด้วย JMBill-Print.bat (ไม่ต้องติดตั้งอะไรเพิ่ม ใช้ PowerShell + .NET ที่มากับ Windows)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, System.Web.Extensions
[System.Windows.Forms.Application]::EnableVisualStyles()
# ข้อผิดพลาดระหว่างทำงาน (ปุ่ม/ตัวจับเวลา): จดลง error.log + แจ้งมุมจอ แทนหน้าต่าง Unhandled exception ที่ต้องกดเอง
[System.Windows.Forms.Application]::SetUnhandledExceptionMode([System.Windows.Forms.UnhandledExceptionMode]::CatchException)
[System.Windows.Forms.Application]::add_ThreadException({
  param($o, $ev)
  $x = $ev.Exception; $wh = ''; try { $ii = $x.ErrorRecord.InvocationInfo; if ($ii) { $wh = "บรรทัด $($ii.ScriptLineNumber): $($ii.Line.Trim())" } } catch {}
  try { [IO.File]::AppendAllText((Join-Path $env:APPDATA 'JMBillPrint\error.log'), "$(Get-Date -Format s) $VER $($x.Message) $wh`r`n") } catch {}
  try { $script:busy = $false; $tray.ShowBalloonTip(4000, 'JMBill มีข้อผิดพลาด (ทำงานต่อได้)', "$($x.Message)`n$wh", 'Warning') } catch {}
})
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
# ถ้าโปรแกรมพัง: แจ้งข้อความบนจอ + จดไว้ที่ %APPDATA%\JMBillPrint\error.log (ไม่ปิดเงียบ)
trap { $m = "$($_.Exception.Message)`nบรรทัด $($_.InvocationInfo.ScriptLineNumber): $($_.InvocationInfo.Line.Trim())"; try { [IO.File]::AppendAllText((Join-Path $env:APPDATA 'JMBillPrint\error.log'), "$(Get-Date -Format s) $VER $m`r`n") } catch {}; [Windows.Forms.MessageBox]::Show("โปรแกรมเจอข้อผิดพลาด ส่งภาพนี้ให้แอดมิน`n`n$m", "JMBill $VER") | Out-Null; exit 1 }

$VER = 'v3.15'
$APP_URL = 'https://g70evolution.github.io/JMBill/'
$DIR = Join-Path $env:APPDATA 'JMBillPrint'; if (-not (Test-Path $DIR)) { New-Item -ItemType Directory -Path $DIR | Out-Null }
$CFG_FILE = Join-Path $DIR 'settings.json'
$JSON = New-Object System.Web.Script.Serialization.JavaScriptSerializer; $JSON.MaxJsonLength = [int]::MaxValue

# ---------- ค่าที่บันทึกไว้ ----------
$S = @{ tok = ''; api = ''; key = ''; printer = ''; paper = 'A6'; color = $true; quality = 'Draft'; auto = $true }
if (Test-Path $CFG_FILE) { try { $o = $JSON.DeserializeObject([IO.File]::ReadAllText($CFG_FILE, [Text.Encoding]::UTF8)); foreach ($k in @($o.Keys)) { $S[$k] = $o[$k] } } catch {} }
# แปลงค่าให้เป็นชนิด .NET ธรรมดาก่อนแปลงเป็น JSON (ข้อความที่ผ่าน Select-Object ถูกห่อเป็น PSObject → JavaScriptSerializer วนไม่จบ "circular reference" · บั๊ก v3.12)
function Plain($px) {
  if ($null -eq $px) { return $null }
  if ($px.psobject.BaseObject -is [Management.Automation.PSCustomObject]) { $pd = New-Object 'System.Collections.Generic.Dictionary[string,object]'; foreach ($pp in $px.psobject.Properties) { $pd[[string]$pp.Name] = Plain $pp.Value }; return ,$pd }
  $px = $px.psobject.BaseObject
  if ($px -is [string] -or $px -is [ValueType]) { return $px }
  if ($px -is [Collections.IDictionary]) { $pd = New-Object 'System.Collections.Generic.Dictionary[string,object]'; foreach ($pk in @($px.Keys)) { $pd[[string]$pk] = Plain $px[$pk] }; return ,$pd }
  if ($px -is [Collections.IEnumerable]) { $pa = New-Object 'System.Collections.Generic.List[object]'; foreach ($pi in $px) { $pa.Add((Plain $pi)) }; return ,$pa.ToArray() }
  return [string]$px
}
function ToJson($v) { return $JSON.Serialize((Plain $v)) }
function Save-Cfg { [IO.File]::WriteAllText($CFG_FILE, (ToJson $S), [Text.Encoding]::UTF8) }

# ลิงก์ Apps Script + รหัสแอป อ่านจาก config.js ของหน้าแอป (เปลี่ยนลิงก์ที่แอปแล้วโปรแกรมตามเอง)
try {
  $wc0 = New-Object Net.WebClient; $wc0.Encoding = [Text.Encoding]::UTF8
  $js = $wc0.DownloadString($APP_URL + 'config.js?t=' + [DateTimeOffset]::Now.ToUnixTimeSeconds())
  if ($js -match "API_URL:\s*'([^']+)'") { $S.api = $Matches[1] }
  if ($js -match "API_KEY:\s*'([^']*)'") { $S.key = $Matches[1] }
  Save-Cfg
} catch {}

# ---------- เรียก Apps Script ----------
function Call-Api([string]$a, [hashtable]$d, [scriptblock]$done) {
  # เรียกแบบไม่ค้างหน้าจอ: ผลกลับมาที่ $done (ทำงานบนหน้าจอหลัก)
  $body = @{ a = $a; key = $S.key; tok = $S.tok; ses = '' }; if ($d) { foreach ($k in $d.Keys) { $body[$k] = $d[$k] } }
  $wc = New-Object Net.WebClient; $wc.Encoding = [Text.Encoding]::UTF8; $wc.Headers.Add('Content-Type', 'text/plain;charset=utf-8')
  $wc | Add-Member -NotePropertyName Done -NotePropertyValue $done; $wc | Add-Member -NotePropertyName Dead -NotePropertyValue $false
  $wc.add_UploadStringCompleted({
    param($sender, $ev)
    try { $sender.Dispose() } catch {}   # คืนหน่วยความจำ/การเชื่อมต่อทุกครั้ง (เดิมสะสมทุก 3 วิ)
    if ($sender.Dead -or $ev.Cancelled) { return }   # ถูกยกเลิกเพราะค้าง (ดึงรอบใหม่ไปแล้ว)
    $res = $null; $err = ''
    if ($ev.Error) { $err = $ev.Error.Message } else { try { $j = $JSON.DeserializeObject($ev.Result); if ($j['ok']) { $res = $j['r'] } else { $err = [string]$j['error'] } } catch { $err = 'อ่านผลไม่ได้' } }
    & $sender.Done $res $err
  })
  $script:lastWc = $wc; if ($a -eq 'printPoll') { $script:pwc = $wc }; $wc.UploadStringAsync([Uri]$S.api, 'POST', (ToJson $body))
}
function Call-ApiSync([string]$a, [hashtable]$d) {
  $body = @{ a = $a; key = $S.key; tok = $S.tok; ses = '' }; if ($d) { foreach ($k in $d.Keys) { $body[$k] = $d[$k] } }
  $wc = New-Object Net.WebClient; $wc.Encoding = [Text.Encoding]::UTF8; $wc.Headers.Add('Content-Type', 'text/plain;charset=utf-8')
  $j = $JSON.DeserializeObject($wc.UploadString($S.api, 'POST', (ToJson $body)))
  if (-not $j['ok']) { throw [string]$j['error'] }
  return $j['r']
}

# ---------- หน้าต่างเล็กถามรหัส ----------
function Ask([string]$title, [string]$msg, [bool]$secret) {
  $askF = New-Object Windows.Forms.Form; $askF.Text = $title; $askF.Width = 380; $askF.Height = 170; $askF.StartPosition = 'CenterScreen'; $askF.FormBorderStyle = 'FixedDialog'; $askF.MaximizeBox = $false; $askF.MinimizeBox = $false
  $askF.Font = New-Object Drawing.Font('Tahoma', 10)
  $l = New-Object Windows.Forms.Label; $l.Text = $msg; $l.SetBounds(12, 12, 340, 40); $askF.Controls.Add($l)
  $t = New-Object Windows.Forms.TextBox; $t.SetBounds(12, 55, 340, 26); if ($secret) { $t.UseSystemPasswordChar = $true }; $askF.Controls.Add($t)
  $b = New-Object Windows.Forms.Button; $b.Text = 'ตกลง'; $b.SetBounds(262, 90, 90, 30); $b.DialogResult = 'OK'; $askF.AcceptButton = $b; $askF.Controls.Add($b)
  if ($askF.ShowDialog() -eq 'OK') { return $t.Text.Trim() } else { return $null }
}

# ---------- เข้าใช้ครั้งแรก: รหัสแอดมิน → รหัสเครื่อง (ใช้ได้ตลอด) ----------
function Ensure-Login {
  while (-not $S.tok) {
    if (-not $S.api) { [Windows.Forms.MessageBox]::Show('โหลดตั้งค่าแอปไม่ได้ ตรวจอินเทอร์เน็ตแล้วเปิดโปรแกรมใหม่', 'JMBill') | Out-Null; exit }
    $pin = Ask 'JMBill เครื่องปริ้นกลาง' 'ใส่รหัสแอดมิน (ครั้งเดียวต่อเครื่อง)' $true
    if ($null -eq $pin) { exit }
    try { $r = Call-ApiSync 'login' @{ step = 'admin'; pin = $pin }; $S.tok = [string]$r['tok']; Save-Cfg }
    catch { [Windows.Forms.MessageBox]::Show("เข้าใช้ไม่ได้: $($_.Exception.Message)", 'JMBill') | Out-Null }
  }
}
# เปิดได้ทีละ 1 หน้าต่างต่อคอม (กันเปิดซ้ำหลายรอบ)
$mtx = New-Object Threading.Mutex($false, 'Local\JMBillPrintStation')
if (-not $mtx.WaitOne(0)) { [Windows.Forms.MessageBox]::Show('โปรแกรมเครื่องปริ้นกลางเปิดอยู่แล้ว ดูที่ไอคอนเครื่องปริ้นข้างนาฬิกา (ดับเบิลคลิกเพื่อเปิดหน้าต่าง)', 'JMBill') | Out-Null; exit }
Ensure-Login
# ไอคอนรูปเครื่องปริ้น (วาดเอง ไม่ต้องมีไฟล์)
function Make-Icon {
  $bm = New-Object Drawing.Bitmap(64, 64); $g = [Drawing.Graphics]::FromImage($bm); $g.SmoothingMode = 'AntiAlias'; $g.Clear([Drawing.Color]::Transparent)
  $g.FillRectangle([Drawing.Brushes]::White, 16, 4, 32, 22); $g.DrawRectangle((New-Object Drawing.Pen([Drawing.Color]::FromArgb(55, 65, 81), 3)), 16, 4, 32, 22)
  $g.FillRectangle((New-Object Drawing.SolidBrush([Drawing.Color]::FromArgb(234, 88, 12))), 3, 22, 58, 26)
  $g.FillRectangle([Drawing.Brushes]::White, 15, 40, 34, 22); $g.DrawRectangle((New-Object Drawing.Pen([Drawing.Color]::FromArgb(55, 65, 81), 3)), 15, 40, 34, 22)
  $g.FillRectangle((New-Object Drawing.SolidBrush([Drawing.Color]::FromArgb(55, 65, 81))), 21, 47, 22, 3); $g.FillRectangle((New-Object Drawing.SolidBrush([Drawing.Color]::FromArgb(55, 65, 81))), 21, 54, 16, 3)
  $g.FillEllipse([Drawing.Brushes]::LimeGreen, 50, 27, 7, 7); $g.Dispose()
  return [Drawing.Icon]::FromHandle($bm.GetHicon())
}
$ICON = Make-Icon
# เก็บรูปที่ได้รับไว้ในเครื่อง: เอกสาร\JMBill-Print\วันที่\เลขบิล_รหัสงาน_แผ่น.jpg (ดูย้อนหลัง/ปริ้นซ้ำได้แม้รูปในระบบหมดอายุ)
$HIST_DIR = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'JMBill-Print'
function Save-Local([string]$id, [string]$bno, $urls, $po) {
  try { $d = Join-Path $HIST_DIR (Get-Date -Format 'yyyy-MM-dd'); if (-not (Test-Path $d)) { New-Item -ItemType Directory -Path $d | Out-Null }
    if ($po) { [IO.File]::WriteAllText((Join-Path $d ("{0}_{1}_po.json" -f ($bno -replace '[\\/:*?""<>|]', '-'), $id)), (ToJson $po)) }   # ค่าปริ้นของงานไฟล์ (ปริ้นซ้ำหลังปิดเปิดโปรแกรมยังใช้ค่าเดิม)
    $n = 0; foreach ($u in @($urls)) { if ($u) { $n++; [IO.File]::WriteAllBytes((Join-Path $d ("{0}_{1}_{2}.jpg" -f ($bno -replace '[\\/:*?""<>|]', '-'), $id, $n)), [Convert]::FromBase64String(([string]$u -split ',', 2)[1])) } } } catch {}
}
# ค้นรูปเก่าเฉพาะโฟลเดอร์ 10 วันล่าสุด (เดิมค้นทุกโฟลเดอร์ ยิ่งใช้นานยิ่งช้า → คลิกรายการแล้วค้าง)
function Hist-Dirs { if (-not (Test-Path $HIST_DIR)) { return @() }; return @(Get-ChildItem -Path $HIST_DIR -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^\d{4}-\d\d-\d\d$' } | Sort-Object Name -Descending | Select-Object -First 10 | ForEach-Object { $_.FullName }) }
function Load-Po([string]$id) { $pf = @(foreach ($hd in @(Hist-Dirs)) { Get-ChildItem -Path $hd -Filter "*_$($id)_po.json" -ErrorAction SilentlyContinue }) | Select-Object -First 1; $pf = @($pf | Where-Object { $_ }); if (-not $pf.Count) { return $null }; try { return $JSON.DeserializeObject([IO.File]::ReadAllText($pf[0].FullName)) } catch { return $null } }
function Load-Local([string]$id) {
  $fs = @(); foreach ($hd in @(Hist-Dirs)) { $fs = @(Get-ChildItem -Path $hd -Filter "*_$($id)_*.jpg" -ErrorAction SilentlyContinue | Sort-Object Name); if ($fs.Count) { break } }
  return @($fs | ForEach-Object { $b = [IO.File]::ReadAllBytes($_.FullName); [Drawing.Image]::FromStream((New-Object IO.MemoryStream(, $b))) })
}

# ---------- หน้าจอหลัก ----------
if (-not $S.sid) { $S.sid = [guid]::NewGuid().ToString('N').Substring(0, 12); $S.name = $env:COMPUTERNAME; $S.pri = 1; Save-Cfg }
foreach ($k in @{ pct = 97.0; orient = 'P'; scale = 'A6' }.GetEnumerator()) { if ($null -eq $S[$k.Key]) { $S[$k.Key] = $k.Value } }
if (-not $S.def18) { $S.pct = 97.0; $S.scale = 'A6'; $S.def18 = $true; Save-Cfg }   # v1.8: ค่าเริ่มต้นใหม่ A6 + ย่อ 97% (ปรับให้ครั้งเดียว)
$SK = @('fit', 'A6', 'A5', 'A4'); $SZ = @{ A6 = @(413.4, 582.7); A5 = @(582.7, 826.8); A4 = @(826.8, 1169.3) }   # ขนาดแผ่น (1/100 นิ้ว) แนวตั้ง
$F = New-Object Windows.Forms.Form; $F.Text = "JMBill เครื่องปริ้นกลาง $VER"; $F.Width = 1100; $F.Height = 810; $F.Icon = $ICON; $F.StartPosition = 'CenterScreen'
$F.Font = New-Object Drawing.Font('Tahoma', 10); $F.BackColor = [Drawing.Color]::White
$hdr = New-Object Windows.Forms.Label; $hdr.Text = '  🖨 เครื่องปริ้นกลาง JMBill'; $hdr.Dock = 'Top'; $hdr.Height = 44; $hdr.BackColor = [Drawing.Color]::FromArgb(234, 88, 12); $hdr.ForeColor = [Drawing.Color]::White; $hdr.Font = New-Object Drawing.Font('Tahoma', 14, [Drawing.FontStyle]::Bold); $hdr.TextAlign = 'MiddleLeft'
$big = New-Object Windows.Forms.Label; $big.SetBounds(14, 54, 676, 56); $big.Font = New-Object Drawing.Font('Tahoma', 15, [Drawing.FontStyle]::Bold); $big.TextAlign = 'MiddleCenter'; $big.BorderStyle = 'FixedSingle'; $big.Text = 'กำลังเริ่ม…'; $big.Anchor = 'Top,Left'
$on = New-Object Windows.Forms.Label; $on.SetBounds(14, 114, 470, 20); $on.ForeColor = [Drawing.Color]::Gray; $on.Text = 'กำลังเชื่อมต่อ…'

$gb = New-Object Windows.Forms.GroupBox; $gb.Text = 'ตั้งค่าการปริ้น (ใช้กับทุกงาน)'; $gb.SetBounds(14, 138, 676, 308); $gb.Anchor = 'Top,Left'
function L($t, $x, $y, $w) { $l = New-Object Windows.Forms.Label; $l.Text = $t; $l.SetBounds($x, $y + 3, $w, 22); $gb.Controls.Add($l) }
function CB($x, $y, $w) { $c = New-Object Windows.Forms.ComboBox; $c.DropDownStyle = 'DropDownList'; $c.SetBounds($x, $y, $w, 24); $gb.Controls.Add($c); return $c }
# v2.0: เลือกได้หลายเครื่องปริ้น ติ๊กเครื่องที่ใช้ โปรแกรมกระจายงานเอง
$lPr = New-Object Windows.Forms.Label; $lPr.Text = 'เครื่องปริ้นที่ใช้'; $lPr.SetBounds(12, 24, 150, 22); $lPr.Font = New-Object Drawing.Font('Tahoma', 10, [Drawing.FontStyle]::Bold); $gb.Controls.Add($lPr)
$btF = New-Object Windows.Forms.Button; $btF.Text = '↻ ค้นหาเครื่องใหม่'; $btF.SetBounds(500, 18, 160, 28); $gb.Controls.Add($btF)
$lUp = New-Object Windows.Forms.Label; $lUp.Text = 'ลำดับ'; $lUp.SetBounds(310, 24, 50, 22); $lUp.TextAlign = 'MiddleRight'; $gb.Controls.Add($lUp)
$btPU = New-Object Windows.Forms.Button; $btPU.Text = '▲'; $btPU.SetBounds(362, 18, 40, 28); $gb.Controls.Add($btPU)
$btPD = New-Object Windows.Forms.Button; $btPD.Text = '▼'; $btPD.SetBounds(406, 18, 40, 28); $gb.Controls.Add($btPD)
$lvP = New-Object Windows.Forms.ListView; $lvP.View = 'Details'; $lvP.CheckBoxes = $true; $lvP.FullRowSelect = $true; $lvP.MultiSelect = $false; $lvP.HeaderStyle = 'Nonclickable'; $lvP.SetBounds(12, 50, 648, 100); $gb.Controls.Add($lvP)
foreach ($c in @(@('เครื่องปริ้น', 330), @('ลำดับ', 50), @('สถานะ', 130), @('งานในคิว', 110))) { [void]$lvP.Columns.Add($c[0], $c[1]) }
L 'วิธีแบ่งงาน' 12 156 100
$rbB = New-Object Windows.Forms.RadioButton; $rbB.Text = 'ทีละบิล (บิลเดียวออกเครื่องเดียว ส่งเครื่องที่คิวน้อยสุด)'; $rbB.SetBounds(114, 156, 546, 22); $gb.Controls.Add($rbB)
$rbG = New-Object Windows.Forms.RadioButton; $rbG.Text = 'ทีละแผ่น (แผ่นของบิลเดียวกระจายหลายเครื่อง เร็วสุด แต่แผ่นแยกกันอยู่)'; $rbG.SetBounds(114, 180, 546, 22); $gb.Controls.Add($rbG)
if ($S.split -eq 'page') { $rbG.Checked = $true } else { $rbB.Checked = $true }
L 'กระดาษ' 12 208 90; $cbZ = CB 104 208 200
L 'แนว' 320 208 40; $cbO = CB 362 208 110; [void]$cbO.Items.AddRange(@('แนวตั้ง', 'แนวนอน')); $cbO.SelectedIndex = [int]($S.orient -eq 'L')
$chC = New-Object Windows.Forms.CheckBox; $chC.Text = 'สี'; $chC.SetBounds(490, 209, 60, 24); $chC.Checked = [bool]$S.color; $gb.Controls.Add($chC)
L 'คุณภาพ' 12 240 90; $cbQ = CB 104 240 200
$QK = @('Draft', 'Low', 'Medium', 'High'); [void]$cbQ.Items.AddRange(@('ร่าง (เร็ว ประหยัดหมึก)', 'ต่ำ', 'ปกติ', 'สูง')); $cbQ.SelectedIndex = [Math]::Max(0, [Array]::IndexOf($QK, [string]$S.quality))
L 'ขนาด' 320 240 40; $cbS = CB 362 240 180; [void]$cbS.Items.AddRange(@('ปรับเต็มกระดาษ', 'A6 (105×148 มม.)', 'A5 (148×210 มม.)', 'A4 (210×297 มม.)')); $cbS.SelectedIndex = [Math]::Max(0, [Array]::IndexOf($SK, $(if ($S.scale -eq 'real') { 'A6' } else { [string]$S.scale })))
L 'ย่อขนาด (%)' 12 272 100; L 'ย่อเข้าหากึ่งกลางแผ่น' 192 272 165; $nuM = New-Object Windows.Forms.NumericUpDown; $nuM.SetBounds(114, 272, 74, 24); $nuM.DecimalPlaces = 1; $nuM.Increment = 0.1; $nuM.Minimum = 50; $nuM.Maximum = 100; $nuM.Value = [decimal][Math]::Min(100, [Math]::Max(50, [double]$S.pct)); $gb.Controls.Add($nuM)
$btV = New-Object Windows.Forms.Button; $btV.Text = '👁 ดูตัวอย่าง'; $btV.SetBounds(362, 268, 120, 30); $gb.Controls.Add($btV)
$btT = New-Object Windows.Forms.Button; $btT.Text = '🖨 ปริ้นทดสอบทุกเครื่อง'; $btT.SetBounds(488, 268, 172, 30); $gb.Controls.Add($btT)

# หลายเครื่องได้: งานไปเครื่องลำดับ 1 ก่อน ถ้าไม่ว่าง/ปิดอยู่ เครื่องลำดับถัดไปรับแทน (ไม่ติดคิว)
$lN = New-Object Windows.Forms.Label; $lN.Text = 'ชื่อเครื่องนี้'; $lN.SetBounds(16, 457, 85, 22)
$txN = New-Object Windows.Forms.TextBox; $txN.SetBounds(102, 454, 150, 24); $txN.Text = [string]$S.name
$lP = New-Object Windows.Forms.Label; $lP.Text = 'ลำดับ'; $lP.SetBounds(262, 457, 44, 22)
$nuP = New-Object Windows.Forms.NumericUpDown; $nuP.SetBounds(306, 454, 50, 24); $nuP.Minimum = 1; $nuP.Maximum = 9; $nuP.Value = [decimal][Math]::Max(1, [Math]::Min(9, [int]$S.pri))
$lSt = New-Object Windows.Forms.Label; $lSt.SetBounds(366, 457, 324, 22); $lSt.ForeColor = [Drawing.Color]::DimGray; $lSt.Text = 'เครื่องที่เปิดอยู่: -'
$tipP = New-Object Windows.Forms.ToolTip; $tipP.SetToolTip($nuP, 'งานไปเครื่องลำดับ 1 ก่อน ถ้าเครื่องนั้นกำลังปริ้นหรือปิดอยู่ เครื่องลำดับถัดไปรับแทน')
$txN.add_Leave({ $S.name = $txN.Text.Trim(); if (-not $S.name) { $S.name = $env:COMPUTERNAME; $txN.Text = $S.name }; Save-Cfg }); $nuP.add_ValueChanged({ $S.pri = [int]$nuP.Value; Save-Cfg })
$chA = New-Object Windows.Forms.CheckBox; $chA.Text = 'ปริ้นอัตโนมัติ'; $chA.SetBounds(16, 490, 140, 24); $chA.Checked = [bool]$S.auto
$btR = New-Object Windows.Forms.Button; $btR.Text = '↻ ปริ้นซ้ำ'; $btR.SetBounds(160, 486, 110, 30); $btR.Enabled = $false
$cnt = New-Object Windows.Forms.Label; $cnt.SetBounds(490, 114, 200, 20); $cnt.TextAlign = 'MiddleRight'; $cnt.Text = 'ปริ้นแล้ว 0 งาน'; $cnt.Anchor = 'Top,Left'
$lv = New-Object Windows.Forms.ListView; $lv.View = 'Details'; $lv.FullRowSelect = $true; $lv.HideSelection = $false; $lv.ShowItemToolTips = $true; $lv.MultiSelect = $false; $lv.SetBounds(14, 522, 676, 216); $lv.Anchor = 'Top,Left,Bottom'
foreach ($c in @(@('กดส่ง', 70), @('เลขบิล', 115), @('แผ่น', 110), @('ผู้ส่ง', 50), @('ถึงเครื่องกลาง', 85), @('สั่งปริ้น', 65), @('รวม', 55), @('สถานะ', 80), @('เครื่องปริ้น', 150), @('รับทาง', 80))) { [void]$lv.Columns.Add($c[0], $c[1]) }
$tip = New-Object Windows.Forms.Label; $tip.Dock = 'Bottom'; $tip.Height = 20; $tip.ForeColor = [Drawing.Color]::Gray; $tip.Text = '  เวลานับจากมือถือกดส่ง (วินาที) · ถึงเครื่องกลาง = โปรแกรมได้รับงาน · สั่งปริ้น = ส่งเข้าเครื่องปริ้นแล้ว'
# ตัวอย่างด้านขวา: คลิกรายการในตาราง = แสดงบิลนั้น (ดับเบิลคลิก = เปิดใหญ่)
$pvl = New-Object Windows.Forms.Label; $pvl.SetBounds(704, 54, 350, 22); $pvl.Font = New-Object Drawing.Font('Tahoma', 10, [Drawing.FontStyle]::Bold); $pvl.Text = 'ตัวอย่าง: แผ่นทดสอบ'; $pvl.Anchor = 'Top,Left,Right'
$pv = New-Object Windows.Forms.PrintPreviewControl; $pv.SetBounds(704, 78, 350, 660); $pv.AutoZoom = $true; $pv.Anchor = 'Top,Left,Right,Bottom'; $pv.BackColor = [Drawing.Color]::FromArgb(229, 231, 235)
$btPv = New-Object Windows.Forms.Button; $btPv.Text = '👁 ดูตัวอย่าง'; $btPv.Font = New-Object Drawing.Font('Tahoma', 11, [Drawing.FontStyle]::Bold); $btPv.SetBounds(20, 20, 170, 40); $btPv.BackColor = [Drawing.Color]::White; $btPv.Visible = $false; $pv.Controls.Add($btPv)
$script:pvOn = 
$F.Controls.AddRange(@($big, $on, $gb, $lN, $txN, $lP, $nuP, $lSt, $chA, $btR, $cnt, $lv, $pvl, $pv, $tip, $hdr))

# ไอคอนข้างนาฬิกา: ย่อหน้าต่างแล้วยังทำงานต่อ
$btX = New-Object Windows.Forms.Button; $btX.Text = '⛔ ยกเลิกงาน'; $btX.SetBounds(276, 486, 120, 30); $btX.Enabled = $false
$btU = New-Object Windows.Forms.Button; $btU.Text = '✕ ไม่เลือก'; $btU.SetBounds(402, 486, 110, 30); $btU.Enabled = $false
$btO = New-Object Windows.Forms.Button; $btO.Text = '📂 ไฟล์ที่ปริ้น'; $btO.SetBounds(560, 486, 130, 30)
$F.Controls.AddRange(@($btX, $btU, $btO))
# หัวโปรแกรมด้านขวา: ติ๊กซ่อนข้างนาฬิกา + อัปเดตเวอร์ชันใหม่
$chH = New-Object Windows.Forms.CheckBox; $chH.Text = 'ย่อแล้วซ่อนข้างนาฬิกา'; $chH.SetBounds(560, 12, 190, 22); $chH.Anchor = 'Top,Right'; $chH.ForeColor = [Drawing.Color]::White; $chH.BackColor = [Drawing.Color]::Transparent; $chH.Font = New-Object Drawing.Font('Tahoma', 9.5); $chH.Checked = [bool]$S.hide
$chH.add_CheckedChanged({ $S.hide = $chH.Checked; Save-Cfg })
$lkD = New-Object Windows.Forms.LinkLabel; $lkD.Text = 'ดาวน์โหลดโปรแกรม'; $lkD.SetBounds(756, 14, 130, 20); $lkD.Anchor = 'Top,Right'; $lkD.LinkColor = [Drawing.Color]::White; $lkD.ActiveLinkColor = [Drawing.Color]::Yellow; $lkD.BackColor = [Drawing.Color]::Transparent; $lkD.Font = New-Object Drawing.Font('Tahoma', 9.5, [Drawing.FontStyle]::Underline)
$btUp = New-Object Windows.Forms.Button; $btUp.SetBounds(892, 8, 180, 30); $btUp.Anchor = 'Top,Right'; $btUp.BackColor = [Drawing.Color]::FromArgb(254, 240, 138); $btUp.Font = New-Object Drawing.Font('Tahoma', 9.5, [Drawing.FontStyle]::Bold); $btUp.Text = "✓ ล่าสุดแล้ว ($VER)"; $btUp.Enabled = $false
# เปิดเองตอนเปิดคอม: ทางลัดในโฟลเดอร์ Startup ของ Windows (ครั้งแรกเปิดให้เลย · เอาติ๊กออก = ลบทางลัด)
$BOOT_LNK = Join-Path ([Environment]::GetFolderPath('Startup')) 'JMBill เครื่องปริ้นกลาง.lnk'
function Set-Boot([bool]$on) {
  try {
    if ($on) { $sc = (New-Object -ComObject WScript.Shell).CreateShortcut($BOOT_LNK); $sc.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'; $sc.Arguments = '"' + (Join-Path $PSScriptRoot 'JMBill-Print.vbs') + '"'; $sc.WorkingDirectory = $PSScriptRoot; $sc.Description = 'JMBill เครื่องปริ้นกลาง'; $sc.Save() }
    elseif (Test-Path -LiteralPath $BOOT_LNK) { Remove-Item -LiteralPath $BOOT_LNK -Force }
    $S.boot = [int]$on; Save-Cfg
  } catch { [Windows.Forms.MessageBox]::Show("ตั้งเปิดเองตอนเปิดคอมไม่ได้: $($_.Exception.Message)", 'JMBill') | Out-Null }
}
if ($null -eq $S.boot -or $S.boot) { Set-Boot $true }   # ครั้งแรก/ติ๊กไว้: สร้างใหม่ทุกครั้งที่เปิด (เผื่อย้ายโฟลเดอร์)
$chB = New-Object Windows.Forms.CheckBox; $chB.Text = 'เปิดเองตอนเปิดคอม'; $chB.SetBounds(390, 12, 165, 22); $chB.Anchor = 'Top,Right'; $chB.ForeColor = [Drawing.Color]::White; $chB.BackColor = [Drawing.Color]::Transparent; $chB.Font = New-Object Drawing.Font('Tahoma', 9.5); $chB.Checked = (Test-Path -LiteralPath $BOOT_LNK)
$chB.add_CheckedChanged({ Set-Boot $chB.Checked })
$hdr.Controls.AddRange(@($chB, $chH, $lkD, $btUp))
$RAW = 'https://raw.githubusercontent.com/g70evolution/JMBill/main/station/'; $script:newVer = ''
function Ver-Num([string]$v) { try { return [version](($v -replace '^v', '') + '.0') } catch { return [version]'0.0' } }
function Check-Update {   # อ่านเลขเวอร์ชันล่าสุดจากไฟล์ใน GitHub (ไม่ค้างหน้าจอ)
  $wcU = New-Object Net.WebClient; $wcU.Encoding = [Text.Encoding]::UTF8
  $wcU.add_DownloadStringCompleted({ param($src, $ev)
    try { $src.Dispose() } catch {}
    if ($ev.Error) { return }
    if ($ev.Result -match "\`$VER = '([^']+)'") { $nv = $Matches[1]
      if ((Ver-Num $nv) -gt (Ver-Num $VER)) { $script:newVer = $nv; $btUp.Text = "⬆ อัปเดตเป็น $nv"; $btUp.Enabled = $true; $tray.ShowBalloonTip(4000, 'JMBill', "มีโปรแกรมเวอร์ชันใหม่ $nv กดปุ่มอัปเดตที่หัวโปรแกรม", 'Info') }
      else { $btUp.Text = "✓ ล่าสุดแล้ว ($VER)"; $btUp.Enabled = $false } }
  })
  $wcU.DownloadStringAsync([Uri]($RAW + 'JMBill-Print.ps1?t=' + [DateTimeOffset]::Now.ToUnixTimeSeconds()))
}
$lkD.add_LinkClicked({ $v = $(if ($script:newVer) { $script:newVer } else { $VER }); Start-Process ($RAW + "JMBill-Print-$v.zip") })
$btUp.add_Click({   # โหลดไฟล์ใหม่ทับในโฟลเดอร์เดิม แล้วเปิดโปรแกรมใหม่เอง
  if ($script:busy) { [Windows.Forms.MessageBox]::Show('กำลังปริ้นอยู่ รอสักครู่แล้วกดอีกครั้ง', 'JMBill') | Out-Null; return }
  if ([Windows.Forms.MessageBox]::Show("อัปเดตเป็น $($script:newVer) แล้วเปิดโปรแกรมใหม่?", 'JMBill', 'YesNo') -ne 'Yes') { return }
  try {
    $tm.Stop(); $btUp.Text = 'กำลังโหลด…'; $btUp.Enabled = $false; [Windows.Forms.Application]::DoEvents()
    $wcD = New-Object Net.WebClient; $t = [DateTimeOffset]::Now.ToUnixTimeSeconds()
    $fs = @('JMBill-Print.ps1', 'JMBill-Print.vbs', 'JMBill-Print.bat', 'JMBill-Print-debug.bat')
    foreach ($fn in $fs) { $wcD.DownloadFile($RAW + $fn + '?t=' + $t, (Join-Path $PSScriptRoot ($fn + '.new'))) }
    foreach ($fn in $fs) { Move-Item -Force (Join-Path $PSScriptRoot ($fn + '.new')) (Join-Path $PSScriptRoot $fn) }
    $tray.Visible = $false; $mtx.ReleaseMutex(); $mtx.Dispose()
    Start-Process wscript.exe ('"' + (Join-Path $PSScriptRoot 'JMBill-Print.vbs') + '"')
    [Environment]::Exit(0)
  } catch { $btUp.Text = "⬆ อัปเดตเป็น $($script:newVer)"; $btUp.Enabled = $true; $tm.Start(); & $errBox "อัปเดตไม่ได้: $($_.Exception.Message)" }
})
$tmU = New-Object Windows.Forms.Timer; $tmU.Interval = 1800000; $tmU.add_Tick({ Check-Update })   # เช็กทุก 30 นาที
$btU.add_Click({ $lv.SelectedItems.Clear() })
$btO.add_Click({ if (-not (Test-Path $HIST_DIR)) { New-Item -ItemType Directory -Path $HIST_DIR | Out-Null }; Start-Process explorer.exe $HIST_DIR })
$tray = New-Object Windows.Forms.NotifyIcon; $tray.Icon = $ICON; $tray.Text = 'JMBill เครื่องปริ้นกลาง'; $tray.Visible = $true
$tray.add_DoubleClick({ $F.Show(); $F.WindowState = 'Normal'; $F.Activate() })
$F.add_Resize({ if ($F.WindowState -eq 'Minimized' -and $S.hide) { $F.Hide(); $tray.ShowBalloonTip(2000, 'JMBill', 'ยังทำงานอยู่ ดับเบิลคลิกไอคอนข้างนาฬิกาเพื่อเปิด', 'Info') } })
$F.add_FormClosing({ param($src, $e) if ([Windows.Forms.MessageBox]::Show('ปิดเครื่องปริ้นกลาง? มือถือจะส่งปริ้นไม่ได้จนกว่าจะเปิดใหม่', 'JMBill', 'YesNo') -ne 'Yes') { $e.Cancel = $true } else { $tray.Visible = $false } })

# ---------- เครื่องปริ้น / กระดาษ ----------
# รายชื่อเครื่องที่ติ๊ก (ย้ายค่าจาก v1.9 ที่มีเครื่อง 1/2 ให้ครั้งเดียว)
if ($null -eq $S.printers) {
  $all = @([Drawing.Printing.PrinterSettings]::InstalledPrinters); $bro = @($all | Where-Object { $_ -match 'Brother' })
  $p1 = if ($S.printer -and $all -contains $S.printer) { $S.printer } elseif ($bro.Count) { $bro[0] } else { (New-Object Drawing.Printing.PrinterSettings).PrinterName }
  $S.printers = [string[]]@(@($p1, $S.printer2) | Where-Object { $_ } | Select-Object -Unique); Save-Cfg   # ต้องเป็น string ล้วน (ตัวแปลง JSON อ่านค่าห่อของ PowerShell ไม่ได้)
}
function Prn-List { return @(@($S.printers) | Where-Object { $_ } | ForEach-Object { [string]$_ } | Select-Object -Unique) }   # กันชื่อซ้ำ
$script:lps = $null; try { Add-Type -AssemblyName System.Printing; $script:lps = New-Object System.Printing.LocalPrintServer } catch {}
$script:qSlow = @{}
function Q-Info([string]$n) {   # สถานะคิวของเครื่องปริ้น (Windows spooler) อ่านไม่ได้ = ถือว่าว่าง
  $r = @{ n = 0; st = 'ว่าง' }
  # เครื่องที่ตอบช้า (ออฟไลน์/เครื่องในเครือข่าย) ถามแล้วหน้าจอค้างหลายวิ → พักถาม 2 นาที
  if ($script:qSlow.ContainsKey($n) -and [Math]::Abs([Environment]::TickCount - $script:qSlow[$n]) -lt 120000) { return @{ n = 0; st = 'ไม่ตอบ (ช้า)' } }
  $t0 = [Environment]::TickCount
  try {
    $q = $script:lps.GetPrintQueue($n); $q.Refresh(); $r.n = [int]$q.NumberOfJobs
    if ($q.IsOffline -or $q.IsNotAvailable) { $r.st = 'ออฟไลน์' } elseif ($q.IsInError -or $q.IsPaperJammed -or $q.IsOutOfPaper -or $q.IsPaperProblem) { $r.st = 'มีปัญหา' } elseif ($q.IsPrinting -or $r.n -gt 0) { $r.st = 'กำลังปริ้น' }
    $q.Dispose()
  } catch { $r.st = '-' }
  if ([Math]::Abs([Environment]::TickCount - $t0) -gt 1500) { $script:qSlow[$n] = [Environment]::TickCount; PLog "เครื่องปริ้น $n ตอบสถานะช้า $([Math]::Abs([Environment]::TickCount - $t0)) ms พักถาม 2 นาที" } else { $script:qSlow.Remove($n) }
  return $r
}
function Refresh-Prn {
  foreach ($it in $lvP.Items) {
    $rk = [array]::IndexOf([string[]]@(Prn-List), [string]$it.Text); $it.SubItems[1].Text = $(if ($rk -ge 0) { [string]($rk + 1) } else { '' })
    if (-not $it.Checked) { $it.SubItems[2].Text = 'ไม่ใช้'; $it.SubItems[3].Text = '-'; $it.ForeColor = [Drawing.Color]::Gray; $it.SubItems[2].ForeColor = [Drawing.Color]::Gray; continue }
    $qi = Q-Info $it.Text; $it.ForeColor = [Drawing.Color]::Black; $it.SubItems[2].Text = $qi.st; $it.SubItems[3].Text = "$($qi.n) งาน"
    $it.SubItems[2].ForeColor = switch ($qi.st) { 'ว่าง' { [Drawing.Color]::SeaGreen } 'กำลังปริ้น' { [Drawing.Color]::DarkOrange } '-' { [Drawing.Color]::Gray } default { [Drawing.Color]::Crimson } }
  }
}
$script:loadP = $false
function Load-Printers {
  $script:loadP = $true; $lvP.Items.Clear()
  $inst = @([Drawing.Printing.PrinterSettings]::InstalledPrinters | ForEach-Object { [string]$_ }); $pl = @(Prn-List)
  $S.printers = [string[]]@($pl | Where-Object { $inst -contains $_ })   # เครื่องที่ถอดออกไปแล้ว ตัดออกจากลำดับ
  $ord = @(@(@($S.printers) + @($inst | Where-Object { @($S.printers) -notcontains $_ })) | Select-Object -Unique)   # ที่ติ๊กไว้อยู่บนสุดตามลำดับ 1 2 3
  foreach ($p in $ord) { if (-not $p) { continue }; $it = New-Object Windows.Forms.ListViewItem([string]$p); $it.UseItemStyleForSubItems = $false; [void]$it.SubItems.Add(''); [void]$it.SubItems.Add(''); [void]$it.SubItems.Add(''); $it.Checked = @($S.printers) -contains [string]$p; [void]$lvP.Items.Add($it) }
  $script:loadP = $false; Refresh-Prn
}
function Fill-Papers {
  $pl = @(Prn-List); if (-not $pl.Count) { return }
  $cbZ.Items.Clear(); $ps = New-Object Drawing.Printing.PrinterSettings; $ps.PrinterName = [string]$pl[0]
  $sel = -1; $i = 0
  foreach ($z in $ps.PaperSizes) { [void]$cbZ.Items.Add($z.PaperName); if ($sel -lt 0 -and ($z.PaperName -eq $S.paper -or $z.PaperName -match '^A6\b')) { $sel = $i }; $i++ }
  if ($sel -lt 0) { $sel = 0 }; if ($cbZ.Items.Count) { $cbZ.SelectedIndex = $sel }
}
Load-Printers; Fill-Papers
$save = { if ($cbZ.SelectedItem) { $S.paper = [string]$cbZ.SelectedItem }; $S.color = $chC.Checked; $S.quality = $QK[$cbQ.SelectedIndex]; $S.auto = $chA.Checked; $S.split = $(if ($rbG.Checked) { 'page' } else { 'bill' })
  $S.orient = @('P', 'L')[$cbO.SelectedIndex]; $S.scale = $SK[$cbS.SelectedIndex]; $S.pct = [double]$nuM.Value; Save-Cfg; Set-Idle; if (Get-Command Show-Inline -ErrorAction SilentlyContinue) { Show-Inline } }
$lvP.add_ItemChecked({ if ($script:loadP) { return }; $onP = @($lvP.Items | Where-Object { $_.Checked } | ForEach-Object { [string]$_.Text } | Select-Object -Unique); $old = @(Prn-List); $new = [string[]]@(@($old | Where-Object { $onP -contains $_ }) + @($onP | Where-Object { $old -notcontains $_ })); if (($new -join '|') -eq ($old -join '|')) { return }; $S.printers = $new; Save-Cfg; Refresh-Prn; Fill-Papers; & $save })   # ติ๊กเพิ่ม = ต่อท้ายลำดับ (เรียงแถวใหม่ตอนกด ▲▼/ค้นหาเครื่องใหม่/เปิดโปรแกรม)
function Sel-Prn([string]$n) { foreach ($it in $lvP.Items) { if ([string]$it.Text -eq $n) { $it.Selected = $true; $it.EnsureVisible() } } }
function Move-Prn([int]$d) {   # เลื่อนลำดับเครื่องที่เลือก (ต้องติ๊กไว้ก่อน)
  if (-not $lvP.SelectedItems.Count) { [Windows.Forms.MessageBox]::Show('คลิกเลือกเครื่องปริ้นที่ติ๊กไว้ก่อน แล้วกด ▲ ▼ เพื่อเลื่อนลำดับ', 'JMBill') | Out-Null; return }
  $n = [string]$lvP.SelectedItems[0].Text; $pl = [Collections.ArrayList]@(Prn-List); $i = $pl.IndexOf($n); $k = $i + $d
  if ($i -lt 0 -or $k -lt 0 -or $k -ge $pl.Count) { return }
  $pl.RemoveAt($i); $pl.Insert($k, $n); $S.printers = [string[]]@($pl); Save-Cfg; Load-Printers; Sel-Prn $n; Fill-Papers
}
$btPU.add_Click({ Move-Prn -1 }); $btPD.add_Click({ Move-Prn 1 })
$btF.add_Click({ Load-Printers; Fill-Papers })
foreach ($c in @($cbZ, $cbQ, $cbO, $cbS)) { $c.add_SelectedIndexChanged($save) }; $chC.add_CheckedChanged($save); $chA.add_CheckedChanged($save); $nuM.add_ValueChanged($save); $rbG.add_CheckedChanged($save)

# ---------- เอกสารปริ้น (ทุกแผ่นใช้ค่าตั้งเดียวกัน) ----------
# $po = ค่าปริ้นจากเมนูปริ้นไฟล์ในแอป (z กระดาษ, m ประเภทกระดาษ, q คุณภาพ, c สี, or แนว P/L/auto, fit fit/100, dpi) → ใช้แทนค่าตั้งของบิล
function New-Doc($imgs, [string]$name, [string]$prn, $po) {
  if (-not $prn) { $prn = [string]@(Prn-List)[0] }
  if (-not $prn) { throw 'ยังไม่ได้ติ๊กเครื่องปริ้นที่ใช้' }
  $doc = New-Object Drawing.Printing.PrintDocument; $doc.DocumentName = $name
  $doc.PrinterSettings.PrinterName = $prn
  if (-not $doc.PrinterSettings.IsValid) { throw "ไม่พบเครื่องปริ้น $prn" }
  if ($po -and [string]$po['m']) { try { Set-Media $doc $prn ([string]$po['m']) } catch { PLog "ตั้งประเภทกระดาษ $($po['m']) ไม่ได้: $($_.Exception.Message)" } }   # ต้องทำก่อนตั้งค่าอื่น (ตั้งทั้งชุดจากไดรเวอร์)
  $doc.PrinterSettings.Copies = 1; $doc.PrinterSettings.Collate = $false   # บางไดรเวอร์ (Epson) จำจำนวนชุดค้างไว้ → บังคับ 1 ชุด
  $pg = $doc.DefaultPageSettings
  if ($po) {
    foreach ($z in $doc.PrinterSettings.PaperSizes) { if ($z.PaperName -eq [string]$po['z']) { $pg.PaperSize = $z; break } }
    $pg.Landscape = ([string]$po['or'] -eq 'L'); if ($doc.PrinterSettings.SupportsColor) { $pg.Color = [bool]$po['c'] }; $pg.Margins = New-Object Drawing.Printing.Margins(0, 0, 0, 0)
    foreach ($r in $doc.PrinterSettings.PrinterResolutions) { if ([string]$r.Kind -eq [string]$po['q']) { $pg.PrinterResolution = $r; break } }
    $doc | Add-Member -NotePropertyName O -NotePropertyValue $po
    if ([string]$po['or'] -eq 'auto') { $doc.add_QueryPageSettings({ param($src, $e) $i = $src.St.i; if ($i -lt $src.St.imgs.Count) { $im = $src.St.imgs[$i]; $e.PageSettings.Landscape = ($im.Width -gt $im.Height) } }) }   # แนวตามไฟล์: หน้ากว้าง = แนวนอน
  }
  if (-not $po) {
  $pz = $null; foreach ($z in $doc.PrinterSettings.PaperSizes) { if ($z.PaperName -eq $S.paper) { $pz = $z; break } }
  if (-not $pz) { foreach ($z in $doc.PrinterSettings.PaperSizes) { if ($z.PaperName -match '^A6\b') { $pz = $z; break } } }   # เครื่องที่ 2 ชื่อกระดาษอาจต่างกัน
  if ($pz) { $pg.PaperSize = $pz }
  $pg.Landscape = ($S.orient -eq 'L'); $pg.Color = [bool]$S.color; $pg.Margins = New-Object Drawing.Printing.Margins(0, 0, 0, 0)
  foreach ($r in $doc.PrinterSettings.PrinterResolutions) { if ([string]$r.Kind -eq $S.quality) { $pg.PrinterResolution = $r; break } }
  }
  $st = @{ i = 0; n = 0; imgs = @($imgs) }
  $doc | Add-Member -NotePropertyName St -NotePropertyValue $st
  $doc.add_BeginPrint({ param($src, $e) if ($src.PrintController.IsPreview) { $src.St.i = 0; return }; $src.St.n++; if ($src.St.n -gt 1) { $e.Cancel = $true; PLog "$($src.DocumentName) $($src.PrinterSettings.PrinterName): เริ่มซ้ำครั้งที่ $($src.St.n) ยกเลิก"; return }; $src.St.i = 0; PLog "$($src.DocumentName) $($src.PrinterSettings.PrinterName): เริ่ม $($src.St.imgs.Count) แผ่น" })   # 1 เอกสาร = ปริ้นรอบเดียว   # ห้ามตั้งชื่อ $s (PowerShell ไม่แยกตัวพิมพ์ จะทับ $S ค่าตั้ง)
  $doc.add_PrintPage({
    param($src, $e)
    if ($src.St.i -ge $src.St.imgs.Count) { $e.HasMorePages = $false; $e.Cancel = $true; PLog "$($src.DocumentName): ขอแผ่นเกิน ยกเลิก"; return }   # กันวนปริ้นซ้ำ
    $im = $src.St.imgs[$src.St.i]
    if ($src.O) {   # งานปริ้นไฟล์: พอดีพื้นที่ปริ้นได้ (ไม่ตัดขอบ) หรือขนาดจริง 100% ตาม dpi ที่แอปแปลง
      $vb = $e.Graphics.VisibleClipBounds; [double]$dp = 0; try { $dp = [double]$src.O['dpi'] } catch {}
      if ([string]$src.O['fit'] -eq '100' -and $dp -gt 0) { [single]$w = $im.Width / $dp * 100; [single]$h = $im.Height / $dp * 100 }
      else { [double]$rt = [Math]::Min($vb.Width / $im.Width, $vb.Height / $im.Height); [single]$w = $im.Width * $rt; [single]$h = $im.Height * $rt }
      $e.Graphics.DrawImage($im, [single]($vb.X + ($vb.Width - $w) / 2), [single]($vb.Y + ($vb.Height - $h) / 2), $w, $h)
      $src.St.i++; $e.HasMorePages = $src.St.i -lt $src.St.imgs.Count; return
    }
    if ($S.orient -eq 'L') { $im = $im.Clone(); $im.RotateFlip([Drawing.RotateFlipType]::Rotate90FlipNone) }   # แนวนอน: หมุนแผ่นบิลให้พอดีกระดาษ
    # ย่อขนาด % = ย่อทั้งแผ่นบิลเข้าหากึ่งกลางกระดาษ (เช่น 99.5 = เหลือ 99.5% ของขนาดเดิม)
    [single]$k = [double]$S.pct / 100
    $dim = $SZ[[string]$S.scale]; if ($S.scale -eq 'real') { $dim = $SZ['A6'] }
    if ($dim) { [single]$w = $dim[[int]($S.orient -eq 'L')] * $k; [single]$h = $dim[1 - [int]($S.orient -eq 'L')] * $k }
    else { [single]$w = $e.PageBounds.Width * $k; [single]$h = $e.PageBounds.Height * $k }
    [single]$x = ($e.PageBounds.Width - $w) / 2 - $e.PageSettings.HardMarginX; [single]$y = ($e.PageBounds.Height - $h) / 2 - $e.PageSettings.HardMarginY
    if ($src.PrintController.IsPreview) { $x += $e.PageSettings.HardMarginX; $y += $e.PageSettings.HardMarginY }
    $e.Graphics.DrawImage($im, $x, $y, $w, $h)
    $src.St.i++; $e.HasMorePages = $src.St.i -lt $src.St.imgs.Count
  })
  return $doc
}
# ประเภทกระดาษ (ธรรมดา/ภาพมัน ฯลฯ): ตั้งผ่าน PrintTicket ของ Windows แล้วแปลงเป็นค่าไดรเวอร์ (DEVMODE)
function Set-Media($doc, [string]$prn, [string]$mt) {
  Add-Type -AssemblyName System.Printing, ReachFramework
  $cv = New-Object System.Printing.Interop.PrintTicketConverter($prn, 1)
  try {
    $pt = New-Object System.Printing.PrintTicket; $pt.PageMediaType = [System.Printing.PageMediaType]$mt
    $dm = $cv.ConvertPrintTicketToDevMode($pt, [System.Printing.Interop.BaseDevModeType]::UserDefault)
    $hg = [Runtime.InteropServices.Marshal]::AllocHGlobal($dm.Length); [Runtime.InteropServices.Marshal]::Copy($dm, 0, $hg, $dm.Length)
    try { $doc.PrinterSettings.SetHdevmode($hg); $doc.DefaultPageSettings.SetHdevmode($hg) } finally { [Runtime.InteropServices.Marshal]::FreeHGlobal($hg) }
  } finally { $cv.Dispose() }
}
# รายชื่อเครื่องปริ้นที่ติ๊ก + กระดาษ/ประเภทกระดาษ/สีที่ไดรเวอร์รองรับ → ส่งให้แอปแสดงในเมนูปริ้นไฟล์ (อ่านใหม่ทุก 10 นาที หรือเมื่อเปลี่ยนเครื่อง)
$script:caps = @(); $script:capsKey = ''; $script:capsAt = 0; $script:capsSent = 0
function Get-Caps {
  $key = (@(Prn-List) -join '|'); if ($key -eq $script:capsKey -and [Math]::Abs([Environment]::TickCount - $script:capsAt) -lt 3600000) { return }   # อ่านความสามารถเครื่องปริ้นช้ามาก (หลายวิ) อ่านใหม่ชั่วโมงละครั้ง/เมื่อเปลี่ยนเครื่อง
  $qs = @{}; try { Add-Type -AssemblyName System.Printing, ReachFramework -ErrorAction Stop; $lps = New-Object System.Printing.LocalPrintServer; foreach ($q in $lps.GetPrintQueues(@([System.Printing.EnumeratedPrintQueueTypes]::Local, [System.Printing.EnumeratedPrintQueueTypes]::Connections))) { $qs[[string]$q.FullName] = $q } } catch {}
  $out = @()
  foreach ($pn in @(Prn-List)) {
    $ps = New-Object Drawing.Printing.PrinterSettings; $ps.PrinterName = $pn; if (-not $ps.IsValid) { continue }
    $zz = [string[]]@($ps.PaperSizes | ForEach-Object { [string]$_.PaperName } | Select-Object -Unique | Select-Object -First 40)
    $mm = [string[]]@(); $q = $qs[$pn]; if ($q) { try { $mm = [string[]]@($q.GetPrintCapabilities().PageMediaTypeCapability | ForEach-Object { [string]$_ } | Where-Object { @('None', 'Unknown', 'AutoSelect') -notcontains $_ }) } catch {} }
    $out += @{ p = [string]$pn; z = $zz; m = $mm; c = [bool]$ps.SupportsColor }
  }
  $script:caps = $out; $script:capsKey = $key; $script:capsAt = [Environment]::TickCount; $script:capsSent = 0
}
function Po($x) { if (-not $x) { return $null }; if ($x -is [string]) { try { return $JSON.DeserializeObject($x) } catch { return $null } }; return $x }   # ค่าปริ้นของงาน (JSON จากแอป)
function Print-File($c) {   # งานจากเมนูปริ้นไฟล์: เครื่องที่เลือกในแอป (ไม่มีในคอมนี้ = เครื่องลำดับ 1) · จำนวนชุดเรียงชุด
  $o = $c.po; $all = @([Drawing.Printing.PrinterSettings]::InstalledPrinters | ForEach-Object { [string]$_ })
  $pn = [string]$o['prn']; if (-not $pn -or $all -notcontains $pn) { $pn = [string]@(Prn-List)[0] }
  [int]$n = 1; try { $n = [Math]::Max(1, [Math]::Min(20, [int]$o['n'])) } catch {}
  $ims = @(); for ($k = 0; $k -lt $n; $k++) { $ims += @($c.imgs) }
  $big.Text = "🖨 กำลังปริ้นไฟล์ $($c.bno) ($($c.imgs.Count) หน้า$(if ($n -gt 1) { " × $n ชุด" }))"; [Windows.Forms.Application]::DoEvents()
  $doc = New-Doc $ims ("JMBill " + $c.bno) $pn $o; $doc.PrintController = New-Object Drawing.Printing.StandardPrintController; try { $doc.Print() } finally { $doc.Dispose() }
  Refresh-Prn; return "$(Short-Prn $pn)$(if ($n -gt 1) { " ×$n ชุด" })"
}
$script:rr = 0
function Short-Prn([string]$n) { return (($n -replace '^\\\\[^\\]+\\', '') -replace '^(Brother|Canon|EPSON|Epson|HP)\s+', '') }
function Print-Images($imgs, [string]$name) {
  # ทีละบิล: ทั้งบิลไปเครื่องที่คิวน้อยสุด · ทีละแผ่น: แผ่นวนแจกทุกเครื่องที่ติ๊ก (เรียงจากคิวน้อยสุด) ส่งเข้าคิวพร้อมกัน
  $pl = @(Prn-List); if (-not $pl.Count) { throw 'ยังไม่ได้ติ๊กเครื่องปริ้นที่ใช้' }
  # ลำดับ 1 ก่อนเสมอถ้าว่าง · ไม่ว่าง → ลำดับ 2 → 3 … · ไม่ว่างทุกเครื่อง → เครื่องที่คิวน้อยสุด (เท่ากันเอาลำดับดีกว่า)
  $ord = @(); for ($i = 0; $i -lt $pl.Count; $i++) { $pn = [string]$pl[$i]; $qi = Q-Info $pn; $ord += [pscustomobject]@{ p = $pn; n = $qi.n; i = $i; bad = [int]($qi.st -in @('ออฟไลน์', 'มีปัญหา')); busy = [int]($qi.st -eq 'กำลังปริ้น' -or $qi.n -gt 0) } }
  $ok2 = @($ord | Where-Object { -not $_.bad }); if ($ok2.Count) { $ord = $ok2 }   # ข้ามเครื่องที่ออฟไลน์/มีปัญหา (ถ้าเสียหมดก็ลองตามเดิม)
  $free = @($ord | Where-Object { -not $_.busy }); $ord = @(@(@($free | Sort-Object i) + @($ord | Where-Object { $_.busy } | Sort-Object n, i)) | ForEach-Object { [string]$_.p })
  $sets = [ordered]@{}
  if ($S.split -eq 'page' -and $ord.Count -gt 1) { for ($i = 0; $i -lt @($imgs).Count; $i++) { $pn = $ord[$i % $ord.Count]; if (-not $sets.Contains($pn)) { $sets[$pn] = @() }; $sets[$pn] += $imgs[$i] } }
  else { $sets[$ord[0]] = @($imgs) }
  $big.Text = "🖨 กำลังปริ้น $($name -replace '^JMBill ', '') ($(@($imgs).Count) แผ่น)$(if ($sets.Count -gt 1) { " · ใช้ $($sets.Count) เครื่อง" })"; [Windows.Forms.Application]::DoEvents()
  $desc = @()
  foreach ($pn in @($sets.Keys)) { $doc = New-Doc $sets[$pn] $name $pn; $doc.PrintController = New-Object Drawing.Printing.StandardPrintController; try { $doc.Print() } finally { $doc.Dispose() }; $desc += "$(Short-Prn $pn)$(if ($sets.Count -gt 1) { ' ×' + @($sets[$pn]).Count })" }
  Refresh-Prn
  return ($desc -join ', ')
}
function To-Image([string]$dataUrl) { $b = [Convert]::FromBase64String(($dataUrl -split ',', 2)[1]); return [Drawing.Image]::FromStream((New-Object IO.MemoryStream(, $b))) }
function Test-Page([string]$prn) {
  $bm = New-Object Drawing.Bitmap(1260, 1776); $g = [Drawing.Graphics]::FromImage($bm); $g.Clear([Drawing.Color]::White)
  $pen = New-Object Drawing.Pen([Drawing.Color]::FromArgb(234, 88, 12), 12); $g.DrawRectangle($pen, 6, 6, 1248, 1764)
  $sf = New-Object Drawing.StringFormat; $sf.Alignment = 'Center'
  $g.DrawString('ทดสอบเครื่องปริ้นกลาง', (New-Object Drawing.Font('Tahoma', 60, [Drawing.FontStyle]::Bold)), [Drawing.Brushes]::Black, (New-Object Drawing.RectangleF(0, 600, 1260, 200)), $sf)
  $g.DrawString("$(if ($prn) { "$prn`n" })กรอบส้ม = ขอบแผ่นบิล`n$($S.paper) · $(@('แนวตั้ง','แนวนอน')[$cbO.SelectedIndex]) · $(if ($S.color) { 'สี' } else { 'ขาวดำ' }) · $($cbQ.SelectedItem)`nย่อ $($S.pct)% · $($cbS.SelectedItem)`n$(Get-Date -Format 'dd/MM/yyyy HH:mm')", (New-Object Drawing.Font('Tahoma', 30)), [Drawing.Brushes]::Black, (New-Object Drawing.RectangleF(0, 820, 1260, 420)), $sf)
  $g.FillRectangle([Drawing.Brushes]::Crimson, 380, 1300, 160, 160); $g.FillRectangle([Drawing.Brushes]::SeaGreen, 550, 1300, 160, 160); $g.FillRectangle([Drawing.Brushes]::RoyalBlue, 720, 1300, 160, 160)
  $g.Dispose(); return $bm
}
function Show-Preview($imgs, [string]$name) {
  $doc = New-Doc $imgs $name; $dlg = New-Object Windows.Forms.PrintPreviewDialog; $dlg.Document = $doc; $dlg.Width = 700; $dlg.Height = 820; $dlg.Text = "ตัวอย่าง: $name"
  try { [void]$dlg.ShowDialog($F) } finally { $doc.Dispose(); $dlg.Dispose() }
}
$errBox = { param($x) [Windows.Forms.MessageBox]::Show("ทำไม่ได้: $x", 'JMBill') | Out-Null }
$btT.add_Click({ try { $pl = @(Prn-List); if (-not $pl.Count) { throw 'ยังไม่ได้ติ๊กเครื่องปริ้นที่ใช้' }; foreach ($pn in $pl) { $doc = New-Doc @(Test-Page $pn) 'JMBill ทดสอบ' $pn; $doc.PrintController = New-Object Drawing.Printing.StandardPrintController; try { $doc.Print() } finally { $doc.Dispose() } }; Refresh-Prn } catch { & $errBox $_.Exception.Message } })
$btV.add_Click({ if ($lv.SelectedItems.Count -and -not (Sel-Cache)) { Load-Sel ([string]$lv.SelectedItems[0].Tag) { $btV.PerformClick() }; return }; try { $sel = Sel-Cache; if ($sel) { Show-Preview $sel.imgs ("JMBill " + $sel.bno) } else { Show-Preview @(Test-Page) 'JMBill ทดสอบ' } } catch { & $errBox $_.Exception.Message } })
function Sel-Cache { if ($lv.SelectedItems.Count) { return $script:cache[[string]$lv.SelectedItems[0].Tag] }; return $null }
# แสดงตัวอย่างด้านขวาตามรายการที่เลือก (ใช้ค่าตั้งปริ้นปัจจุบัน)
function Show-Inline([string]$msg) {
  try {
    $old = $pv.Document; $c = Sel-Cache; $selId = $(if ($lv.SelectedItems.Count) { [string]$lv.SelectedItems[0].Tag } else { '' }); $btPv.Visible = $false
    if ($msg) { $pvl.Text = $msg; $pv.Document = $null }
    elseif ($selId -and $script:pvOn -ne $selId) { $pvl.Text = "ตัวอย่าง: $([string]$lv.SelectedItems[0].SubItems[1].Text)"; $pv.Document = $null; $btPv.Visible = $true; $btPv.BringToFront() }
    elseif ($c -and $c.imgs.Count) { $pvl.Text = "ตัวอย่าง: $($c.bno) ($($c.imgs.Count) แผ่น)"; $pv.Columns = [Math]::Min(3, $c.imgs.Count); $pv.Document = New-Doc $c.imgs ("JMBill " + $c.bno) $(if ($c.po) { [string]$c.po['prn'] } else { '' }) $c.po }
    elseif ($c) { $pvl.Text = "ตัวอย่าง: $($c.bno) · ไม่มีรูปแล้ว (เก็บไว้ 3 วัน)"; $pv.Document = $null }
    else { $pvl.Text = 'ตัวอย่าง: แผ่นทดสอบ'; $pv.Columns = 1; $pv.Document = New-Doc @(Test-Page) 'JMBill ทดสอบ' }
    $pv.StartPage = 0; $pv.InvalidatePreview()
    if ($old) { $old.Dispose() }
  } catch { $pvl.Text = "แสดงตัวอย่างไม่ได้: $($_.Exception.Message)" }
}

# ---------- ตารางงาน ----------
$script:doneIds = @{}
# จดการปริ้นไว้ดูย้อนหลัง: %APPDATA%\JMBillPrint\print.log (เก็บ 2000 บรรทัดล่าสุด)
function PLog([string]$m) { try { $lf = Join-Path $DIR 'print.log'; [IO.File]::AppendAllText($lf, (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + " $m`r`n", [Text.Encoding]::UTF8); if ((Get-Item $lf).Length -gt 400000) { $ls = [IO.File]::ReadAllLines($lf); [IO.File]::WriteAllLines($lf, $ls[($ls.Count - 2000)..($ls.Count - 1)]) } } catch {} }
$script:busy = $false; $script:printed = 0; $script:hist = @{}; $script:tms = @{}; $script:cache = @{}; $script:jobs = @{}
function Set-Idle { if (-not $script:busy) { $big.Text = if ($chA.Checked) { '✓ พร้อม · รองานจากมือถือ' } else { '⏸ หยุดปริ้นอัตโนมัติอยู่' }; $big.BackColor = if ($chA.Checked) { [Drawing.Color]::FromArgb(240, 253, 244) } else { [Drawing.Color]::FromArgb(254, 243, 199) } } }
function Ms([object]$v) { if (-not $v) { return 0 }; if ($v -is [double] -or $v -is [int] -or $v -is [long] -or $v -is [decimal]) { return [double]$v }; try { return ([DateTimeOffset][DateTime]::Parse([string]$v)).ToUnixTimeMilliseconds() } catch { return 0 } }
function Sec([double]$a, [double]$b) { if ($a -le 0 -or $b -le 0) { return '' }; return ('+{0:0.0} วิ' -f (($b - $a) / 1000)) }
function Po-Text($o) { if (-not $o) { return '' }; return (@([string]$o['z'], [string]$o['mt'], [string]$o['ql'], $(if ($o['c']) { 'สี' } else { 'ขาวดำ' }), "$([int]$o['n']) ชุด") | Where-Object { $_ }) -join ' · ' }
function Drop-Cache([string]$id) {   # ทิ้งรูปในหน่วยความจำ (ยังอยู่ในโฟลเดอร์ประวัติ คลิกดูโหลดใหม่ได้)
  $c = $script:cache[$id]; if ($null -eq $c) { return }
  $script:cache.Remove($id)
  $used = New-Object Collections.Generic.HashSet[object]   # รูปที่งานอื่นยังใช้อยู่ (ปริ้นซ้ำ/คิวไวไฟ ใช้รูปชุดเดียวกัน) ห้ามทิ้ง
  foreach ($o in @(@($script:cache.Values) + @($(if ($script:lq) { $script:lq.ToArray() })))) { if ($o) { foreach ($im in @($o.imgs)) { if ($im) { [void]$used.Add($im) } } } }
  foreach ($im in @($c.imgs)) { if ($im -and -not $used.Contains($im)) { try { $im.Dispose() } catch {} } }
}
function House-Keep {   # ทุก 5 นาที: เก็บรูปในหน่วยความจำแค่ 8 งานล่าสุด + คืนหน่วยความจำ (เปิดทิ้งไว้ทั้งวันแล้วไม่อืด)
  $selId = $(if ($lv.SelectedItems.Count) { [string]$lv.SelectedItems[0].Tag } else { '' })
  $keep = @($script:cache.Keys | Sort-Object { [double]$script:tms[[string]$_] } -Descending | Select-Object -First 8)
  foreach ($id in @($script:cache.Keys)) { if ($keep -notcontains $id -and $id -ne $selId -and $id -ne $script:rp) { Drop-Cache $id } }
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
}
function Set-Row($j, [string]$st, [double]$pick, [double]$pat) {
  if ($null -eq $j) { return }
  $id = [string]$j['id']; $script:jobs[$id] = $j; $t0 = Ms $j['t0']; if (-not $t0) { $t0 = Ms $j['at'] }
  if (-not $script:hist.ContainsKey($id)) {
    $t = if ($t0) { [DateTimeOffset]::FromUnixTimeMilliseconds([long]$t0).LocalDateTime.ToString('HH:mm:ss') } else { '' }
    $it = New-Object Windows.Forms.ListViewItem($t); $it.Tag = $id
    foreach ($v in @([string]$j['bno'], [string]$j['names'], [string]$j['by'], '', '', '', '', '', $(if ($j['via']) { [string]$j['via'] } else { 'เซิร์ฟเวอร์' }))) { [void]$it.SubItems.Add([string]$v) }
    if ($j['po']) { $it.BackColor = [Drawing.Color]::FromArgb(239, 246, 255); $it.ToolTipText = 'งานปริ้นไฟล์จาก ' + [string]$j['by'] + ' · ' + (Po-Text (Po $j['po'])) }
    if ([string]$j['bno'] -eq 'ทดลองปริ้น') { $it.BackColor = [Drawing.Color]::FromArgb(255, 247, 237); $it.ToolTipText = 'คำสั่งทดลองปริ้น จาก ' + [string]$j['by'] + ' · ' + [string]$j['names'] }
    $script:tms[$id] = [double]$t0; $at = 0; while ($at -lt $lv.Items.Count -and [double]$script:tms[[string]$lv.Items[$at].Tag] -gt [double]$t0) { $at++ }   # ล่าสุดอยู่บน (ประวัติจากเซิร์ฟเวอร์มาจากใหม่ไปเก่า)
    [void]$lv.Items.Insert($at, $it); $script:hist[$id] = $it
    while ($lv.Items.Count -gt 60) { $old = $lv.Items[60]; $script:hist.Remove([string]$old.Tag); Drop-Cache ([string]$old.Tag); $lv.Items.RemoveAt(60) }
  }
  $it = $script:hist[$id]
  if ($pick) { $it.SubItems[4].Text = Sec $t0 $pick }
  if ($pat) { $it.SubItems[5].Text = Sec $t0 $pat; $it.SubItems[6].Text = ('{0:0.0} วิ' -f (($pat - $t0) / 1000)) }
  $it.SubItems[7].Text = $st; $it.ToolTipText = $(if ($st -eq 'ผิดพลาด' -and $j['err']) { 'สาเหตุ: ' + [string]$j['err'] } elseif ([string]$j['bno'] -eq 'ทดลองปริ้น') { 'คำสั่งทดลองปริ้น จาก ' + [string]$j['by'] + ' · ' + [string]$j['names'] } else { '' }); if ($j['prn']) { $it.SubItems[8].Text = [string]$j['prn'] } elseif ($j['sn']) { $it.SubItems[8].Text = [string]$j['sn'] }
  $it.ForeColor = switch ($st) { 'ปริ้นแล้ว' { [Drawing.Color]::DarkGreen } 'ผิดพลาด' { [Drawing.Color]::Crimson } 'ยกเลิก' { [Drawing.Color]::Gray } default { [Drawing.Color]::DarkOrange } }
}
# คลิกรายการ = ยังไม่โหลด/วาดตัวอย่าง (เบาเครื่อง) · กดปุ่ม 👁 ดูตัวอย่าง ค่อยโหลดรูป
function Load-Sel([string]$id, [scriptblock]$then) {   # หารูปบิล: ในหน่วยความจำ → โฟลเดอร์ประวัติ → เซิร์ฟเวอร์ แล้วเรียก $then
  if (-not $script:cache.ContainsKey($id)) { $loc = @(Load-Local $id); if ($loc.Count) { $j0 = $script:jobs[$id]; if ($null -eq $j0) { $j0 = @{ id = $id; bno = '' } }; $script:cache[$id] = @{ id = $id; bno = [string]$j0['bno']; imgs = $loc; j = $j0; po = (Load-Po $id) } } }
  if ($script:cache.ContainsKey($id)) { & $then; return }
  Show-Inline 'กำลังโหลดรูปบิล…'
  $script:want = $id; $script:wantDo = $then
  Call-Api 'printImgs' @{ id = $id } {
    param($r, $err)
    $id2 = $script:want; $j = $script:jobs[$id2]; if ($null -eq $j) { $j = @{ id = $id2; bno = '' } }
    if ($err) { Show-Inline "โหลดรูปไม่ได้: $err"; return }
    $ims = @(); foreach ($u in @($r)) { if ($u) { try { $ims += To-Image $u } catch {} } }
    if ($ims.Count) { Save-Local $id2 ([string]$j['bno']) $r }
    $script:cache[$id2] = @{ id = $id2; bno = [string]$j['bno']; imgs = $ims; j = $j }
    if ($lv.SelectedItems.Count -and [string]$lv.SelectedItems[0].Tag -eq $id2) { & $script:wantDo }
  }
}
$lv.add_SelectedIndexChanged({
  $has = [bool]$lv.SelectedItems.Count; $btR.Enabled = $has; $btU.Enabled = $has
  $btX.Enabled = $has -and ($lv.SelectedItems[0].SubItems[7].Text -in @('รอ', 'กำลังปริ้น', 'รอกดปริ้น'))
  if (-not $has) { $script:pvOn = '' }
  Show-Inline
})
$btPv.add_Click({ if (-not $lv.SelectedItems.Count) { return }; $id = [string]$lv.SelectedItems[0].Tag; $script:pvOn = $id; Load-Sel $id { Show-Inline } })
$lv.add_DoubleClick({ $btPv.PerformClick() })
function Do-Print($c) {   # ปริ้นงานจากที่เก็บในเครื่อง (ใช้ทั้งงานใหม่และปริ้นซ้ำ)
  if ($null -eq $c) { return $false }; if ($null -eq $c.j) { $c.j = @{ id = $c.id; bno = $c.bno } }; if ($null -eq $c.imgs) { $c.imgs = @() }
  $big.Text = "🖨 กำลังปริ้น $($c.bno) ($($c.imgs.Count) แผ่น)"; $big.BackColor = [Drawing.Color]::FromArgb(255, 237, 213); [Windows.Forms.Application]::DoEvents()
  $ok = $true; $why = ''; $c.j['err'] = ''
  try { if (-not $c.imgs.Count) { throw 'ไม่มีรูปแผ่นบิล' }; $c.j['prn'] = $(if ($c.po) { Print-File $c } else { Print-Images $c.imgs ("JMBill " + $c.bno) }) } catch { $ok = $false; $why = $_.Exception.Message }
  $pat = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
  $c.j['sn'] = $S.name
  if (-not $c.re -and -not $c.lan) { try { [void](Call-ApiSync 'printDone' @{ id = $c.id; ok = $ok; err = $why; sid = $S.sid }) } catch {} }
  $c.j['err'] = $why
  if ($ok) { $script:printed++; $cnt.Text = "ปริ้นแล้ว $($script:printed) งาน"; Set-Row $c.j 'ปริ้นแล้ว' 0 $pat } else { Set-Row $c.j 'ผิดพลาด' 0 $pat; $tray.ShowBalloonTip(5000, 'ปริ้นไม่สำเร็จ', "$($c.bno): $why", 'Error') }
  return $ok
}
$btX.add_Click({   # ยกเลิกงานที่ค้าง (รอ/กำลังปริ้น) · ไม่ลบไฟล์ ดูย้อนหลังได้
  if (-not $lv.SelectedItems.Count) { return }
  $it = $lv.SelectedItems[0]; $id = [string]$it.Tag
  if ([Windows.Forms.MessageBox]::Show("ยกเลิกงาน $($it.SubItems[1].Text)?", 'JMBill', 'YesNo') -ne 'Yes') { return }
  try { $res = Call-ApiSync 'printCancel' @{ id = $id; force = $true; why = "ยกเลิกที่ $($S.name)" }; Set-Row $script:jobs[$id] ([string]$(if ($res) { $res } else { 'ยกเลิก' })) 0 0; $btX.Enabled = $false } catch { & $errBox $_.Exception.Message }
})
# ปริ้นซ้ำ: ถ้ากำลังดึงคิว/ปริ้นงานอื่นอยู่ จะต่อคิวไว้แล้วปริ้นทันทีที่ว่าง (ไม่เงียบหาย)
$script:rp = ''; $script:rpI = $null
# เลือกแผ่นที่จะปริ้นซ้ำ: รูปย่อ + ติ๊กทีละแผ่น (ค่าเริ่ม = ติ๊กทุกแผ่น) · คืนเลขแผ่น (เริ่ม 0) หรือ $null = ยกเลิก
function Pick-Pages($c) {
  $nm = @(([string]$(if ($c.j) { $c.j['names'] } else { '' })) -split '\s*,\s*')
  $fp = New-Object Windows.Forms.Form; $fp.Text = "ปริ้นซ้ำ $($c.bno): เลือกแผ่น"; $fp.StartPosition = 'CenterParent'; $fp.Width = 640; $fp.Height = 460; $fp.Font = $F.Font; $fp.MinimizeBox = $false; $fp.MaximizeBox = $false
  $fl = New-Object Windows.Forms.FlowLayoutPanel; $fl.Dock = 'Fill'; $fl.AutoScroll = $true; $fl.Padding = New-Object Windows.Forms.Padding(8)
  $pkCs = @()
  for ($i = 0; $i -lt $c.imgs.Count; $i++) {
    $pn = New-Object Windows.Forms.Panel; $pn.Width = 140; $pn.Height = 230; $pn.Margin = New-Object Windows.Forms.Padding(6)
    $pb = New-Object Windows.Forms.PictureBox; $pb.SetBounds(0, 0, 140, 190); $pb.SizeMode = 'Zoom'; $pb.BorderStyle = 'FixedSingle'; $pb.Image = $c.imgs[$i]; $pb.Cursor = 'Hand'
    $cb = New-Object Windows.Forms.CheckBox; $cb.SetBounds(0, 194, 140, 34); $cb.Checked = $true
    $cb.Text = "แผ่น $($i + 1)$(if ($i -lt $nm.Count -and $nm[$i]) { ': ' + $nm[$i] })"
    $pb.Tag = $cb; $pb.add_Click({ $this.Tag.Checked = -not $this.Tag.Checked })
    $pn.Controls.Add($pb); $pn.Controls.Add($cb); $fl.Controls.Add($pn); $pkCs += $cb
  }
  $bp = New-Object Windows.Forms.Panel; $bp.Dock = 'Bottom'; $bp.Height = 48
  $bA = New-Object Windows.Forms.Button; $bA.Text = 'ติ๊กทั้งหมด'; $bA.SetBounds(10, 8, 110, 32)
  $bOk = New-Object Windows.Forms.Button; $bOk.SetBounds(370, 8, 140, 32); $bOk.DialogResult = 'OK'
  $pkNo = New-Object Windows.Forms.Button; $pkNo.Text = 'ยกเลิก'; $pkNo.SetBounds(516, 8, 96, 32); $pkNo.DialogResult = 'Cancel'
  $upd = { $n = @($pkCs | Where-Object { $_.Checked }).Count; $bOk.Text = "🖨 ปริ้น $n แผ่น"; $bOk.Enabled = $n -gt 0 }.GetNewClosure()
  foreach ($cb in $pkCs) { $cb.add_CheckedChanged($upd) }
  $bA.add_Click({ $all = @($pkCs | Where-Object { -not $_.Checked }).Count -gt 0; foreach ($x in $pkCs) { $x.Checked = $all } }.GetNewClosure())
  & $upd
  $bp.Controls.AddRange(@($bA, $bOk, $pkNo)); $fp.Controls.Add($fl); $fp.Controls.Add($bp); $fp.AcceptButton = $bOk; $fp.CancelButton = $pkNo
  try { if ($fp.ShowDialog($F) -ne 'OK') { return $null }; $out = @(); for ($i = 0; $i -lt $pkCs.Count; $i++) { if ($pkCs[$i].Checked) { $out += $i } }; return ,$out }
  finally { foreach ($x in $fl.Controls) { foreach ($y in $x.Controls) { if ($y -is [Windows.Forms.PictureBox]) { $y.Image = $null } } }; $fp.Dispose() }   # ไม่ทิ้งรูปจริงในที่เก็บ
}
function Run-Reprint {
  if (-not $script:rp -or $script:busy) { return }
  $id = $script:rp; $script:rp = ''; $c0 = $script:cache[$id]; if (-not $c0) { return }
  $ix = $script:rpI; $script:rpI = $null; if ($null -eq $ix) { $ix = @(0..($c0.imgs.Count - 1)) }
  $nm0 = @(([string]$(if ($c0.j) { $c0.j['names'] } else { '' })) -split '\s*,\s*')
  # ปริ้นซ้ำ = รายการใหม่บนสุด ผู้ส่ง 'เครื่องปริ้นกลาง' (รายการเดิมคงไว้)
  $now = [DateTimeOffset]::Now.ToUnixTimeMilliseconds(); $nid = "$id-r$now"
  $pnm = [string](@($ix | ForEach-Object { if ($_ -lt $nm0.Count -and $nm0[$_]) { $nm0[$_] } else { "แผ่น $($_ + 1)" } }) -join ', ')
  $j = @{ id = $nid; bno = $c0.bno; names = $pnm; by = 'เครื่องปริ้นกลาง'; t0 = $now; via = 'ปริ้นซ้ำ' }
  if ($c0.po) { $j.po = $c0.po }
  $c = @{ id = $nid; bno = $c0.bno; imgs = @($ix | ForEach-Object { $c0.imgs[$_] }); j = $j; re = $true; po = $c0.po }; $script:cache[$nid] = $c
  $script:busy = $true
  try { Set-Row $c.j 'กำลังปริ้น' 0 0
    if (Do-Print $c) { $tray.ShowBalloonTip(2500, 'JMBill', "ปริ้นซ้ำ $($c.bno) แล้ว", 'Info') }
    else { [Windows.Forms.MessageBox]::Show("ปริ้นซ้ำ $($c.bno) ไม่สำเร็จ`n`n$($c.j['err'])", 'JMBill') | Out-Null } }
  finally { $script:busy = $false; Set-Idle }
}
$btR.add_Click({
  if (-not $lv.SelectedItems.Count) { return }
  $id = [string]$lv.SelectedItems[0].Tag
  if (-not $script:cache.ContainsKey($id)) { Load-Sel $id { if ($script:cache.ContainsKey([string]$script:want) -or $script:cache.ContainsKey([string]$lv.SelectedItems[0].Tag)) { $btR.PerformClick() } }; return }   # ยังไม่เคยโหลดรูป → โหลดก่อนแล้วกดต่อให้เอง
  $c = $script:cache[$id]
  if (-not $c -or -not $c.imgs.Count) { [Windows.Forms.MessageBox]::Show('ไม่มีรูปบิลนี้แล้ว ปริ้นซ้ำไม่ได้', 'JMBill') | Out-Null; return }
  $ix = $null; if ($c.imgs.Count -gt 1) { $ix = Pick-Pages $c; if ($null -eq $ix) { return } }   # หลายแผ่น = เลือกก่อนว่าจะปริ้นแผ่นไหน
  $script:rpI = $ix; $script:rp = $id; $big.Text = "↻ เตรียมปริ้นซ้ำ $($c.bno)…"; $big.BackColor = [Drawing.Color]::FromArgb(255, 237, 213); Run-Reprint
})

# ---------- รับงานตรงผ่านไวไฟ (ทดลอง) ----------
# มือถือ Android (Chrome) ในวงไวไฟเดียวกันส่งรูปบิลมาที่คอมตรงๆ ไม่ผ่านเซิร์ฟเวอร์ · ส่งไม่ได้ มือถือจะสลับไปส่งผ่านเซิร์ฟเวอร์เอง
# กันคนอื่นในวงไวไฟ: ต้องมีรหัสเครื่อง (lk) ที่มือถือได้จากเซิร์ฟเวอร์หลังล็อกอินแล้วเท่านั้น
$LAN_PORT = 8787
if (-not $S.lk) { $S.lk = -join (1..20 | ForEach-Object { 'abcdefghijkmnpqrstuvwxyz23456789'[(Get-Random -Maximum 32)] }); Save-Cfg }
if ($null -eq $S.lan) { $S.lan = 1 }
$script:lanHits = 0; $script:lanLast = ''; $script:lanFrom = ''; $script:lsn = $null; $script:lq = New-Object Collections.Queue; $script:lst = @{}; $script:ipT = 0; $script:ips = @()
function Lan-IPs {
  if ([Environment]::TickCount - $script:ipT -lt 60000 -and $script:ipT) { return $script:ips }
  $script:ipT = [Environment]::TickCount
  try { $script:ips = @([Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object { $_.OperationalStatus -eq 'Up' -and [string]$_.NetworkInterfaceType -ne 'Loopback' } | ForEach-Object { $_.GetIPProperties().UnicastAddresses } | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' } | ForEach-Object { [string]$_.Address } | Where-Object { $_ -match '^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)' }) } catch { $script:ips = @() }
  return $script:ips
}
# ชื่อไวไฟที่คอมนี้ต่ออยู่ (มือถือต้องต่อวงเดียวกัน) · เช็คทุก 60 วิ
$script:ssT = 0; $script:ssid = ''
function Get-Ssid {
  if ($script:ssT -and [Math]::Abs([Environment]::TickCount - $script:ssT) -lt 300000) { return $script:ssid }
  $script:ssT = [Environment]::TickCount; $script:ssid = ''
  try { foreach ($l in @(netsh wlan show interfaces 2>$null)) { if ([string]$l -match '^\s*SSID\s*:\s*(.+?)\s*$') { $script:ssid = $Matches[1]; break } } } catch {}
  return $script:ssid
}
function Ssid-Text { $n = Get-Ssid; if ($n) { return "📶 มือถือต้องต่อไวไฟชื่อ  ""$n""  (วงเดียวกับคอมนี้) ถึงจะปริ้นผ่าน WiFi ได้" }; return '🔌 คอมนี้ต่อสาย LAN / ไม่ได้ต่อไวไฟ · มือถือต้องต่อไวไฟของเราเตอร์ตัวเดียวกับคอม (ไม่ใช่ไวไฟ Guest)' }
function Lan-Label { if ($lSsid) { $lSsid.Text = Ssid-Text } $lLan.Text = $(if ($script:lsn) { "iPhone เปิดแอปที่ $(((Lan-IPs) | ForEach-Object { "http://$($_):$LAN_PORT" }) -join ', ') · " + $(if ($script:lanHits) { "มือถือต่อเข้ามาแล้ว $($script:lanHits) ครั้ง ล่าสุด $($script:lanLast) จาก $($script:lanFrom)" } else { 'ยังไม่มีมือถือต่อเข้ามา (ถ้าลองแล้ว กด อนุญาต Firewall)' }) } elseif ($S.lan) { 'เปิดรับงานไวไฟไม่ได้ (พอร์ต ' + $LAN_PORT + ' ถูกใช้อยู่?) · มือถือจะส่งผ่านเซิร์ฟเวอร์แทน' } else { 'ปิดอยู่ · มือถือส่งผ่านเซิร์ฟเวอร์อย่างเดียว' }) }
function Lan-Start { if ($script:lsn) { return }; try { $script:lsn = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Any, $LAN_PORT); $script:lsn.Start(); PLog "เปิดรับงานไวไฟ พอร์ต $LAN_PORT" } catch { $script:lsn = $null; PLog "เปิดรับงานไวไฟไม่ได้: $($_.Exception.Message)" } }
function Lan-Stop { try { if ($script:lsn) { $script:lsn.Stop() } } catch {}; $script:lsn = $null }
function Lan-Reply($ns, [int]$code, $obj) {
  $b = [Text.Encoding]::UTF8.GetBytes($(if ($null -ne $obj) { (ToJson $obj) } else { '' }))
  $h = "HTTP/1.1 $code $(@{ 200 = 'OK'; 204 = 'No Content'; 403 = 'Forbidden'; 404 = 'Not Found'; 400 = 'Bad Request' }[$code])`r`nContent-Type: application/json; charset=utf-8`r`nContent-Length: $($b.Length)`r`nAccess-Control-Allow-Origin: *`r`nAccess-Control-Allow-Methods: GET, POST, OPTIONS`r`nAccess-Control-Allow-Headers: Content-Type`r`nAccess-Control-Allow-Private-Network: true`r`nAccess-Control-Max-Age: 600`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
  $hb = [Text.Encoding]::ASCII.GetBytes($h); $ns.Write($hb, 0, $hb.Length); if ($b.Length) { $ns.Write($b, 0, $b.Length) }; $ns.Flush()
}
function Lan-Bytes($ns, [string]$ct, [byte[]]$b) {
  $h = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Type: $ct`r`nContent-Length: $($b.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"); $ns.Write($h, 0, $h.Length); $ns.Write($b, 0, $b.Length); $ns.Flush()
}
# ไฟล์แอปออกบิล: ดึงจากเว็บจริง (GitHub Pages) เก็บไว้ 10 นาที · เน็ตหลุดใช้ของเดิม
$APP_SRC = 'https://g70evolution.github.io/JMBill/'; $script:appCache = @{}
$MIME = @{ html = 'text/html; charset=utf-8'; js = 'application/javascript; charset=utf-8'; css = 'text/css; charset=utf-8'; png = 'image/png'; jpg = 'image/jpeg'; svg = 'image/svg+xml'; json = 'application/json'; webmanifest = 'application/manifest+json'; ico = 'image/x-icon' }
function App-File([string]$pth) {
  $rel = $pth.TrimStart('/'); if (-not $rel -or $rel.EndsWith('/')) { $rel += 'index.html' }
  if ($rel -notmatch '^[A-Za-z0-9_\-./]+$' -or $rel -match '\.\.') { return $null }
  $ext = [IO.Path]::GetExtension($rel).TrimStart('.').ToLower(); if (-not $MIME.ContainsKey($ext)) { return $null }
  $e = $script:appCache[$rel]; $now = [Environment]::TickCount
  if ($e -and [Math]::Abs($now - $e.t) -lt 600000) { return $e }
  try {
    $rq = [Net.HttpWebRequest]::Create($APP_SRC + $rel + '?t=' + [DateTimeOffset]::Now.ToUnixTimeSeconds()); $rq.Timeout = 8000; $rq.ReadWriteTimeout = 8000
    $rs = $rq.GetResponse(); $ms2 = New-Object IO.MemoryStream; $rs.GetResponseStream().CopyTo($ms2); $rs.Close()
    $e = @{ b = $ms2.ToArray(); t = $now; ct = $MIME[$ext] }; $script:appCache[$rel] = $e
  } catch { PLog "โหลดไฟล์แอป $rel ไม่ได้: $($_.Exception.Message)" }
  return $e
}
function Lan-Handle($cl) {
  $cl.ReceiveTimeout = 4000; $cl.SendTimeout = 8000; $ns = $cl.GetStream()
  $ms = New-Object IO.MemoryStream; $buf = New-Object byte[] 65536; $he = -1
  while ($he -lt 0) { $n = $ns.Read($buf, 0, $buf.Length); if ($n -le 0) { return }; $ms.Write($buf, 0, $n); $he = [Text.Encoding]::ASCII.GetString($ms.GetBuffer(), 0, [int]$ms.Length).IndexOf("`r`n`r`n"); if ($he -lt 0 -and $ms.Length -gt 32768) { return } }
  $head = [Text.Encoding]::ASCII.GetString($ms.GetBuffer(), 0, $he); $lines = $head -split "`r`n"; $rq = $lines[0] -split ' '
  if ($rq.Count -lt 2) { return }
  $meth = $rq[0]; $path = $rq[1]; $len = 0
  foreach ($l in $lines) { if ($l -match '^Content-Length:\s*(\d+)') { $len = [int]$Matches[1] } }
  $script:lanHits++; $script:lanLast = (Get-Date).ToString('HH:mm:ss'); try { $script:lanFrom = [string]$cl.Client.RemoteEndPoint.Address } catch {}
  if ($meth -eq 'OPTIONS') { Lan-Reply $ns 204 $null; return }
  $pth0 = $(if ($path.IndexOf('?') -ge 0) { $path.Substring(0, $path.IndexOf('?')) } else { $path })
  if ($meth -eq 'GET' -and $pth0 -eq '/check') {   # เปิด http://IP:8787/check ในมือถือ = เช็คว่าต่อถึงคอมไหม (ไม่มีข้อมูลลับ)
    Lan-Bytes $ns 'text/html; charset=utf-8' ([Text.Encoding]::UTF8.GetBytes("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><body style='font-family:sans-serif;padding:24px;text-align:center'><h2 style='color:#16a34a'>✓ ต่อถึงเครื่องปริ้นกลางแล้ว</h2><p>$([Net.WebUtility]::HtmlEncode([string]$S.name)) · JMBill-Print $VER</p><p><a href='/'>เปิดแอปออกบิล (ปริ้นทางไวไฟได้ทั้ง iPhone)</a></p>")); return
  }
  if ($meth -eq 'GET' -and @('/ping', '/stat', '/print') -notcontains $pth0) {   # แอปออกบิลผ่านเครื่องกลาง: iPhone เปิด http://IP:8787 แล้วส่งปริ้นทางไวไฟได้ (Safari บล็อกจากหน้า https)
    $af = App-File $pth0; if ($af) { Lan-Bytes $ns $af.ct $af.b } else { Lan-Reply $ns 404 @{ ok = $false; error = 'ไม่พบไฟล์' } }; return
  }
  if ($len -gt 30MB) { Lan-Reply $ns 400 @{ ok = $false; error = 'ไฟล์ใหญ่เกิน' }; return }
  $need = $he + 4 + $len
  while ($ms.Length -lt $need) { $n = $ns.Read($buf, 0, $buf.Length); if ($n -le 0) { break }; $ms.Write($buf, 0, $n) }
  $body = $(if ($len) { [Text.Encoding]::UTF8.GetString($ms.GetBuffer(), $he + 4, [Math]::Min($len, [int]$ms.Length - $he - 4)) } else { '' })
  $q = @{}; $pi = $path.IndexOf('?'); if ($pi -ge 0) { foreach ($kv in $path.Substring($pi + 1) -split '&') { $kp = $kv -split '=', 2; if ($kp.Count -eq 2) { $q[[Uri]::UnescapeDataString($kp[0])] = [Uri]::UnescapeDataString($kp[1].Replace('+', ' ')) } } }; $path = $(if ($pi -ge 0) { $path.Substring(0, $pi) } else { $path })
  $o = $null; if ($body) { try { $o = $JSON.DeserializeObject($body) } catch { Lan-Reply $ns 400 @{ ok = $false; error = 'อ่านข้อมูลไม่ได้' }; return } }
  $key = $(if ($o) { [string]$o['k'] } else { [string]$q['k'] })
  if (-not $key -or $key -cne [string]$S.lk) { Lan-Reply $ns 403 @{ ok = $false; error = 'รหัสเครื่องไม่ถูก' }; return }
  switch ($path) {
    '/ping' { Lan-Reply $ns 200 @{ ok = $true; n = [string]$S.name; v = $VER; auto = [bool]$chA.Checked; q = [int]$script:lq.Count; sid = [string]$S.sid } }
    '/stat' { $x = $script:lst[[string]$q['id']]; Lan-Reply $ns 200 @{ ok = $true; st = [string]$(if ($x) { $x.st }); err = [string]$(if ($x) { $x.err }); sn = [string]$S.name } }
    '/print' {
      $id = [string]$o['id']; if (-not $id) { Lan-Reply $ns 400 @{ ok = $false; error = 'ไม่มีรหัสงาน' }; return }
      if ($script:doneIds.ContainsKey($id)) { PLog "งานไวไฟ $id ได้รับซ้ำ ข้าม"; Lan-Reply $ns 200 @{ ok = $true; dup = $true }; return }
      if (-not $chA.Checked) { Lan-Reply $ns 200 @{ ok = $false; error = 'เครื่องกลางหยุดปริ้นอัตโนมัติอยู่' }; return }
      $urls = @($o['imgs']); $ims = @(); foreach ($u in $urls) { if ($u) { try { $ims += To-Image ([string]$u) } catch {} } }
      if (-not $ims.Count) { Lan-Reply $ns 400 @{ ok = $false; error = 'ไม่มีรูปแผ่นบิล' }; return }
      if (Po $o['po']) { $wp = [string](Po $o['po'])['prn']; if ($wp -and @([Drawing.Printing.PrinterSettings]::InstalledPrinters | ForEach-Object { [string]$_ }) -notcontains $wp) { Lan-Reply $ns 200 @{ ok = $false; error = "คอมนี้ไม่มีเครื่องปริ้น $wp" }; return } }
      $script:doneIds[$id] = 1; $script:lst[$id] = @{ st = 'รอ'; err = '' }
      $now = [DateTimeOffset]::Now.ToUnixTimeMilliseconds(); $t0 = 0; try { $t0 = [double]$o['t0'] } catch {}
      $po = Po $o['po']
      $j = @{ id = $id; bno = [string]$o['bno']; names = [string]$o['names']; by = [string]$o['by']; via = 'ไวไฟ'; t0 = $(if ($t0) { $t0 } else { $now }); po = $po }
      $c = @{ id = $id; bno = $j.bno; imgs = $ims; j = $j; lan = $true; pick = $now; po = $po }; $script:cache[$id] = $c; Save-Local $id $j.bno $urls $po
      $script:lq.Enqueue($c); PLog "รับงานไวไฟ $id $($j.bno) $($ims.Count) แผ่น"
      Lan-Reply $ns 200 @{ ok = $true }
    }
    default { Lan-Reply $ns 404 @{ ok = $false; error = 'ไม่รู้จัก' } }
  }
}
function Lan-Tick {
  if ($script:lsn) { $k = 0; while ($k -lt 5 -and $script:lsn.Pending()) { $k++; $cl = $script:lsn.AcceptTcpClient(); try { Lan-Handle $cl } catch { PLog "ไวไฟผิดพลาด: $($_.Exception.Message)" } finally { try { $cl.Close() } catch {} } }; if ($k) { Lan-Label } }
  if ($script:busy -or -not $script:lq.Count) { return }
  $c = $script:lq.Dequeue(); $script:busy = $true; $script:lst[$c.id] = @{ st = 'กำลังปริ้น'; err = '' }
  try { Set-Row $c.j 'กำลังปริ้น' $c.pick 0; $ok = Do-Print $c; $script:lst[$c.id] = @{ st = $(if ($ok) { 'ปริ้นแล้ว' } else { 'ผิดพลาด' }); err = [string]$c.j['err'] } }
  catch { $script:lst[$c.id] = @{ st = 'ผิดพลาด'; err = $_.Exception.Message } }
  finally { $script:busy = $false; Set-Idle }
}
$chL = New-Object Windows.Forms.CheckBox; $chL.Text = 'รับงานตรงผ่านไวไฟ (ทดลอง)'; $chL.SetBounds(14, 744, 220, 22); $chL.Anchor = 'Bottom,Left'; $chL.Checked = [bool]$S.lan
$btFw = New-Object Windows.Forms.Button; $btFw.Text = '🛡 อนุญาต Firewall'; $btFw.SetBounds(238, 741, 140, 26); $btFw.Anchor = 'Bottom,Left'
$tipP.SetToolTip($btFw, 'เปิดพอร์ต 8787 ให้มือถือในวงไวไฟส่งงานเข้ามาได้ (Windows จะถามสิทธิ์ผู้ดูแล กด Yes)')
$btFw.add_Click({ try { Start-Process -FilePath 'cmd.exe' -Verb RunAs -WindowStyle Hidden -ArgumentList ('/c netsh advfirewall firewall delete rule name="JMBill-Print 8787" & netsh advfirewall firewall add rule name="JMBill-Print 8787" dir=in action=allow protocol=TCP localport=' + $LAN_PORT + ' profile=any'); [Windows.Forms.MessageBox]::Show('ตั้งค่า Firewall แล้ว ลองกดทดลองปริ้นจากมือถืออีกครั้ง', 'JMBill') | Out-Null } catch { & $errBox "ตั้ง Firewall ไม่ได้: $($_.Exception.Message)" } })
$lLan = New-Object Windows.Forms.Label; $lLan.SetBounds(384, 747, 700, 20); $lLan.Anchor = 'Bottom,Left,Right'; $lLan.ForeColor = [Drawing.Color]::DimGray
$chL.add_CheckedChanged({ $S.lan = [int]$chL.Checked; Save-Cfg; if ($chL.Checked) { Lan-Start } else { Lan-Stop }; Lan-Label })
$F.Controls.AddRange(@($chL, $btFw, $lLan))

# ---------- แท็บซ้ายบน: งานปริ้น / ตั้งค่า (หน้าจอเล็ก/ขยายตัวอักษร ไม่ทับกัน) ----------
$tabs = New-Object Windows.Forms.TabControl; $tabs.Dock = 'Fill'; $tabs.Font = New-Object Drawing.Font('Tahoma', 10); $tabs.Padding = New-Object Drawing.Point(14, 5)
$tpM = New-Object Windows.Forms.TabPage; $tpM.Text = '🖨 งานปริ้น'; $tpM.UseVisualStyleBackColor = $true
$tpS = New-Object Windows.Forms.TabPage; $tpS.Text = '⚙ ตั้งค่า'; $tpS.AutoScroll = $true; $tpS.UseVisualStyleBackColor = $true
$tabs.TabPages.AddRange(@($tpM, $tpS))
$script:putMiss = @()
function Un-Parent($c) { if ($null -ne $c -and $null -ne $c.Parent) { [void]$c.Parent.Controls.Remove($c) } }
function Put-Ctl([string]$n, $par, [int]$x, [int]$y, [int]$w, [int]$h) {   # ย้ายปุ่ม/ช่องไปไว้ในแท็บ (ไม่เจอก็ข้าม แล้วจดไว้)
  $c = Get-Variable -Name $n -Scope Script -ValueOnly -ErrorAction SilentlyContinue
  if ($null -eq $c -or $null -eq $par -or -not ($c -is [Windows.Forms.Control])) { $script:putMiss += $n; return }
  Un-Parent $c; $c.Anchor = 'Top,Left'; $c.SetBounds($x, $y, $w, $h); $par.Controls.Add($c)
}
# หน้างานปริ้น: แถบบน (สถานะ + ปุ่ม) · ตารางเต็มพื้นที่ · ตัวอย่างด้านขวา
$pTop = New-Object Windows.Forms.Panel; $pTop.Dock = 'Top'; $pTop.Height = 128
$pRt = New-Object Windows.Forms.Panel; $pRt.Dock = 'Right'; $pRt.Width = 370; $pRt.Padding = New-Object Windows.Forms.Padding(10, 6, 8, 8)
Put-Ctl 'big' $pTop 14 8 676 56; Put-Ctl 'on' $pTop 14 68 470 20; Put-Ctl 'cnt' $pTop 490 68 200 20
Put-Ctl 'chA' $pTop 16 96 140 24; Put-Ctl 'btR' $pTop 160 92 110 30; Put-Ctl 'btX' $pTop 276 92 120 30; Put-Ctl 'btU' $pTop 402 92 110 30; Put-Ctl 'btO' $pTop 560 92 130 30
Un-Parent $pvl; Un-Parent $pv; $pvl.Anchor = 'Top,Left'; $pv.Anchor = 'Top,Left'; $pvl.Dock = 'Top'; $pvl.Height = 24; $pv.Dock = 'Fill'; $pRt.Controls.Add($pv); $pRt.Controls.Add($pvl)
Un-Parent $lv; $lv.Anchor = 'Top,Left'; $lv.Dock = 'Fill'
Un-Parent $tip
$pLv = New-Object Windows.Forms.Panel; $pLv.Dock = 'Fill'; $pLv.Padding = New-Object Windows.Forms.Padding(14, 0, 0, 8); $pLv.Controls.Add($lv)
$tpM.Controls.Add($pLv); $tpM.Controls.Add($tip); $tpM.Controls.Add($pTop); $tpM.Controls.Add($pRt)   # ลำดับนี้ = ขวา → บน → ล่าง → ตาราง
# หน้าตั้งค่า
Put-Ctl 'gb' $tpS 14 8 676 308
Put-Ctl 'lN' $tpS 16 331 85 22; Put-Ctl 'txN' $tpS 102 328 150 24; Put-Ctl 'lP' $tpS 262 331 44 22; Put-Ctl 'nuP' $tpS 306 328 50 24; Put-Ctl 'lSt' $tpS 366 331 600 22
$gW = New-Object Windows.Forms.GroupBox; $gW.Text = 'ส่งปริ้นตรงผ่านไวไฟ (ทดลอง)'; $gW.SetBounds(14, 364, 676, 120); $tpS.Controls.Add($gW)
$lSsid = New-Object Windows.Forms.Label; $lSsid.SetBounds(12, 84, 652, 24); $lSsid.Font = New-Object Drawing.Font('Tahoma', 10, [Drawing.FontStyle]::Bold); $lSsid.ForeColor = [Drawing.Color]::FromArgb(194, 65, 12); $gW.Controls.Add($lSsid)
Put-Ctl 'chL' $gW 12 24 250 24; Put-Ctl 'btFw' $gW 268 20 160 30; Put-Ctl 'lLan' $gW 12 58 652 22
$gO = New-Object Windows.Forms.GroupBox; $gO.Text = 'โปรแกรม'; $gO.SetBounds(14, 492, 676, 64); $tpS.Controls.Add($gO)
foreach ($c in @($chB, $chH)) { $c.ForeColor = [Drawing.SystemColors]::ControlText; $c.BackColor = [Drawing.Color]::Transparent }
$lkD.LinkColor = [Drawing.Color]::RoyalBlue; $lkD.ActiveLinkColor = [Drawing.Color]::Crimson
Put-Ctl 'chB' $gO 12 26 190 24; Put-Ctl 'chH' $gO 208 26 210 24; Put-Ctl 'lkD' $gO 430 29 200 20
$F.Controls.Add($tabs); $tabs.BringToFront()
if ($script:putMiss.Count) { try { [IO.File]::AppendAllText((Join-Path $DIR 'error.log'), "$(Get-Date -Format s) $VER ย้ายไปแท็บไม่ได้: $($script:putMiss -join ', ')`r`n") } catch {} }   # แถบหัวส้ม (Dock บน) อยู่เหนือแท็บ

# ---------- ดึงคิว ----------
$script:polling = $false; $script:pollT = 0; $script:pwc = $null
function Poll {
  # ดึงคิวค้าง (เน็ตกระตุก/เซิร์ฟเวอร์ไม่ตอบ) เกิน 25 วิ → ยกเลิกแล้วดึงใหม่เอง ไม่ต้องปิดเปิดโปรแกรม
  if ($script:busy -and $script:polling -and [Math]::Abs([Environment]::TickCount - $script:pollT) -gt 25000) {
    PLog 'ดึงคิวค้างเกิน 25 วิ ยกเลิกแล้วดึงใหม่'; try { $script:pwc.Dead = $true; $script:pwc.CancelAsync() } catch {}; $script:polling = $false; $script:busy = $false
    $on.Text = '⚠ ดึงคิวค้าง กำลังต่อใหม่…'; $on.ForeColor = [Drawing.Color]::DarkOrange
  }
  if ($script:busy) { return }
  $script:busy = $true; $script:polling = $true; $script:pollT = [Environment]::TickCount
  $pb = @{ take = $chA.Checked; sid = $S.sid; name = $S.name; pri = $S.pri; lan = $(if ($script:lsn) { (Lan-IPs) -join ',' } else { '' }); port = $LAN_PORT; lk = $(if ($script:lsn) { [string]$S.lk } else { '' }) }
  try { Get-Caps; if (-not $script:capsSent -or [Math]::Abs([Environment]::TickCount - $script:capsSent) -gt 60000) { $pb.caps = [object[]]@($script:caps); $script:capsSent = [Environment]::TickCount } } catch { PLog "อ่านค่าเครื่องปริ้นไม่ได้: $($_.Exception.Message)" }   # ส่งรายชื่อเครื่องปริ้น+กระดาษทุก 1 นาที
  Call-Api 'printPoll' $pb {
    param($r, $err)
    $script:polling = $false
    if ($err) {
      $on.Text = "⚠ ต่อไม่ได้: $err"; $on.ForeColor = [Drawing.Color]::Crimson; $script:busy = $false
      if ($err -eq 'NEED_ADMIN') { $S.tok = ''; Save-Cfg; $tm.Stop(); Ensure-Login; $tm.Start() }
      return
    }
    if ($null -eq $r) { $r = @{} }   # สคริปต์ตอบว่างกลับมา → ถือว่าไม่มีงาน
    $now = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
    $on.Text = "● ออนไลน์ · ดึงคิวล่าสุด $((Get-Date).ToString('HH:mm:ss'))"; $on.ForeColor = [Drawing.Color]::SeaGreen; if ($F.Visible -and $F.WindowState -ne 'Minimized' -and $tabs.SelectedTab -eq $tpS -and [Math]::Abs([Environment]::TickCount - $script:prnT) -gt 10000) { $script:prnT = [Environment]::TickCount; Refresh-Prn }   # สถานะเครื่องปริ้นอ่านเฉพาะตอนเปิดหน้าตั้งค่า (เดิมอ่านทุก 3 วิ ทำให้หน้าจอหน่วง)
    $sts = @(@($r['stations']) | Where-Object { $_ } | ForEach-Object { "$($_['p']). $($_['n'])$(if ($_['me']) { ' (เครื่องนี้)' })$(if ($_['off']) { ' ⏸' } elseif ($_['b']) { ' 🖨' })" })
    $lSt.Text = 'เครื่องที่เปิดอยู่: ' + $(if ($sts.Count) { $sts -join ' · ' } else { '-' })
    foreach ($d in @($r['done'])) { if ($d) { $id = [string]$d['id']; if ($script:hist.ContainsKey($id) -and $script:cache.ContainsKey($id) -and [string]$d['st'] -eq 'กำลังปริ้น') { continue }; Set-Row $d ([string]$d['st']) (Ms $d['pick']) (Ms $d['pat']) } }
    $jobs = @(@($r['jobs']) | Where-Object { $_ })
    foreach ($j in $jobs) {   # รับงานแล้ว (ชีทเปลี่ยนเป็น กำลังปริ้น) → เก็บรูปไว้ในเครื่องเผื่อปริ้นซ้ำ
      $ims = @(); foreach ($u in @($j['imgs'])) { try { $ims += To-Image $u } catch {} }
      $po = Po $j['po']; $script:cache[[string]$j['id']] = @{ id = [string]$j['id']; bno = [string]$j['bno']; imgs = $ims; j = $j; po = $po }
      Save-Local ([string]$j['id']) ([string]$j['bno']) $j['imgs'] $po
      Set-Row $j 'กำลังปริ้น' $now 0
    }
    if (-not $chA.Checked) { foreach ($j in $jobs) { Set-Row $j 'รอกดปริ้น' 0 0 }; $script:busy = $false; Set-Idle; return }
    foreach ($j in $jobs) { $jid = [string]$j['id']; if ($script:doneIds.ContainsKey($jid)) { PLog "งาน $jid ได้รับซ้ำ ข้าม"; continue }; $script:doneIds[$jid] = 1
      $lid = [string]$j['lid']; if ($lid) { if ($script:doneIds.ContainsKey($lid)) { PLog "งาน $jid = $lid ปริ้นทางไวไฟไปแล้ว ข้าม"; try { [void](Call-ApiSync 'printDone' @{ id = $jid; ok = $true; err = 'ปริ้นทางไวไฟไปแล้ว'; sid = $S.sid }) } catch {}; Set-Row $j 'ปริ้นแล้ว' 0 0; continue }; $script:doneIds[$lid] = 1 }
      try { [void](Do-Print $script:cache[$jid]) } catch { PLog "งาน $jid ปริ้นพัง: $($_.Exception.Message)" } }   # งานเดิมไม่ปริ้นซ้ำ (ปริ้นซ้ำใช้ปุ่ม)
    $script:busy = $false; Set-Idle
  }
}
$script:prnT = 0; $script:hkT = [Environment]::TickCount
$tm = New-Object Windows.Forms.Timer; $tm.Interval = 3000; $tm.add_Tick({
  $sw = [Diagnostics.Stopwatch]::StartNew(); $part = ''
  try {
    $part = 'ปริ้นซ้ำ'; Run-Reprint; $part = 'ดึงคิว'; Poll
    if ($tabs.SelectedTab -eq $tpS -and $F.Visible) { $part = 'ป้ายไวไฟ'; Lan-Label }
    if (-not $script:busy -and [Math]::Abs([Environment]::TickCount - $script:hkT) -gt 300000) { $part = 'เก็บกวาด'; $script:hkT = [Environment]::TickCount; House-Keep }
  } catch { PLog "รอบตั้งเวลาพัง ($part): $($_.Exception.Message)" }
  if ($sw.ElapsedMilliseconds -gt 1500) { PLog "หน้าจอหน่วง $($sw.ElapsedMilliseconds) ms ที่ $part" }   # ไว้ดูใน print.log ว่าค้างตรงไหน
})
$tabs.add_SelectedIndexChanged({ $script:prnT = 0 })   # เปิดหน้าตั้งค่า → แสดงทันที แล้วอ่านสถานะเครื่องปริ้นในรอบถัดไป (ไม่ให้หน้าค้างตอนกด)
$tmL = New-Object Windows.Forms.Timer; $tmL.Interval = 200; $tmL.add_Tick({ Lan-Tick })
$F.add_Shown({ Set-Idle; Show-Inline; if ($S.lan) { Lan-Start }; Lan-Label; $tmL.Start(); Poll; $tm.Start(); Check-Update; $tmU.Start() })
[Windows.Forms.Application]::Run($F)
