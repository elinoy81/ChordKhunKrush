'use strict';

const I18n = (() => {
  const english = {
    'คลังเพลง': 'Music Library',
    'นำเข้าเพลง': 'Import Songs',
    'สลับมุมมอง': 'Switch view',
    'มุมมองรายการ': 'List view',
    'มุมมองไอคอน': 'Grid view',
    'เมนู': 'Menu',
    'เมนูเพิ่มเติม': 'More options',
    'ค้นหาชื่อเพลง / ศิลปิน': 'Search songs / artists',
    'ทั้งหมด': 'Select all',
    'ยกเลิกเลือก': 'Deselect all',
    'แก้ไข': 'Edit',
    'ลบ': 'Delete',
    'เสร็จสิ้น': 'Done',
    'ตัวเลือกคลังเพลง': 'Music library options',
    'Setlist': 'Setlist',
    'แป้นพิมพ์ D-Pad': 'D-Pad keyboard',
    'เลือก / ลบเพลง': 'Select / delete songs',
    'ตั้งค่า': 'Settings',
    'ภาษา': 'Language',
    'ลากไฟล์หรือโฟลเดอร์มาวางที่นี่': 'Drop files or folders here',
    'รองรับภาพ (PNG, JPG), PDF และ Text / ChordPro (.txt, .cho)': 'Supports images (PNG, JPG), PDF, and text / ChordPro (.txt, .cho)',
    'เลือกโฟลเดอร์': 'Choose folder',
    'เลือกไฟล์เพลง': 'Choose song files',
    'ยกเลิก': 'Cancel',
    'ตรวจสอบก่อนบันทึก': 'Review before saving',
    'เลือกทั้งหมด': 'Select all',
    'ลบทั้งหมด': 'Deselect all',
    'ภาษาแป้นพิมพ์': 'Keyboard language',
    'ชุดอักษร': 'Character sets',
    'หน้าแป้นพิมพ์': 'Keyboard pages',
    'คำสั่งค้นหา': 'Search actions',
    'คำแนะนำ': 'Suggestions',
    'พยัญชนะ': 'Consonants',
    'สระ': 'Vowels',
    'วรรณยุกต์': 'Tone marks',
    'ตัวเลข': 'Numbers',
    'สัญลักษณ์': 'Symbols',
    'เพลง': 'Song',
    'ลบหนึ่งชุด': 'Delete one character',
    'ล้างคำค้น': 'Clear search',
    'ค้นหา': 'Search',
    'ยังไม่ได้พิมพ์คำค้น': 'Type to search',
    'หน้า {current}/{total}': 'Page {current}/{total}',
    '1 เพลง': '1 song',
    'เลือกปุ่ม D-Pad': 'Select D-Pad key',
    'ลบอักขระใน D-Pad': 'Delete D-Pad character',
    'เมื่อ D-Pad เปิด ปุ่มถัดไป/ก่อนหน้า/ขึ้น/ลงจะใช้เลื่อนแป้นพิมพ์': 'While D-Pad is open, next/previous/up/down controls navigate the keyboard',
    'ลูกศร = เลื่อน · Enter = เลือก · Backspace = ลบอักขระไทยเป็นชุด': 'Arrows = move · Enter = select · Backspace = delete one Thai character',
    'ลูกศร = เลื่อน · Enter = เลือกปุ่ม · ⌫ ลบหนึ่งตัว': 'Arrows = move · Enter = press key · ⌫ = delete one character',
    'Foot Switch (กดปุ่มที่ต้องการหลังกด "เรียนรู้")': 'Foot Switch (press the desired key after selecting "Learn")',
    'เชื่อมต่อ MIDI': 'Connect MIDI',
    'MIDI Out': 'MIDI Out',
    'ปิดการส่ง': 'Disabled',
    'Channel': 'Channel',
    'ส่งค่า MIDI อัตโนมัติเมื่อเปิดเพลง': 'Send MIDI automatically when a song opens',
    'ขอป้องกันการลบข้อมูล': 'Request data protection',
    'ช่วยลดความเสี่ยงจากการลบอัตโนมัติ แต่ไม่ป้องกันการล้างข้อมูลด้วยตนเองหรือการใช้โหมด Private': 'Reduces the risk of automatic data eviction, but does not prevent manual deletion or Private browsing mode.',
    'ศิลปิน': 'Artist',
    'รวมชื่อศิลปิน': 'Merge artist names',
    'ล้างข้อมูล / ทดสอบ (ช่วงทดสอบ)': 'Data cleanup / testing (test phase)',
    '🔍 ทดสอบ PaddleOCR ทั้งคลัง': '🔍 Test PaddleOCR for the entire library',
    'ล้างคอร์ดและคีย์ทุกเพลง': 'Clear chords and keys from all songs',
    'ลบฐานข้อมูลทั้งหมด': 'Delete all database data',
    'สำรองข้อมูล': 'Back up data',
    'กู้คืนข้อมูล': 'Restore data',
    '‹ คลังเพลง': '‹ Library',
    'พอดีจอ': 'Fit to screen',
    'แทรกคิว': 'Queue next',
    'เริ่ม/หยุด Metronome': 'Start / stop metronome',
    'ลด BPM': 'Decrease BPM',
    'เพิ่ม BPM': 'Increase BPM',
    'แตะตามจังหวะเพื่อกำหนด BPM': 'Tap along to set BPM',
    'เมนูเครื่องมือด้านล่าง': 'Bottom tools',
    'แก้คอร์ด': 'Edit chords',
    '👆 แตะเลือก': '👆 Tap select',
    '🔗 รวมกรอบ': '🔗 Merge boxes',
    'เลือกกรอบคอร์ดในแถวเดียวกันเพื่ออ่านรวมกัน': 'Select chord boxes on the same row to read them together',
    '🔗 รวมและอ่าน {count}': '🔗 Merge & read ({count})',
    'ยกเลิกเลือกกรอบรวม': 'Cancelled box selection',
    'แตะเลือกกรอบคอร์ดอย่างน้อย 2 กรอบ': 'Tap at least 2 chord boxes to select them',
    'รวมได้เฉพาะกรอบคอร์ดในแถวเดียวกัน': 'Only chord boxes on the same row can be merged',
    'แยกกรอบคอร์ดไม่ครบ — ปรับข้อความหรือเลือกกรอบใหม่': 'Could not split all chord boxes — adjust the text or select boxes again',
    'กรอบที่รวมแก้ได้ครั้งละหนึ่งคอร์ด': 'Merged boxes can be edited one chord at a time',
    'รวมกรอบแล้ว แก้คอร์ดแต่ละตัวได้แยกกัน': 'Boxes merged; each chord can still be edited individually',
    'รวมกรอบไม่สำเร็จ: {error}': 'Could not merge boxes: {error}',
    '🔍 สแกนอัตโนมัติ (PaddleOCR)': '🔍 Auto Scan (PaddleOCR)',
    'สแกนทั้งหน้าด้วย PaddleOCR': 'Scan the full page with PaddleOCR',
    '⏳ กำลังเตรียม PaddleOCR…': '⏳ Preparing PaddleOCR…',
    '⏳ กำลังสแกนด้วย PaddleOCR…': '⏳ Scanning with PaddleOCR…',
    'PaddleOCR ไม่พบแถวคอร์ดในภาพ': 'PaddleOCR found no chord rows in the image',
    'PaddleOCR: เพิ่ม {added} กรอบ (พบ {found} รายการ)': 'PaddleOCR: added {added} boxes ({found} items found)',
    'PaddleOCR สแกนล้มเหลว: {error}': 'PaddleOCR scan failed: {error}',
    'สลับเป็นโหมดแตะเลือกกรอบ': 'Switch to tap-to-select mode',
    'ปรับกรอบคอร์ด': 'Adjust chord region',
    'อ่านคอร์ด': 'Read chords',
    'แตะตำแหน่งคอร์ด แล้วใช้ปุ่มลูกศรปรับจุดและขนาดก่อนอ่าน': 'Tap near a chord, then use the arrows to adjust its position and size before reading',
    'ลากภาพขยายเพื่อเลื่อนกรอบ หรือใช้ปุ่มลูกศรปรับละเอียด': 'Drag the magnified image to move the region, or use the arrows for fine adjustments',
    'ปรับขนาดกรอบ': 'Resize region',
    'ลากซ้ายขวาปรับความกว้าง · ลากขึ้นลงปรับความสูง · กรอบใหญ่สุดด้านละ 70%': 'Drag left/right to adjust width · up/down to adjust height · maximum 70% per side',
    'กรอบนี้ทับคอร์ดที่แก้ไว้แล้ว ต้องการอ่านและเพิ่มคอร์ดต่อหรือไม่?': 'This region overlaps an edited chord. Continue reading and add another chord?',
    'ตัวอย่างขยายกรอบคอร์ด': 'Magnified chord region preview',
    'เลื่อนกรอบ': 'Move region',
    'เลื่อนกรอบขึ้น': 'Move region up',
    'เลื่อนกรอบลง': 'Move region down',
    'เลื่อนกรอบซ้าย': 'Move region left',
    'เลื่อนกรอบขวา': 'Move region right',
    'ขนาดกรอบ': 'Region size',
    'แตะเลื่อนทีละจังหวะ · กดค้างเลื่อนต่อเนื่อง': 'Tap to move one step · hold to move continuously',
    '0% เล็กสุด · 100% ขนาดปัจจุบัน': '0% smallest · 100% current size',
    'ระยะต่อสเต็ป': 'Movement step',
    'ลดขนาดกรอบ': 'Shrink region',
    'เพิ่มขนาดกรอบ': 'Enlarge region',
    'แตะตำแหน่งคอร์ดเพื่อปรับกรอบ': 'Tap a chord to adjust the selection',
    'ลากคลุมกรอบคอร์ด': 'Drag around the chord',
    'ไม่พบตัวอักษรในกรอบ — ปรับกรอบให้คลุมคอร์ด': 'No text found — adjust the region to include the chord',
    'เปิดโหมดเขียนโน้ต': 'Open freehand mode',
    'ตั้งค่า MIDI ของเพลงนี้': 'Configure this song’s MIDI',
    'เสร็จ': 'Done',
    'Auto Scan': 'Auto Scan',
    'จิ้มลบ': 'Tap to delete',
    'ย้อนกลับ': 'Undo',
    'ล้างทั้งหมด': 'Clear all',
    'ปากกา': 'Pen',
    'ไฮไลต์': 'Highlighter',
    'ยางลบ': 'Eraser',
    'สี': 'Color',
    'สีปากกา': 'Pen color',
    'ขนาด': 'Size',
    'ขนาดเส้น': 'Stroke width',
    'ทำซ้ำ': 'Redo',
    'ล้างโน้ต': 'Clear notes',
    'เมนูการแสดงผล': 'Display options',
    'เริ่ม/หยุด MIDI Clock': 'Start / stop MIDI Clock',
    'ตัวเลือกธีม': 'Theme options',
    'ต้นฉบับ': 'Original',
    'ดำ/ขาว': 'Black / white',
    'ถนอมสายตา': 'Sepia',
    'แสดงโน้ตอิสระทุกเพลง': 'Show freehand notes for all songs',
    'ลบลายน้ำ': 'Remove watermark',
    'ไม่สามารถใช้งานได้ในโหมดนี้': 'Unavailable in this mode',
    'เลื่อนอัตโนมัติ': 'Auto-scroll',
    'หยุด': 'Stopped',
    'เปิดเมนูด่วน': 'Open quick menu',
    'แตะเพื่อเปิดเมนูด่วน · ลากเพื่อย้าย': 'Tap to open quick menu · drag to move',
    'ปิดเมนูด่วน': 'Close quick menu',
    'แตะเพื่อย่อ · ลากเพื่อย้าย': 'Tap to close · drag to move',
    'ย่อเมนูการแสดงผล': 'Close display options',
    'เปิดเมนูการแสดงผล': 'Open display options',
    'เลือก {count}': 'Selected: {count}',
    'ตั้งศิลปิน': 'Set artist',
    'ไม่พบเพลงที่ค้นหา': 'No matching songs found',
    'ยังไม่มีเพลง — กดปุ่ม ＋ ด้านบนเพื่อนำเข้า': 'No songs yet — press ＋ above to import',
    'เพิ่มเข้า Setlist': 'Add to Setlist',
    'ลบ {count} เพลง?': 'Delete {count} songs?',
    'ลบแล้ว {count} เพลง': 'Deleted {count} songs',
    'ลบเพลง รูปภาพ และ Setlist ทั้งหมดในเครื่องนี้? กู้คืนไม่ได้': 'Delete all songs, images, and setlists on this device? This cannot be undone.',
    'ลบฐานข้อมูลแล้ว': 'Database deleted',
    'ไม่พบไฟล์ที่รองรับ (PNG, JPG, PDF, TXT, CHO)': 'No supported files found (PNG, JPG, PDF, TXT, CHO)',
    'กำลังตรวจสอบ...': 'Checking...',
    'ไม่สามารถเปิดโฟลเดอร์ได้': 'Could not open folder',
    'ไม่สามารถอ่าน PDF': 'Unable to read PDF',
    'PDF ชำรุด': 'Invalid PDF',
    '{count} ไฟล์ · เลือกแล้ว {selected} รายการ': '{count} files · {selected} selected',
    'เอาออกทั้งหมด': 'Deselect all',
    'เลือกไฟล์ที่ต้องการบันทึกก่อน': 'Select files to save first',
    'กำลังบันทึก...': 'Saving...',
    'กำลังแปลง PDF...': 'Converting PDF...',
    'บันทึกแล้ว': 'Saved',
    'ล้มเหลว — {detail}': 'Failed — {detail}',
    'โหลดคลังเพลง': 'Load music library',
    'บันทึกสำเร็จ {saved}/{total} · ล้มเหลว {failed}{storage} — ดูรายละเอียดที่รายการด้านล่าง': 'Saved {saved}/{total} · failed {failed}{storage} — see details below',
    'บันทึกสำเร็จ {count} เพลง · ล้มเหลว {failed} รายการ': 'Saved {count} songs · {failed} failed',
    'บันทึกแล้ว {count} เพลง': 'Saved {count} songs',
    'แก้คอร์ดใช้ได้กับเพลงภาพเท่านั้น': 'Chord editing is only available for image songs',
    'แก้คอร์ดบนภาพ': 'Edit chords on image',
    'Freehand ใช้ได้กับเพลงภาพเท่านั้น': 'Freehand is only available for image songs',
    'ไม่พบรูปภาพ': 'Image not found',
    'เปิดภาพใน Stage ไม่สำเร็จ — ดูรายละเอียดใน Console': 'Could not open image in Stage — see the console for details',
    'จบรายการแล้ว': 'End of list',
    'ใช้ตัวกรองเดิมกับภาพในธีมนี้': 'Use the same filter for images in this theme',
    'เชื่อมต่อแล้ว · เข้า {inputs} · ออก {outputs}': 'Connected · {inputs} input(s) · {outputs} output(s)',
    'เบราว์เซอร์นี้ไม่รองรับ Web MIDI': 'This browser does not support Web MIDI',
    'ยังไม่ได้เชื่อมต่อ MIDI (กดปุ่มด้านบนเพื่อขอสิทธิ์)': 'MIDI is not connected (press the button above to request access)',
    'ปิดการส่ง MIDI Out': 'Disable MIDI Out',
    'อัตโนมัติ (อุปกรณ์แรก)': 'Automatic (first device)',
    '■ หยุด': '■ Stop',
    'บันทึก BPM ไม่สำเร็จ: {error}': 'Could not save BPM: {error}',
    'เริ่ม Metronome ไม่สำเร็จ: {error}': 'Could not start metronome: {error}',
    'ยังไม่ได้เลือก MIDI Out ในตั้งค่า': 'Select a MIDI Out device in Settings first',
    'ไม่พบอุปกรณ์ MIDI Out': 'No MIDI Out device found',
    'ไม่สามารถเชื่อมต่อ MIDI ได้': 'Could not connect to MIDI',
    'เชื่อมต่อ MIDI แล้ว (เข้า {inputs} / ออก {outputs})': 'MIDI connected ({inputs} input(s) / {outputs} output(s))',
    'กรอก Program Change ก่อนทดสอบ': 'Enter a Program Change value before testing',
    'ส่ง PC {pc} แล้ว': 'Sent PC {pc}',
    'ล้างค่า MIDI เพลงนี้แล้ว (คง BPM ไว้)': 'Cleared this song’s MIDI settings (BPM preserved)',
    'บันทึกค่า MIDI แล้ว': 'MIDI settings saved',
    'กดปุ่ม...': 'Press a key...',
    'ตรวจสถานะไม่ได้: {error}': 'Could not check status: {error}',
    'ตรวจพื้นที่ไม่ได้: {error}': 'Could not check storage: {error}',
    'อนุมัติการเก็บข้อมูลถาวรแล้ว': 'Persistent storage is enabled',
    'ยังไม่ได้รับการอนุมัติให้เก็บข้อมูลถาวร': 'Persistent storage has not been granted',
    'เบราว์เซอร์ไม่รองรับการตรวจสอบสถานะ': 'This browser cannot check storage status',
    'ที่เก็บข้อมูล: {origin} · {count} เพลง · {status}{size}{errors}': 'Storage: {origin} · {count} songs · {status}{size}{errors}',
    'เปิดการเก็บข้อมูลถาวรแล้ว': 'Persistent storage is enabled',
    'เบราว์เซอร์นี้ไม่รองรับคำขอ': 'This browser does not support this request',
    'เบราว์เซอร์นี้ไม่รองรับการขอเก็บข้อมูลถาวร': 'This browser does not support persistent storage requests',
    'เบราว์เซอร์อนุมัติการเก็บข้อมูลถาวรแล้ว': 'The browser granted persistent storage',
    'เบราว์เซอร์ยังไม่อนุมัติ — ควรสำรองข้อมูลเป็นประจำ': 'The browser did not grant persistent storage — back up regularly',
    'ขอเก็บข้อมูลถาวรไม่สำเร็จ: {error}': 'Could not request persistent storage: {error}',
    'เว้นวรรค': 'Space',
    'ลบหนึ่งตัว': 'Delete one character',
    'คลังมีไฟล์เพลงหรือเนื้อหาที่ไม่สมบูรณ์ จึงยังสำรองไม่ได้': 'The library contains incomplete song files or content and cannot be backed up yet.',
    'กำลังคำนวณขนาดไฟล์สำรอง...': 'Calculating backup size...',
    'ขนาดไฟล์สำรองโดยประมาณ: {size}': 'Estimated backup size: {size}',
    'คำนวณขนาดไฟล์สำรองไม่ได้: {error}': 'Could not calculate backup size: {error}',
    'กำลังเตรียมไฟล์สำรอง {current}/{total}': 'Preparing backup {current}/{total}',
    'กำลังสร้างไฟล์สำรอง...': 'Creating backup...',
    'ขนาดไฟล์สำรองล่าสุด: {size}': 'Latest backup size: {size}',
    'สำรองข้อมูลเสร็จแล้ว': 'Backup completed',
    'สำรองข้อมูลไม่สำเร็จ: {error}': 'Backup failed: {error}',
    'สำรองข้อมูลไม่สำเร็จ': 'Backup failed',
    'การตั้งค่าในไฟล์สำรองไม่ถูกต้อง': 'Invalid settings in backup file',
    'รายการ Setlist ในไฟล์สำรองไม่ถูกต้อง': 'Invalid setlist data in backup file',
    'รูปแบบไฟล์สำรองไม่รองรับ': 'Unsupported backup file format',
    'ข้อมูลเพลงในไฟล์สำรองไม่ถูกต้อง': 'Invalid song data in backup file',
    'ข้อมูลไฟล์เพลงในไฟล์สำรองไม่ถูกต้อง': 'Invalid song file data in backup file',
    'ขนาดไฟล์สำรองใหญ่เกินกว่าจะกู้คืนได้': 'Backup is too large to restore',
    'ไฟล์สำรองมีไฟล์เพลงหรือเนื้อหาที่ไม่ครบ': 'Backup is missing song files or content',
    'รายการโน้ตในไฟล์สำรองไม่ถูกต้อง': 'Invalid annotations in backup file',
    'ข้อมูลเส้นโน้ตในไฟล์สำรองไม่ถูกต้อง': 'Invalid stroke data in backup file',
    'ไฟล์สำรองมีข้อมูลโน้ตมากเกินไป': 'Backup contains too many annotation points',
    'ตำแหน่งเส้นโน้ตในไฟล์สำรองไม่ถูกต้อง': 'Invalid annotation stroke position in backup file',
    'ไฟล์สำรองมีรายการซ้ำหรือไม่ถูกต้อง': 'Backup contains duplicate or invalid entries',
    'ไม่พบข้อมูลสำรองที่ถูกต้อง': 'No valid backup data found',
    'ไฟล์สำรองมีข้อมูลไม่ครบหรือไม่รู้จัก': 'Backup is incomplete or contains unknown data',
    'ไฟล์เพลงในข้อมูลสำรองไม่ครบ': 'Backup is missing song files',
    'ไฟล์สำรองมีข้อมูลที่ไม่รองรับ': 'Backup contains unsupported data',
    'กำลังตรวจสอบไฟล์สำรอง {current}/{total}': 'Checking backup {current}/{total}',
    'กำลังตรวจสอบไฟล์สำรอง {current}/{total} · {percent}%': 'Checking backup {current}/{total} · {percent}%',
    'ขนาดไฟล์ในข้อมูลสำรองไม่ตรงกัน': 'Backup file size does not match',
    'ไฟล์สำรองนี้ไม่ถูกต้อง': 'This backup file is invalid',
    'เลือกไฟล์สำรองที่มีข้อมูลก่อน': 'Choose a non-empty backup file first',
    'กำลังตรวจสอบไฟล์สำรอง...': 'Checking backup...',
    'ไฟล์สำรองมีขนาดใหญ่เกินไป': 'Backup file is too large',
    'ไฟล์สำรองนี้เป็นรูปแบบก่อนหน้า จะนำข้อมูลที่กู้คืนได้มารวมกับคลังปัจจุบัน ต้องการดำเนินการต่อหรือไม่?': 'This is an older backup format. Recoverable data will be merged into the current library. Continue?',
    'ยกเลิกการกู้คืนแล้ว': 'Restore cancelled',
    'กำลังกู้คืนข้อมูล...': 'Restoring data...',
    'กู้คืนข้อมูลเสร็จแล้ว': 'Restore completed',
    'กู้คืนข้อมูลเสร็จแล้ว · อัปเดต {count} เพลง': 'Restore completed · updated {count} songs',
    'พื้นที่ว่างในเครื่องไม่เพียงพอสำหรับกู้คืนข้อมูล': 'There is not enough free space on this device to restore the backup',
    'การกู้คืนจะแทนที่คลังเพลงและการตั้งค่าบนเครื่องนี้ด้วยข้อมูลในไฟล์สำรอง ต้องการดำเนินการต่อหรือไม่?': 'Restoring will replace this device’s library and settings with the backup. Continue?',
    'กู้คืนข้อมูลไม่สำเร็จ: {error}': 'Restore failed: {error}',
    'ล้างคอร์ดที่สแกน คีย์ที่ปรับ และขนาดตัวอักษรของทุกเพลง?': 'Clear scanned chords, transposed keys, and text sizes for all songs?',
    'ล้างแล้ว {count} เพลง': 'Cleared {count} songs',
    'ล้างกล่องคอร์ดรูปแบบเก่าแล้ว': 'Legacy chord boxes cleared',
    'ไม่พบไฟล์ภาพของเพลงถัดไป': 'Image for the next song was not found',
    'โหลดตัวอย่างไฟล์ไม่สำเร็จ: {error}': 'Could not load file preview: {error}',
    'เปิดเพลงไม่สำเร็จ: {error}': 'Could not open song: {error}',
    'ยังไม่มีชื่อศิลปินในคลัง': 'There are no artists in the library yet',
    'เลือกชื่อศิลปินปลายทาง': 'Choose a destination artist',
    'เลือกชื่อศิลปินต้นทางอย่างน้อยหนึ่งชื่อ': 'Choose at least one source artist',
    'จะรวม {selected} ชื่อ เข้ากับ "{target}" รวม {count} เพลง': 'Merge {selected} artist name(s) into "{target}" across {count} songs',
    'เลือกชื่อปลายทาง': 'Choose destination',
    '{count} เพลง': '{count} songs',
    'รวม {selected} ชื่อศิลปินเป็น "{target}" ใน {count} เพลง? ข้อมูล feat. จะคงเดิม แต่แยกชื่อเดิมกลับไม่ได้หากไม่มีข้อมูลสำรอง': 'Merge {selected} artist name(s) into "{target}" across {count} songs? Feat. data will be preserved, but this cannot be undone without a backup.',
    'ไม่พบเพลงที่ต้องอัปเดต': 'No songs needed updating',
    'รวมชื่อแล้ว {count} เพลง แต่รีเฟรชคลังไม่สำเร็จ: {error}': 'Merged {count} songs, but could not refresh the library: {error}',
    'รวมชื่อศิลปินแล้ว {count} เพลง': 'Merged artists in {count} songs',
    'รวมชื่อศิลปินไม่สำเร็จ: {error}': 'Could not merge artists: {error}',
    'แก้ไข {count} เพลง': 'Edit {count} songs',
    'ชื่อศิลปินที่จะใส่ให้ทุกเพลงที่เลือก': 'Artist name to apply to all selected songs',
    'ไม่พบเพลง': 'Song not found',
    'แก้ไขข้อมูลเพลง': 'Edit song details',
    'ชื่อศิลปิน (พิมพ์เพื่อค้นหาที่มีอยู่)': 'Artist (type to search existing names)',
    'บันทึกเนื้อเพลงและคอร์ดแล้ว': 'Lyrics and chords saved',
    'กรอกชื่อศิลปิน หรือติ๊กล้างชื่อศิลปิน': 'Enter an artist name or select Clear artist',
    'ชื่อเพลงห้ามว่าง': 'Song title cannot be empty',
    'อัปเดต {count} เพลงแล้ว': 'Updated {count} songs',
    'บันทึกข้อมูลเพลงแล้ว': 'Song details saved',
    'ยังไม่ได้เลือกเพลง': 'No songs selected',
    'TXT ใช้ตัวแก้เนื้อเพลงและคอร์ด ไม่ใช่โหมดแก้คอร์ดบนภาพ': 'TXT songs use the lyrics and chord editor, not image chord editing',
    'โหมดจิ้มลบ: แตะกล่องคอร์ดที่ต้องการลบ': 'Tap-to-delete mode: tap a chord box to remove it',
    'กลับสู่โหมดแก้คอร์ดปกติ': 'Returned to chord editing mode',
    'ยังไม่ได้เปิดเพลง': 'No song is open',
    '⏳ กำลังสแกน…': '⏳ Scanning…',
    'ไม่พบแถวคอร์ดในภาพ — ลองลากกรอบเองแทน': 'No chord rows found — try drawing a box manually',
    'Auto สแกนล้มเหลว: {error}': 'Auto Scan failed: {error}',
    'ยังไม่มีเพลงในคลัง': 'There are no songs in the library yet',
    '⏳ สแกน {current}/{total}…': '⏳ Scanning {current}/{total}…',
    'ทดสอบ Auto Scan {count} เพลง: เพิ่ม {added} กรอบ (พบ {found} รายการ)': 'Auto Scan tested {count} songs: added {added} boxes ({found} items found)',
    'Batch Auto Scan ล้มเหลว: {error}': 'Batch Auto Scan failed: {error}',
    'ไม่พบตัวอักษรในกรอบ — ลากให้คลุมคอร์ด': 'No text found in the box — draw around the chords',
    'ตรวจคอร์ด (เว้นวรรคระหว่างคอร์ด, แก้ไขได้)': 'Review chords (separate chords with spaces; editable)',
    'พบ {groups} กลุ่มตัวอักษร แต่ใส่ {count} คอร์ด — กระจายตำแหน่งอัตโนมัติ': 'Found {groups} text groups but entered {count} chords — positioning will be adjusted automatically',
    'ลบคอร์ด "{chord}" แล้ว': 'Deleted chord "{chord}"',
    'ไม่มีกล่องให้ย้อนกลับ': 'No chord boxes to undo',
    'ลบกล่องล่าสุดแล้ว': 'Removed the most recent box',
    'ล้างกล่องคอร์ดของเพลงนี้ทั้งหมด?': 'Clear all chord boxes from this song?',
    'กลับคีย์เดิมแล้ว': 'Restored original key',
    'คิวด่วน: {title}': 'Queued next: {title}',
    'แสดง/ซ่อนโน้ตอิสระของทุกเพลง': 'Show or hide freehand notes for all songs',
    'ใช้ได้เฉพาะเพลงภาพ/PDF': 'Available for image / PDF songs only',
    'โหมดเขียนใช้ได้กับเพลงรูปภาพและ PDF เท่านั้น': 'Freehand mode is only available for image and PDF songs',
    'บันทึกโน้ตไม่สำเร็จ: {error}': 'Could not save notes: {error}',
    'ล้างโน้ตเขียนของเพลงนี้ทั้งหมด?': 'Clear all freehand notes from this song?',
    'เพิ่ม "{title}" → {setlist} / {set}': 'Added "{title}" → {setlist} / {set}',
    'ยังไม่มี Setlist — กด "สร้างใหม่" หรือกด + ที่เพลง': 'No setlists yet — select "Create new" or press + on a song',
    '+ เซ็ต': '+ Set',
    'คีย์ต่อเนื่อง: {keys}': 'Key progression: {keys}',
    'เซ็ตนี้ยังว่าง': 'This set is empty',
    'ไม่มีเพลง': 'No songs',
    'ชื่อ Setlist (เช่น งานแต่ง 25 ธ.ค.)': 'Setlist name (e.g. Wedding 25 Dec)',
    'ลบ "{name}"?': 'Delete "{name}"?',
    'สร้างใหม่': 'Create new',
    'เล่นเซ็ตนี้': 'Play this set',
    'เล่นทั้งหมด': 'Play all',
    'แทรกคิวด่วน': 'Queue next song',
    'ปิด': 'Close',
    'เลือกเพลงที่จะเล่นต่อจากเพลงนี้': 'Choose a song to play after this one',
    'ค้นหาเพลง': 'Search songs',
    'ตรวจคอร์ด': 'Review chords',
    'บันทึก': 'Save',
    'เช่น Am7 G/B Cmaj7 F7-9': 'e.g. Am7 G/B Cmaj7 F7-9',
    'ลบกล่องนี้': 'Delete this box',
    'MIDI ประจำเพลง': 'Song MIDI',
    'ว่าง = ไม่ส่ง': 'Blank = do not send',
    'ตามค่าหลัก': 'Use main setting',
    'ไม่ระบุ': 'Not set',
    '120': '120',
    'ทดสอบส่ง': 'Test send',
    'ล้างค่า': 'Clear',
    'ชื่อเพลง': 'Song title',
    'สลับ ชื่อเพลง ↔ ศิลปิน': 'Swap title ↔ artist',
    'Feat. (ถ้ามี)': 'Feat. (optional)',
    'เช่น Bodyslam, F.HERO': 'e.g. Bodyslam, F.HERO',
    'ล้างชื่อศิลปินของเพลงที่เลือกทั้งหมด': 'Clear artist from all selected songs',
    'รวมศิลปิน': 'Merge artists',
    'เลือกชื่อศิลปินต้นทางได้หลายชื่อ เพลงจะย้ายไปใช้ชื่อปลายทาง โดยคงข้อมูล feat. ไว้': 'Choose one or more source artists. Their songs will use the destination name, while feat. data is preserved.',
    'ชื่อศิลปินปลายทาง': 'Destination artist',
    'เลือกชื่อที่จะรวม': 'Choose names to merge',
    'แก้ไขเนื้อเพลงและคอร์ด': 'Edit lyrics and chords',
    'รองรับคอร์ดบรรทัดบน หรือแบบ [Chord] แทรกในคำร้อง': 'Supports chords above lyrics or inline [Chord] notation',
    'วางเนื้อเพลงและคอร์ด': 'Paste lyrics and chords',
    'ยืนยัน': 'Confirm',
    'ยืนยันการทำรายการ': 'Confirm action',
    'ข้อความ': 'Message',
    'ชื่อ': 'Name',
    'ป้อนชื่อ': 'Enter a name',
    'ไทย': 'ไทย',
    'English': 'English',
    'สร้าง Setlist': 'Create Setlist',
    'คีย์เดิม': 'Original key',
    'หน้า': 'pages',
    'ซ้ำ': 'duplicate',
    'เลือกไฟล์ที่ต้องการบันทึกก่อน': 'Select files to save first',
    'กำลังบันทึก {current}/{total}: {name}{storage}': 'Saving {current}/{total}: {name}{storage}',
    ' · ใช้พื้นที่ {used} / {quota}': ' · using {used} / {quota}',
    ' · ใช้ {used} จาก {quota}': ' · {used} of {quota} used',
    'บันทึกสำเร็จ {saved}/{total} · ล้มเหลว {failed}{storage} — ดูรายละเอียดที่รายการด้านล่าง': 'Saved {saved}/{total} · failed {failed}{storage} — see details below',
    '{shown} / {total} เพลง': '{shown} / {total} songs',
    'ปิดการส่ง MIDI Out': 'Disable MIDI Out',
    'อัตโนมัติ (อุปกรณ์แรก)': 'Automatic (first device)',
    'กรอก Program Change ก่อนทดสอบ': 'Enter a Program Change value before testing',
    'ล้างค่า MIDI เพลงนี้แล้ว (คง BPM ไว้)': 'Cleared this song’s MIDI settings (BPM preserved)',
    'บันทึกค่า MIDI แล้ว': 'MIDI settings saved',
    'เรียนรู้': 'Learn',
    'กดปุ่ม...': 'Press a key...',
    'ที่เก็บข้อมูล: {origin} · {count} เพลง · {status}{size}{errors}': 'Storage: {origin} · {count} songs · {status}{size}{errors}',
    'เบราว์เซอร์นี้ไม่รองรับการขอเก็บข้อมูลถาวร': 'This browser does not support persistent storage requests',
    'กู้คืนข้อมูลเสร็จแล้ว · อัปเดต {count} เพลง': 'Restore completed · updated {count} songs',
    'กรอก Program Change ก่อนทดสอบ': 'Enter a Program Change value before testing',
    'ไม่พบไฟล์ ./libs/pdf/pdf.min.js': 'PDF library file not found: ./libs/pdf/pdf.min.js',
    'สร้าง Setlist': 'Create Setlist',
    'ชื่อ Setlist (เช่น งานแต่ง 25 ธ.ค.)': 'Setlist name (e.g. Wedding 25 Dec)',
    'คีย์เดิม': 'Original key',
    'ใช้ตัวกรองเดิมกับภาพในธีมนี้': 'Use the same filter for images in this theme',
    '✏️ แก้คอร์ด': '✏️ Edit chords',
    '🗑️ จิ้มลบ': '🗑️ Tap to delete',
    '↶ ย้อนกลับ': '↶ Undo',
    'แตะเพื่อย่อ · ลากเพื่อย้าย': 'Tap to close · drag to move',
    '↶ Undo': '↶ Undo',
    '↷ Redo': '↷ Redo',
    '↶ ย้อนกลับ': '↶ Undo',
    '↷ ทำซ้ำ': '↷ Redo',
    'เบราว์เซอร์นี้ไม่รองรับ Web Audio': 'This browser does not support Web Audio',
    'เปิดเสียง Metronome ไม่สำเร็จ': 'Could not start metronome audio',
    '⏳ กำลังสแกน…': '⏳ Scanning…',
    'โหมดจิ้มลบ: แตะกล่องคอร์ดที่ต้องการลบ': 'Tap-to-delete mode: tap a chord box to remove it',
    'กลับสู่โหมดแก้คอร์ดปกติ': 'Returned to chord editing mode',
    'ล้างกล่องล่าสุดแล้ว': 'Removed the most recent box',
    'ไม่พบแถวคอร์ดในภาพ — ลองลากกรอบเองแทน': 'No chord rows found — try drawing a box manually',
    'เปิดภาพใน Stage ไม่สำเร็จ — ดูรายละเอียดใน Console': 'Could not open image in Stage — see the console for details',
    'โหลดตัวอย่างไฟล์ไม่สำเร็จ: {error}': 'Could not load file preview: {error}',
    'เปิดเพลงไม่สำเร็จ: {error}': 'Could not open song: {error}',
    'ลบฐานข้อมูลแล้ว': 'Database deleted',
    'ไม่มีเพลง': 'No songs',
    'ได้โปรด': 'Please',
    'แก้คอร์ดบนภาพ': 'Edit chords on image',
    'Freehand ใช้ได้กับเพลงภาพเท่านั้น': 'Freehand is only available for image songs',
    'แก้คอร์ดใช้ได้กับเพลงภาพเท่านั้น': 'Chord editing is only available for image songs',
    'ไม่พบรูปภาพ': 'Image not found',
    'จบรายการแล้ว': 'End of list',
    'กู้คืนข้อมูลไม่สำเร็จ: {error}': 'Restore failed: {error}',
    'รายการโน้ตในไฟล์สำรองไม่ถูกต้อง': 'Invalid annotations in backup file',
    'ไฟล์สำรองมีรายการซ้ำหรือไม่ถูกต้อง': 'Backup contains duplicate or invalid entries',
    'ไฟล์สำรองมีข้อมูลไม่ครบหรือไม่รู้จัก': 'Backup is incomplete or contains unknown data',
    'ไฟล์สำรองมีข้อมูลที่ไม่รองรับ': 'Backup contains unsupported data',
    'พื้นที่ว่างในเครื่องไม่เพียงพอสำหรับกู้คืนข้อมูล': 'There is not enough free space on this device to restore the backup',
    'ล้างแล้ว {count} เพลง': 'Cleared {count} songs',
    'แตะเพื่อเปิดเมนูด่วน · ลากเพื่อย้าย': 'Tap to open quick menu · drag to move'
    ,'หน้าถัดไป': 'Next page'
    ,'หน้าก่อนหน้า': 'Previous page'
    ,'เลื่อนขึ้น': 'Scroll up'
    ,'เลื่อนลง': 'Scroll down'
    ,'กลับคลัง': 'Back to library'
    ,'เล่น/หยุดเลื่อนอัตโนมัติ': 'Toggle auto-scroll'
    ,'ลบเพลง รูปภาพ และ Setlist ทั้งหมดในเครื่องนี้? กู้คืนไม่ได้': 'Delete all songs, images, and setlists on this device? This cannot be undone.'
    ,'เลือก / ลบเพลง': 'Select / delete songs'
    ,'ตรวจสอบก่อนบันทึก': 'Review before saving'
    ,'ปิดการส่ง MIDI Out': 'Disable MIDI Out'
    ,'เปิดการเก็บข้อมูลถาวรแล้ว': 'Persistent storage is enabled'
    ,'เบราว์เซอร์นี้ไม่รองรับคำขอ': 'This browser does not support this request'
    ,'ยังไม่ได้เลือก MIDI Out ในตั้งค่า': 'Select a MIDI Out device in Settings first'
    ,'ไม่พบอุปกรณ์ MIDI Out': 'No MIDI Out device found'
    ,'ไม่สามารถเชื่อมต่อ MIDI ได้': 'Could not connect to MIDI'
    ,'เชื่อมต่อ MIDI แล้ว (เข้า {inputs} / ออก {outputs})': 'MIDI connected ({inputs} input(s) / {outputs} output(s))'
    ,'ลบกล่องล่าสุดแล้ว': 'Removed the most recent box'
    ,'ไม่พบแถวคอร์ดในภาพ — ลองลากกรอบเองแทน': 'No chord rows found — try drawing a box manually'
    ,'ไม่พบตัวอักษรในกรอบ — ลากให้คลุมคอร์ด': 'No text found in the box — draw around the chords'
    ,'ไม่มีกล่องให้ย้อนกลับ': 'No chord boxes to undo'
    ,'ล้างกล่องคอร์ดของเพลงนี้ทั้งหมด?': 'Clear all chord boxes from this song?'
    ,'ล้างโน้ตเขียนของเพลงนี้ทั้งหมด?': 'Clear all freehand notes from this song?'
    ,'คำนวณขนาดไฟล์สำรองไม่ได้: {error}': 'Could not calculate backup size: {error}'
    ,'ลบคอร์ดและคีย์ทุกเพลง': 'Clear chords and keys from all songs'
    ,'แสดงโน้ตอิสระทุกเพลง': 'Show freehand notes for all songs'
    ,'แสดง/ซ่อนโน้ตอิสระของทุกเพลง': 'Show or hide freehand notes for all songs'
    ,'ไฮไลต์': 'Highlighter'
    ,'ลบลายน้ำ': 'Remove watermark'
    ,'ขอป้องกันการลบข้อมูล': 'Request data protection'
    ,'สำรองข้อมูล': 'Back up data'
    ,'กู้คืนข้อมูล': 'Restore data'
    ,'สีปากกา': 'Pen color'
    ,'ขนาดเส้น': 'Stroke width'
    ,'ไม่สามารถใช้งานได้ในโหมดนี้': 'Unavailable in this mode'
    ,'แสดง/ซ่อนโน้ตอิสระของทุกเพลง': 'Show or hide freehand notes for all songs'
    ,'ชื่อศิลปิน (พิมพ์เพื่อค้นหาที่มีอยู่)': 'Artist (type to search existing names)'
    ,'บันทึกเนื้อเพลงและคอร์ดแล้ว': 'Lyrics and chords saved'
    ,'กรอกชื่อศิลปิน หรือติ๊กล้างชื่อศิลปิน': 'Enter an artist name or select Clear artist'
    ,'ชื่อเพลงห้ามว่าง': 'Song title cannot be empty'
    ,'บันทึกข้อมูลเพลงแล้ว': 'Song details saved'
    ,'ยังไม่ได้เลือกเพลง': 'No songs selected'
    ,'TXT ใช้ตัวแก้เนื้อเพลงและคอร์ด ไม่ใช่โหมดแก้คอร์ดบนภาพ': 'TXT songs use the lyrics and chord editor, not image chord editing'
    ,'โหมดเขียนใช้ได้กับเพลงรูปภาพและ PDF เท่านั้น': 'Freehand mode is only available for image and PDF songs'
    ,'บันทึกโน้ตไม่สำเร็จ: {error}': 'Could not save notes: {error}'
    ,'กลับคีย์เดิมแล้ว': 'Restored original key'
    ,'ชื่อศิลปินที่จะใส่ให้ทุกเพลงที่เลือก': 'Artist name to apply to all selected songs'
    ,'ไม่พบเพลงที่ต้องอัปเดต': 'No songs needed updating'
    ,'แก้ไข {count} เพลง': 'Edit {count} songs'
    ,'รวมชื่อแล้ว {count} เพลง แต่รีเฟรชคลังไม่สำเร็จ: {error}': 'Merged {count} songs, but could not refresh the library: {error}'
    ,'รวมชื่อศิลปินแล้ว {count} เพลง': 'Merged artists in {count} songs'
    ,'รวมชื่อศิลปินไม่สำเร็จ: {error}': 'Could not merge artists: {error}'
    ,'สร้างใหม่': 'Create new'
    ,'เล่นเซ็ตนี้': 'Play this set'
    ,'เล่นทั้งหมด': 'Play all'
    ,'แทรกคิวด่วน': 'Queue next song'
    ,'เลือกเพลงที่จะเล่นต่อจากเพลงนี้': 'Choose a song to play after this one'
    ,'ค้นหาเพลง': 'Search songs'
    ,'ตรวจคอร์ด': 'Review chords'
    ,'ลบกล่องนี้': 'Delete this box'
    ,'MIDI ประจำเพลง': 'Song MIDI'
    ,'ว่าง = ไม่ส่ง': 'Blank = do not send'
    ,'ตามค่าหลัก': 'Use main setting'
    ,'ทดสอบส่ง': 'Test send'
    ,'ล้างค่า': 'Clear'
    ,'ชื่อเพลง': 'Song title'
    ,'สลับ ชื่อเพลง ↔ ศิลปิน': 'Swap title ↔ artist'
    ,'Feat. (ถ้ามี)': 'Feat. (optional)'
    ,'เช่น Bodyslam, F.HERO': 'e.g. Bodyslam, F.HERO'
    ,'รวมชื่อศิลปิน': 'Merge artist names'
    ,'เลือกชื่อศิลปินต้นทางได้หลายชื่อ เพลงจะย้ายไปใช้ชื่อปลายทาง โดยคงข้อมูล feat. ไว้': 'Choose one or more source artists. Their songs will use the destination name, while feat. data is preserved.'
    ,'ชื่อศิลปินปลายทาง': 'Destination artist'
    ,'เลือกชื่อที่จะรวม': 'Choose names to merge'
    ,'แก้ไขเนื้อเพลงและคอร์ด': 'Edit lyrics and chords'
    ,'รองรับคอร์ดบรรทัดบน หรือแบบ [Chord] แทรกในคำร้อง': 'Supports chords above lyrics or inline [Chord] notation'
    ,'วางเนื้อเพลงและคอร์ด': 'Paste lyrics and chords'
    ,'ป้อนชื่อ': 'Enter a name'
    ,'เลือกชื่อปลายทาง': 'Choose destination'
    ,'เลือกชื่อศิลปินปลายทาง': 'Choose a destination artist'
    ,'เลือกชื่อศิลปินต้นทางอย่างน้อยหนึ่งชื่อ': 'Choose at least one source artist'
    ,'ยังไม่มีชื่อศิลปินในคลัง': 'There are no artists in the library yet'
    ,'ไม่พบเพลง': 'Song not found'
    ,'ลบแล้ว {count} เพลง': 'Deleted {count} songs'
    ,'ลบ {count} เพลง?': 'Delete {count} songs?'
    ,'กู้คืนข้อมูลเสร็จแล้ว': 'Restore completed'
    ,'ยกเลิกการกู้คืนแล้ว': 'Restore cancelled'
    ,'กำลังตรวจสอบไฟล์สำรอง...': 'Checking backup...'
    ,'กำลังกู้คืนข้อมูล...': 'Restoring data...'
    ,'กำลังคำนวณขนาดไฟล์สำรอง...': 'Calculating backup size...'
    ,'สำรองข้อมูลเสร็จแล้ว': 'Backup completed'
    ,'สำรองข้อมูลไม่สำเร็จ': 'Backup failed'
    ,'ไฟล์สำรองมีขนาดใหญ่เกินไป': 'Backup file is too large'
    ,'เลือกไฟล์สำรองที่มีข้อมูลก่อน': 'Choose a non-empty backup file first'
    ,'การตั้งค่าในไฟล์สำรองไม่ถูกต้อง': 'Invalid settings in backup file'
    ,'รายการ Setlist ในไฟล์สำรองไม่ถูกต้อง': 'Invalid setlist data in backup file'
    ,'รูปแบบไฟล์สำรองไม่รองรับ': 'Unsupported backup file format'
    ,'ข้อมูลเพลงในไฟล์สำรองไม่ถูกต้อง': 'Invalid song data in backup file'
    ,'ข้อมูลไฟล์เพลงในไฟล์สำรองไม่ถูกต้อง': 'Invalid song file data in backup file'
    ,'ไฟล์สำรองมีข้อมูลไม่ครบหรือไม่รู้จัก': 'Backup is incomplete or contains unknown data'
    ,'ไฟล์สำรองมีข้อมูลที่ไม่รองรับ': 'Backup contains unsupported data'
    ,'ไฟล์สำรองมีรายการซ้ำหรือไม่ถูกต้อง': 'Backup contains duplicate or invalid entries'
    ,'ไฟล์สำรองมีไฟล์เพลงหรือเนื้อหาที่ไม่ครบ': 'Backup is missing song files or content'
    ,'ไฟล์สำรองมีข้อมูลโน้ตมากเกินไป': 'Backup contains too many annotation points'
    ,'ข้อมูลเส้นโน้ตในไฟล์สำรองไม่ถูกต้อง': 'Invalid stroke data in backup file'
    ,'ตำแหน่งเส้นโน้ตในไฟล์สำรองไม่ถูกต้อง': 'Invalid annotation stroke position in backup file'
    ,'ขนาดไฟล์ในข้อมูลสำรองไม่ตรงกัน': 'Backup file size does not match'
    ,'ขนาดไฟล์สำรองใหญ่เกินกว่าจะกู้คืนได้': 'Backup is too large to restore'
    ,'ไม่พบข้อมูลสำรองที่ถูกต้อง': 'No valid backup data found'
    ,'ไฟล์สำรองนี้ไม่ถูกต้อง': 'This backup file is invalid'
    ,'ไฟล์เพลงในข้อมูลสำรองไม่ครบ': 'Backup is missing song files'
    ,'พื้นที่ว่างในเครื่องไม่เพียงพอสำหรับกู้คืนข้อมูล': 'There is not enough free space on this device to restore the backup'
    ,'ไม่พบไฟล์ภาพของเพลงถัดไป': 'Image for the next song was not found'
    ,'เลือกไฟล์ที่ต้องการบันทึกก่อน': 'Select files to save first'
    ,'กำลังตรวจสอบ...': 'Checking...'
    ,'กำลังบันทึก...': 'Saving...'
    ,'กำลังแปลง PDF...': 'Converting PDF...'
    ,'บันทึกแล้ว': 'Saved'
    ,'ล้มเหลว — {detail}': 'Failed — {detail}'
    ,'บันทึกสำเร็จ {count} เพลง · ล้มเหลว {failed} รายการ': 'Saved {count} songs · {failed} failed'
    ,'บันทึกแล้ว {count} เพลง': 'Saved {count} songs'
    ,'บันทึกสำเร็จ {saved}/{total} · ล้มเหลว {failed}{storage} — ดูรายละเอียดที่รายการด้านล่าง': 'Saved {saved}/{total} · failed {failed}{storage} — see details below'
    ,'เก็บข้อมูลถาวรไม่สำเร็จ': 'Persistent storage request failed'
    ,'เชื่อมต่อแล้ว · เข้า {inputs} · ออก {outputs}': 'Connected · {inputs} input(s) · {outputs} output(s)'
    ,'ปิดการส่ง': 'Disabled'
    ,'MIDI': 'MIDI'
    ,'เมนูด่วน': 'Quick menu'
    ,'เสียง': 'Audio'
    ,'ใช้ไม่ได้': 'Unavailable'
    ,'File': 'File'
    ,'Title': 'Title'
  };

  let language = 'en';
  const missing = new Set();

  function t(source, values = {}) {
    let text = language === 'th' ? source : english[source];
    if (text == null) {
      if (/[ก-๙]/.test(source)) missing.add(source);
      text = source;
    }
    return String(text).replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) =>
      Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match
    );
  }

  function apply(root = document) {
    root.querySelectorAll('[data-i18n-text]').forEach(element => {
      const node = Array.from(element.childNodes).find(child =>
        child.nodeType === Node.TEXT_NODE && child.textContent.trim()
      );
      if (node) {
        const leading = node.textContent.match(/^\s*/)[0];
        const trailing = node.textContent.match(/\s*$/)[0];
        node.textContent = `${leading}${t(element.dataset.i18nText)}${trailing}`;
      }
    });

    const attributes = [
      ['data-i18n-placeholder', 'placeholder'],
      ['data-i18n-title', 'title'],
      ['data-i18n-aria-label', 'aria-label']
    ];
    for (const [dataName, attribute] of attributes) {
      root.querySelectorAll(`[${dataName}]`).forEach(element => {
        element.setAttribute(attribute, t(element.getAttribute(dataName)));
      });
    }
  }

  function setLanguage(next) {
    if (next !== 'en' && next !== 'th') throw new Error(`Unsupported language: ${next}`);
    language = next;
    document.documentElement.lang = next;
    apply();
  }

  return {
    t,
    apply,
    setLanguage,
    get language() { return language; },
    getMissingTranslations() { return [...missing]; }
  };
})();
