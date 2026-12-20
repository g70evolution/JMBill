# JMBill เครื่องปริ้นกลาง (Windows) - รับงานปริ้นจากมือถือผ่านคิวในชีท แล้วปริ้นออกเครื่องปริ้นนี้เอง
# ตั้งค่ากระดาษ/สี/คุณภาพในโปรแกรมครั้งเดียว ทุกงานใช้ค่าเดิมตลอด
# เปิดด้วย JMBill-Print.bat (ไม่ต้องติดตั้งอะไรเพิ่ม ใช้ PowerShell + .NET ที่มากับ Windows)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, System.Web.Extensions
[System.Windows.Forms.Application]::EnableVisualStyles()
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$VER = 'v1.0'
$APP_URL = 'https://g70evolution.github.io/JMBill/'
$DIR = Join-Path $env:APPDATA 'JMBillPrint'; if (-not (Test-Path $DIR)) { New-Item -ItemType Directory -Path $DIR | Out-Null }
$CFG_FILE = Join-Path $DIR 'settings.json'
$JSON = New-Object System.Web.Script.Serialization.JavaScriptSerializer; $JSON.MaxJsonLength = [int]::MaxValue

# ---------- ค่าที่บันทึกไว้ ----------
$S = @{ tok = ''; api = ''; key = ''; printer = ''; paper = 'A6'; color = $true; quality = 'Draft'; auto = $true }
if (Test-Path $CFG_FILE) { try { $o = $JSON.DeserializeObject([IO.File]::ReadAllText($CFG_FILE, [Text.Encoding]::UTF8)); foreach ($k in @($o.Keys)) { $S[$k] = $o[$k] } } catch {} }
function Save-Cfg { [IO.File]::WriteAllText($CFG_FILE, $JSON.Serialize($S), [Text.Encoding]::UTF8) }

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
  $wc | Add-Member -NotePropertyName Done -NotePropertyValue $done
  $wc.add_UploadStringCompleted({
    param($sender, $ev)
    $res = $null; $err = ''
    if ($ev.Error) { $err = $ev.Error.Message } else { try { $j = $JSON.DeserializeObject($ev.Result); if ($j['ok']) { $res = $j['r'] } else { $err = [string]$j['error'] } } catch { $err = 'อ่านผลไม่ได้' } }
    & $sender.Done $res $err
  })
  $wc.UploadStringAsync([Uri]$S.api, 'POST', $JSON.Serialize($body))
}
function Call-ApiSync([string]$a, [hashtable]$d) {
  $body = @{ a = $a; key = $S.key; tok = $S.tok; ses = '' }; if ($d) { foreach ($k in $d.Keys) { $body[$k] = $d[$k] } }
  $wc = New-Object Net.WebClient; $wc.Encoding = [Text.Encoding]::UTF8; $wc.Headers.Add('Content-Type', 'text/plain;charset=utf-8')
  $j = $JSON.DeserializeObject($wc.UploadString($S.api, 'POST', $JSON.Serialize($body)))
  if (-not $j['ok']) { throw [string]$j['error'] }
  return $j['r']
}

# ---------- หน้าต่างเล็กถามรหัส ----------
function Ask([string]$title, [string]$msg, [bool]$secret) {
  $f = New-Object Windows.Forms.Form; $f.Text = $title; $f.Width = 380; $f.Height = 170; $f.StartPosition = 'CenterScreen'; $f.FormBorderStyle = 'FixedDialog'; $f.MaximizeBox = $false; $f.MinimizeBox = $false
  $f.Font = New-Object Drawing.Font('Tahoma', 10)
  $l = New-Object Windows.Forms.Label; $l.Text = $msg; $l.SetBounds(12, 12, 340, 40); $f.Controls.Add($l)
  $t = New-Object Windows.Forms.TextBox; $t.SetBounds(12, 55, 340, 26); if ($secret) { $t.UseSystemPasswordChar = $true }; $f.Controls.Add($t)
  $b = New-Object Windows.Forms.Button; $b.Text = 'ตกลง'; $b.SetBounds(262, 90, 90, 30); $b.DialogResult = 'OK'; $f.AcceptButton = $b; $f.Controls.Add($b)
  if ($f.ShowDialog() -eq 'OK') { return $t.Text.Trim() } else { return $null }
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
Ensure-Login

# ---------- หน้าจอหลัก ----------
$F = New-Object Windows.Forms.Form; $F.Text = "JMBill เครื่องปริ้นกลาง $VER"; $F.Width = 560; $F.Height = 560; $F.StartPosition = 'CenterScreen'
$F.Font = New-Object Drawing.Font('Tahoma', 10); $F.BackColor = [Drawing.Color]::White
$hdr = New-Object Windows.Forms.Label; $hdr.Text = '  🖨 เครื่องปริ้นกลาง JMBill'; $hdr.Dock = 'Top'; $hdr.Height = 44; $hdr.BackColor = [Drawing.Color]::FromArgb(234, 88, 12); $hdr.ForeColor = [Drawing.Color]::White; $hdr.Font = New-Object Drawing.Font('Tahoma', 14, [Drawing.FontStyle]::Bold); $hdr.TextAlign = 'MiddleLeft'
$big = New-Object Windows.Forms.Label; $big.SetBounds(14, 54, 516, 60); $big.Font = New-Object Drawing.Font('Tahoma', 15, [Drawing.FontStyle]::Bold); $big.TextAlign = 'MiddleCenter'; $big.BorderStyle = 'FixedSingle'; $big.Text = 'กำลังเริ่ม…'
$on = New-Object Windows.Forms.Label; $on.SetBounds(14, 118, 516, 20); $on.ForeColor = [Drawing.Color]::Gray; $on.Text = 'กำลังเชื่อมต่อ…'

$gb = New-Object Windows.Forms.GroupBox; $gb.Text = 'ตั้งค่าการปริ้น (ใช้กับทุกงาน)'; $gb.SetBounds(14, 142, 516, 150)
$l1 = New-Object Windows.Forms.Label; $l1.Text = 'เครื่องปริ้น'; $l1.SetBounds(12, 26, 90, 22)
$cbP = New-Object Windows.Forms.ComboBox; $cbP.DropDownStyle = 'DropDownList'; $cbP.SetBounds(104, 23, 396, 24)
$l2 = New-Object Windows.Forms.Label; $l2.Text = 'กระดาษ'; $l2.SetBounds(12, 58, 90, 22)
$cbZ = New-Object Windows.Forms.ComboBox; $cbZ.DropDownStyle = 'DropDownList'; $cbZ.SetBounds(104, 55, 220, 24)
$chC = New-Object Windows.Forms.CheckBox; $chC.Text = 'สี'; $chC.SetBounds(340, 56, 60, 24); $chC.Checked = [bool]$S.color
$l3 = New-Object Windows.Forms.Label; $l3.Text = 'คุณภาพ'; $l3.SetBounds(12, 90, 90, 22)
$cbQ = New-Object Windows.Forms.ComboBox; $cbQ.DropDownStyle = 'DropDownList'; $cbQ.SetBounds(104, 87, 220, 24)
@('Draft|ร่าง (เร็ว ประหยัดหมึก)', 'Low|ต่ำ', 'Medium|ปกติ', 'High|สูง') | ForEach-Object { [void]$cbQ.Items.Add(($_ -split '\|')[1]) }
$QK = @('Draft', 'Low', 'Medium', 'High'); $cbQ.SelectedIndex = [Math]::Max(0, [Array]::IndexOf($QK, [string]$S.quality))
$btT = New-Object Windows.Forms.Button; $btT.Text = 'ปริ้นทดสอบ'; $btT.SetBounds(340, 85, 160, 30)
$lnote = New-Object Windows.Forms.Label; $lnote.Text = 'แนวตั้ง · ไม่มีขอบ · ปริ้นเต็มแผ่น'; $lnote.ForeColor = [Drawing.Color]::Gray; $lnote.SetBounds(104, 120, 390, 20)
$gb.Controls.AddRange(@($l1, $cbP, $l2, $cbZ, $chC, $l3, $cbQ, $btT, $lnote))

$chA = New-Object Windows.Forms.CheckBox; $chA.Text = 'ปริ้นอัตโนมัติ'; $chA.SetBounds(16, 300, 160, 24); $chA.Checked = [bool]$S.auto
$cnt = New-Object Windows.Forms.Label; $cnt.SetBounds(200, 302, 330, 22); $cnt.TextAlign = 'MiddleRight'; $cnt.Text = 'ปริ้นแล้ว 0 งาน'
$lv = New-Object Windows.Forms.ListView; $lv.View = 'Details'; $lv.FullRowSelect = $true; $lv.SetBounds(14, 330, 516, 178); $lv.Anchor = 'Top,Left,Right,Bottom'
[void]$lv.Columns.Add('เวลา', 60); [void]$lv.Columns.Add('เลขบิล', 120); [void]$lv.Columns.Add('แผ่น', 150); [void]$lv.Columns.Add('ผู้ส่ง', 80); [void]$lv.Columns.Add('สถานะ', 90)
$F.Controls.AddRange(@($big, $on, $gb, $chA, $cnt, $lv, $hdr))

# ไอคอนข้างนาฬิกา: ย่อหน้าต่างแล้วยังทำงานต่อ
$tray = New-Object Windows.Forms.NotifyIcon; $tray.Icon = [Drawing.SystemIcons]::Application; $tray.Text = 'JMBill เครื่องปริ้นกลาง'; $tray.Visible = $true
$tray.add_DoubleClick({ $F.Show(); $F.WindowState = 'Normal'; $F.Activate() })
$F.add_Resize({ if ($F.WindowState -eq 'Minimized') { $F.Hide(); $tray.ShowBalloonTip(2000, 'JMBill', 'ยังทำงานอยู่ ดับเบิลคลิกไอคอนเพื่อเปิด', 'Info') } })
$F.add_FormClosing({ param($s, $e) if ([Windows.Forms.MessageBox]::Show('ปิดเครื่องปริ้นกลาง? มือถือจะส่งปริ้นไม่ออกจนกว่าจะเปิดใหม่', 'JMBill', 'YesNo') -ne 'Yes') { $e.Cancel = $true } else { $tray.Visible = $false } })

# ---------- เครื่องปริ้น / กระดาษ ----------
foreach ($p in [Drawing.Printing.PrinterSettings]::InstalledPrinters) { [void]$cbP.Items.Add($p) }
$defP = (New-Object Drawing.Printing.PrinterSettings).PrinterName
$pick = if ($S.printer -and $cbP.Items.Contains($S.printer)) { $S.printer } elseif ((@($cbP.Items) | Where-Object { $_ -match 'Brother' }).Count) { @($cbP.Items | Where-Object { $_ -match 'Brother' })[0] } else { $defP }
function Fill-Papers {
  $cbZ.Items.Clear(); $ps = New-Object Drawing.Printing.PrinterSettings; $ps.PrinterName = [string]$cbP.SelectedItem
  $sel = -1; $i = 0
  foreach ($z in $ps.PaperSizes) { [void]$cbZ.Items.Add($z.PaperName); if ($sel -lt 0 -and ($z.PaperName -eq $S.paper -or $z.PaperName -match '^A6\b')) { $sel = $i }; $i++ }
  if ($sel -lt 0) { $sel = 0 }; if ($cbZ.Items.Count) { $cbZ.SelectedIndex = $sel }
}
$cbP.SelectedItem = $pick; Fill-Papers
$save = { $S.printer = [string]$cbP.SelectedItem; $S.paper = [string]$cbZ.SelectedItem; $S.color = $chC.Checked; $S.quality = $QK[$cbQ.SelectedIndex]; $S.auto = $chA.Checked; Save-Cfg; Set-Idle }
$cbP.add_SelectedIndexChanged({ Fill-Papers; & $save }); $cbZ.add_SelectedIndexChanged($save); $chC.add_CheckedChanged($save); $cbQ.add_SelectedIndexChanged($save); $chA.add_CheckedChanged($save)

# ---------- ปริ้นรูป (ทุกแผ่นใช้ค่าตั้งเดียวกัน) ----------
function Print-Images($imgs, [string]$name) {
  $doc = New-Object Drawing.Printing.PrintDocument; $doc.DocumentName = $name
  $doc.PrintController = New-Object Drawing.Printing.StandardPrintController   # ไม่ขึ้นหน้าต่างถาม
  $doc.PrinterSettings.PrinterName = $S.printer
  if (-not $doc.PrinterSettings.IsValid) { throw "ไม่พบเครื่องปริ้น $($S.printer)" }
  $pg = $doc.DefaultPageSettings
  foreach ($z in $doc.PrinterSettings.PaperSizes) { if ($z.PaperName -eq $S.paper) { $pg.PaperSize = $z; break } }
  $pg.Landscape = $false; $pg.Color = [bool]$S.color; $pg.Margins = New-Object Drawing.Printing.Margins(0, 0, 0, 0)
  foreach ($r in $doc.PrinterSettings.PrinterResolutions) { if ([string]$r.Kind -eq $S.quality) { $pg.PrinterResolution = $r; break } }
  $script:pi = 0; $script:pimgs = $imgs
  $doc.add_PrintPage({
    param($s, $e)
    $im = $script:pimgs[$script:pi]
    [single]$w = $e.PageBounds.Width; [single]$h = $e.PageBounds.Height; [single]$x = - $e.PageSettings.HardMarginX; [single]$y = - $e.PageSettings.HardMarginY
    $e.Graphics.DrawImage($im, $x, $y, $w, $h)   # เต็มแผ่นกระดาษ (ชดเชยขอบที่เครื่องปริ้นกันไว้)
    $script:pi++; $e.HasMorePages = $script:pi -lt $script:pimgs.Count
  })
  try { $doc.Print() } finally { $doc.Dispose() }
}
function To-Image([string]$dataUrl) { $b = [Convert]::FromBase64String(($dataUrl -split ',', 2)[1]); return [Drawing.Image]::FromStream((New-Object IO.MemoryStream(, $b))) }
function Test-Page {
  $bm = New-Object Drawing.Bitmap(1260, 1776); $g = [Drawing.Graphics]::FromImage($bm); $g.Clear([Drawing.Color]::White)
  $pen = New-Object Drawing.Pen([Drawing.Color]::FromArgb(234, 88, 12), 12); $g.DrawRectangle($pen, 30, 30, 1200, 1716)
  $sf = New-Object Drawing.StringFormat; $sf.Alignment = 'Center'
  $g.DrawString('ทดสอบเครื่องปริ้นกลาง', (New-Object Drawing.Font('Tahoma', 60, [Drawing.FontStyle]::Bold)), [Drawing.Brushes]::Black, (New-Object Drawing.RectangleF(0, 600, 1260, 200)), $sf)
  $g.DrawString("กรอบส้มควรอยู่ในกระดาษพอดี`n$($S.paper) · $(if ($S.color) { 'สี' } else { 'ขาวดำ' }) · $($S.quality)`n$(Get-Date -Format 'dd/MM/yyyy HH:mm')", (New-Object Drawing.Font('Tahoma', 32)), [Drawing.Brushes]::Black, (New-Object Drawing.RectangleF(0, 820, 1260, 400)), $sf)
  $g.FillRectangle([Drawing.Brushes]::Crimson, 380, 1300, 160, 160); $g.FillRectangle([Drawing.Brushes]::SeaGreen, 550, 1300, 160, 160); $g.FillRectangle([Drawing.Brushes]::RoyalBlue, 720, 1300, 160, 160)
  $g.Dispose(); return $bm
}
$btT.add_Click({ try { Print-Images @(Test-Page) 'JMBill ทดสอบ' } catch { [Windows.Forms.MessageBox]::Show("ปริ้นไม่ได้: $($_.Exception.Message)", 'JMBill') | Out-Null } })

# ---------- ดึงคิว ----------
$script:busy = $false; $script:printed = 0; $script:hist = @{}
function Set-Idle { if (-not $script:busy) { $big.Text = if ($chA.Checked) { '✓ พร้อม · รองานจากมือถือ' } else { '⏸ หยุดปริ้นอัตโนมัติอยู่' }; $big.BackColor = if ($chA.Checked) { [Drawing.Color]::FromArgb(240, 253, 244) } else { [Drawing.Color]::FromArgb(254, 243, 199) } } }
function Add-Row($j, [string]$st) {
  $id = [string]$j['id']; if ($script:hist.ContainsKey($id)) { $script:hist[$id].SubItems[4].Text = $st; return }
  $t = if ($j['at']) { try { ([DateTime]::Parse([string]$j['at'])).ToLocalTime().ToString('HH:mm') } catch { '' } } else { (Get-Date).ToString('HH:mm') }
  $it = New-Object Windows.Forms.ListViewItem($t); [void]$it.SubItems.Add([string]$j['bno']); [void]$it.SubItems.Add([string]$j['names']); [void]$it.SubItems.Add([string]$j['by']); [void]$it.SubItems.Add($st)
  $lv.Items.Insert(0, $it); $script:hist[$id] = $it; while ($lv.Items.Count -gt 50) { $lv.Items.RemoveAt(50) }
}
function Poll {
  if ($script:busy) { return }
  $script:busy = $true
  Call-Api 'printPoll' @{} {
    param($r, $err)
    if ($err) {
      $on.Text = "⚠ ต่อไม่ได้: $err"; $on.ForeColor = [Drawing.Color]::Crimson; $script:busy = $false
      if ($err -eq 'NEED_ADMIN') { $S.tok = ''; Save-Cfg; $tm.Stop(); Ensure-Login; $tm.Start() }
      return
    }
    $on.Text = "● ออนไลน์ · ดึงคิวล่าสุด $((Get-Date).ToString('HH:mm:ss'))"; $on.ForeColor = [Drawing.Color]::SeaGreen
    if ($script:hist.Count -eq 0) { foreach ($d in @($r['done']) | Select-Object -First 15) { if ($d) { Add-Row $d ([string]$d['st']) } } }
    $jobs = @($r['jobs']) | Where-Object { $_ }
    if (-not $chA.Checked -or -not $jobs.Count) { $script:busy = $false; Set-Idle; return }
    foreach ($j in $jobs) {
      Add-Row $j 'กำลังปริ้น'; $big.Text = "🖨 กำลังปริ้น $($j['bno']) ($(@($j['imgs']).Count) แผ่น)"; $big.BackColor = [Drawing.Color]::FromArgb(255, 237, 213); [Windows.Forms.Application]::DoEvents()
      $ok = $true; $why = ''; $ims = @()
      try { $ims = @($j['imgs'] | ForEach-Object { To-Image $_ }); if (-not $ims.Count) { throw 'ไม่มีรูปแผ่นบิล' }; Print-Images $ims ("JMBill " + $j['bno']) }
      catch { $ok = $false; $why = $_.Exception.Message }
      finally { $ims | ForEach-Object { $_.Dispose() } }
      try { [void](Call-ApiSync 'printDone' @{ id = $j['id']; ok = $ok; err = $why }) } catch {}
      if ($ok) { $script:printed++; $cnt.Text = "ปริ้นแล้ว $($script:printed) งาน"; Add-Row $j 'ปริ้นแล้ว' } else { Add-Row $j 'ผิดพลาด'; $tray.ShowBalloonTip(5000, 'ปริ้นไม่สำเร็จ', "$($j['bno']): $why", 'Error') }
    }
    $script:busy = $false; Set-Idle
  }
}
$tm = New-Object Windows.Forms.Timer; $tm.Interval = 4000; $tm.add_Tick({ Poll })
$F.add_Shown({ Set-Idle; Poll; $tm.Start() })
[Windows.Forms.Application]::Run($F)
