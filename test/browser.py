# ทดสอบหน้าเว็บจริงบนเบราว์เซอร์:  EADMIN_DIR=../eadmin APP_DIR=../app python3 test/browser.py [โฟลเดอร์เก็บภาพ]
import atexit,json,os,subprocess,sys
from playwright.sync_api import sync_playwright
H=os.path.dirname(os.path.abspath(__file__));SH=sys.argv[1] if len(sys.argv)>1 else ''
srv=subprocess.Popen(['node',os.path.join(H,'serve.mjs')],stdout=subprocess.PIPE,text=True);atexit.register(srv.kill);I=json.loads(srv.stdout.readline());O=I['origin'];U=O+'/recordmeeting/'
bad=[];n=0
def ok(c,m,x=''):
    global n;n+=1
    if not c: bad.append(m);print('ไม่ผ่าน:',m,x)
with sync_playwright() as p:
    b=p.chromium.launch();errs=[]
    def ctx(who,w=1280,h=900):
        c=b.new_context(viewport={'width':w,'height':h},locale='th-TH',timezone_id='Asia/Bangkok',accept_downloads=True)
        c.route('**/fonts.g*/**',lambda r:r.abort());cdn={'exceljs':os.environ.get('EXCELJS'),'pdfmake':os.environ.get('PDFMAKE')}
        cdn['pdf.min.js']=os.environ.get('PDFJS','')+'/pdf.min.js';cdn['pdf.worker.min.js']=os.environ.get('PDFJS','')+'/pdf.worker.min.js'
        c.route('**/cdn.jsdelivr.net/**',lambda r:next((r.fulfill(path=v,content_type='text/javascript') for k,v in cdn.items() if k in r.request.url and v),None) or None)
        pg=c.new_page();pg.set_default_timeout(9000);pg.on('pageerror',lambda e:errs.append(who+': '+str(e)));pg.on('console',lambda m:errs.append(who+': '+m.text) if m.type=='error' and 'ERR_FAILED' not in m.text and '404' not in m.text else None)
        if who in I['sessions']:
            c.add_init_script('')
        return c,pg
    def signin(pg,who):
        pg.goto(O+'/app/');key=pg.evaluate("()=>window.App?Object.getOwnPropertyNames(App).join():''")
        pg.evaluate("s=>App.signIn({session:s.token,expiresAt:s.exp,user:s.user})",I['sessions'][who]) if pg.evaluate("()=>!!window.App") else None
        return key
    def hub(pg): pg.goto(U,referer=O+'/app/');pg.wait_for_selector('#mainv table',timeout=15000)
    def T(js): 
        import urllib.request
        return json.loads(urllib.request.urlopen(urllib.request.Request(O+'/test',data=js.encode())).read())
    def toast(pg,t): 
        try: pg.wait_for_function("t=>!document.getElementById('toast').hidden&&document.getElementById('toast').textContent.includes(t)",arg=t,timeout=9000);pg.evaluate("()=>{document.getElementById('toast').hidden=true}");return True
        except Exception: print('  toast:',pg.inner_text('#toast') if pg.is_visible('#toast') else '-','err:',pg.text_content('#err'));return False
    # อีเมลรอส่ง: รอคำถามแล้วตอบ
    def mail(pg,a,x=''):
        try: pg.wait_for_function("()=>document.getElementById('ask').open&&document.getElementById('askh').textContent.includes('ตรวจก่อนบันทึก')",timeout=5000);r=x in pg.inner_text('#ask') and 'ช่วยลดโควตาส่งเมล' in pg.inner_text('#ask');pg.click(f'#askf [data-a={a}]');pg.wait_for_timeout(200);pg.wait_for_function("()=>document.getElementById('busy').hidden");return r
        except Exception as e: print('  ',str(e)[:90]);return False
    def date(pg,k,off):
        y,m,d=T(f'return T.plus({off})').split('-');pg.select_option(f'#{k}-d',str(int(d)));pg.select_option(f'#{k}-m',str(int(m)));pg.select_option(f'#{k}-y',str(int(y)))
    # ทางเข้า
    c,pg=ctx('x');pg.goto(U);pg.wait_for_url(lambda u:'/recordmeeting/' not in u.split('?')[0],timeout=9000);ok('/recordmeeting/' not in pg.url.split('?')[0],'ลิงก์ตรงถูกพาไปหน้ารวม');c.close()
    c,pg=ctx('chan_t');signin(pg,'chan_t');pg.goto(U);ok('ต้องเข้าผ่าน' in pg.inner_text('#lock'),'ล็อกอินแล้วแต่เปิดลิงก์ตรง ยังถูกพาไปหน้ารวม');pg.wait_for_url('**/app/**',timeout=9000)
    hub(pg);ok(pg.locator('#list tbody tr').count()==3,'รายการครบ');ok('Admin' in pg.inner_text('#who') and 'ชาญ' in pg.inner_text('#who'),'ชื่อและ Role');ok(pg.is_visible('#gear') and pg.is_visible('#add'),'ปุ่ม Admin')
    pg.wait_for_selector('#ops602-back',state='attached');ok(True,'แถบ OPS 602');pg.reload();pg.wait_for_selector('#mainv table');ok(True,'รีเฟรชแล้วยังอยู่')
    if SH: pg.screenshot(path=SH+'/main.png',full_page=True)
    # เพิ่ม
    pg.click('#add');pg.fill('#name','ประชุม ทดสอบ ครั้งที่ 9/70');date(pg,'date',30);pg.select_option('#t-h','09');pg.select_option('#pl','*');pg.fill('#plx','ห้องทดสอบ');pg.click('#ppl .man >> nth=0');pg.fill('#newp','ประเสริฐ');pg.wait_for_selector('#hits .man',timeout=5000);ok('พ.อ.อ.' in pg.inner_text('#hits'),'ค้นชื่อจาก LOGIN DATABASE ได้ยศ');pg.click('#hits .man');pg.click('#f .solid');pg.wait_for_selector('#ask[open]');A=pg.inner_text('#ask');ok(all(q in A for q in('ประชุม ทดสอบ ครั้งที่ 9/70','ห้องทดสอบ','ธนา','ประเสริฐ','09:00')) and 'อีเมล' not in A and pg.locator('#list tbody tr').count()==3,'เพิ่มประชุม: สรุปก่อนบันทึก',A)
    if SH: pg.screenshot(path=SH+'/rv_add.png');pg.set_viewport_size({'width':390,'height':800});pg.screenshot(path=SH+'/rv_add_m.png');pg.set_viewport_size({'width':1280,'height':900})
    pg.click('#askf [data-a=back]');ok(pg.is_visible('#dlg') and pg.input_value('#name')=='ประชุม ทดสอบ ครั้งที่ 9/70' and pg.input_value('#plx')=='ห้องทดสอบ','เพิ่มประชุม: ย้อนกลับ ข้อมูลอยู่ครบ');pg.click('#f .solid');pg.click('#askf [data-a=save]');ok(toast(pg,'บันทึกแล้ว'),'เพิ่ม')
    ok('ห้องทดสอบ' in pg.inner_text('#list') and pg.locator('#list tbody tr').count()==4,'ขึ้นในรายการ')
    pg.click('#add');pg.fill('#name','ประชุม ทิ้ง');date(pg,'date',31);pg.click('#f .solid');pg.click('#askf [data-a=drop]');pg.click('#askf [data-a=drop]');ok(toast(pg,'ไม่ได้บันทึก') and not pg.is_visible('#dlg') and 'ประชุม ทิ้ง' not in pg.inner_text('#list'),'เพิ่มประชุม: ยกเลิก ไม่บันทึก')
    # แก้พร้อมกัน
    pg.click('tr:has-text("9/70") [data-edit]');T("const p=T.passOf('thana_t'),x=T.api(p,'sync',{ver:0}).recs.find(q=>q.name.includes('9/70'));return T.api(p,'save',{id:x.id,was:x,now:{...x,place:'ห้องของธนา'}}).ok")
    pg.fill('#plx','') if pg.is_visible('#plx') else None;pg.select_option('#pl','*');pg.fill('#plx','ห้องของฉัน');pg.click('#f .solid');ok('แก้เป็น ห้องของฉัน' in pg.inner_text('#askb') if pg.wait_for_selector('#ask[open]') else 0,'ตรวจก่อนบันทึก: เห็นที่แก้');pg.click('#askf [data-a=back]');ok(pg.is_visible('#dlg') and pg.input_value('#plx')=='ห้องของฉัน','ย้อนกลับ ที่พิมพ์ยังอยู่');pg.click('#f .solid');ok(mail(pg,'later','9/70'),'บันทึก ส่งอีก 2 ชม.');pg.wait_for_selector('#ask[open]');t=pg.inner_text('#ask');ok('ธนา' in t and 'ใช้ของอีกคน: ห้องของธนา' in t and 'ใช้ของฉัน: ห้องของฉัน' in t,'คำถามแก้พร้อมกัน',t)
    if SH: pg.screenshot(path=SH+'/conflict.png')
    pg.click('[data-a=mine]');ok(toast(pg,'บันทึกแล้ว') and 'ห้องของฉัน' in pg.inner_text('#list'),'ใช้ของฉัน');pg.wait_for_timeout(300);ok('9/70' in pg.inner_text('#hq'),'เปลี่ยนสถานที่ ถามก่อนส่ง และมีแถบรอส่ง')
    # เลื่อน + ถามสไลด์
    pg.click('tr:has-text("1/70") [data-edit]');pg.click('#res label:has-text("เลื่อน")');date(pg,'moved',19);pg.fill('#why','ห้องไม่ว่าง');pg.click('#f .solid');pg.wait_for_selector('#ask[open]');ok('จะเลื่อนกำหนดส่งสไลด์ตามด้วยไหม' in pg.inner_text('#ask'),'ถามสไลด์');T('T.G.mails.length=0;return 1');pg.click('[data-a=shift]');ok(mail(pg,'now','ห้องไม่ว่าง'),'เลื่อน: ตรวจก่อน');ok(toast(pg,'ส่งอีเมลแล้ว'),'เลื่อน');L=pg.inner_text('tr:has-text("1/70")');ok('เลื่อน 1 ครั้ง' in L and 'ห้องไม่ว่าง' in L and 'ชาญ' in L,'ประวัติการเลื่อนในแถว',L)
    pg.wait_for_function("()=>!document.getElementById('hq').textContent.includes('1/70')&&document.getElementById('busy').hidden");ok( '1/70' not in pg.inner_text('#hq') and T("return T.G.mails.length>0&&T.G.mails.every(m=>m.subject.includes('เลื่อนประชุม'))"),'เลื่อนแล้วเลือกส่งเลย')
    lk=T("return T.api(T.passOf('chan_t'),'sync',{ver:0}).recs.find(q=>q.name.includes('1/69')).link");pg.click('tr:has-text("กลุ่มหนึ่ง ครั้งที่ 1/69") [data-edit]');pg.fill('#note','แก้หมายเหตุ');pg.click('#f .solid');ok(toast(pg,'บันทึกแล้ว') and T("return T.api(T.passOf('chan_t'),'sync',{ver:0}).recs.find(q=>q.name.includes('1/69')).link")==lk,'แก้ประชุมแล้วไฟล์ไม่หาย')
    # ปุ่มลัด / ลบ
    pg.click('[data-done=sent]');ok(toast(pg,'ส่งสไลด์แล้ววันนี้'),'ส่งแล้ววันนี้');pg.click('tr:has-text("9/70") [data-edit]');pg.click('#del');pg.click('#del');ok(toast(pg,'รายการที่ลบ') and pg.locator('#list tbody tr').count()==3,'ลบ')
    # ส่งออก
    if os.environ.get('EXCELJS'):
        for k,e in (('xls','.xlsx'),('pdf','.pdf')):
            if k=='pdf': pg.click('#pdf');pg.wait_for_selector('#pvb canvas',timeout=40000);ok('1 หน้า' in pg.inner_text('#pvn'),'ดูตัวอย่าง PDF')
            with pg.expect_download(timeout=40000) as d: pg.click('#xls' if k=='xls' else '#pvd')
            f=d.value;ok(f.suggested_filename.endswith('บันทึกการประชุม ทุกกลุ่ม'+e),'ส่งออก '+k,f.suggested_filename);f.save_as('/tmp/out'+e);ok(os.path.getsize('/tmp/out'+e)>5000,'ไฟล์ไม่ว่าง');pg.wait_for_timeout(300)
        pg.click('#pvx')
    # ไฟล์
    F=lambda n,b:pg.set_input_files('#fdi',{'name':n,'mimeType':'application/pdf','buffer':b})
    pg.click('tr:has-text("2/69") [data-up]');ok(not pg.is_visible('#fdc0') and pg.is_visible('#fdu') and 'ลงว่าได้รับสรุป' in pg.inner_text('#fdg'),'ยังไม่มีไฟล์ อัปได้ทันที');F('scan.pdf',b'%PDF-1.4 a');ok(pg.input_value('#fdm')=='scan.pdf' and 'ขึ้นต้นด้วยวันที่' in pg.inner_text('#fdk'),'เตือนชื่อไม่ตรงหลัก');pg.click('#fdn');nm=pg.input_value('#fdm');ok(nm.endswith(' ประชุม กลุ่มหนึ่ง ครั้งที่ 2.69.pdf') and nm[:2]=='69' and pg.inner_text('#fdk')=='ชื่อตรงตามหลัก','ใช้ชื่อตามหลัก',nm);pg.click('#fds');ok(toast(pg,'เพิ่มไฟล์แล้ว') and pg.inner_text('#fdl b')==nm,'อัปไฟล์แรก')
    ok(pg.is_visible('#fdc0') and not pg.is_visible('#fdu'),'มีไฟล์แล้ว ต้องเลือกก่อน');pg.click('#fcA');ok('2' in pg.inner_text('#fds'),'ปุ่มบอกว่าเป็นไฟล์ที่ 2');F('เอกสารแนบ.pdf',b'%PDF-1.4 b')
    if SH: pg.screenshot(path=SH+'/f_add.png')
    pg.click('#fds');ok(toast(pg,'เพิ่มไฟล์แล้ว') and pg.locator('#fdl>li').count()==2,'เพิ่มไฟล์ที่สอง');pg.click('#fcA');F('x.pdf',b'<html>');pg.click('#fds');pg.wait_for_function("()=>document.getElementById('fde').textContent.includes('รับเฉพาะ')");ok(True,'ไฟล์ปลอมถูกปฏิเสธ')
    pg.click('#fcR');ok(not pg.is_visible('#fdr') and not pg.is_visible('#fdm') and pg.is_visible('#fdw'),'แทนไฟล์ ไม่ให้ตั้งชื่อ');F('ฉบับแก้.pdf',b'%PDF-1.4 c');pg.click('#fds');ok('แทนไฟล์ไหน' in pg.inner_text('#fde'),'ต้องเลือกไฟล์ที่จะแทน');pg.check('[name=fdwr][value="0"]');pg.click('#fds');ok(toast(pg,'แทนไฟล์แล้ว') and pg.locator('#fdl>li').count()==2 and pg.inner_text('#fdl b >> nth=0')==nm and 'ฉบับเก่า 1 ฉบับ' in pg.inner_text('#fdl'),'แทนไฟล์ ชื่อเดิม มีฉบับเก่า')
    pg.click('#fdq');pg.click('tr:has-text("2/69") [data-open]');ok(pg.is_visible('#fd') and pg.locator('#fdl>li').count()==2 and 'เลือกไฟล์ที่จะเปิด' in pg.inner_text('#fdh') and not pg.is_visible('#fde0') and pg.locator('#fdl [data-fx],#fdl details').count()==0 and pg.locator('#fdl [data-fo]').count()==2,'ปุ่มเปิดไฟล์ ให้เลือกเปิดอย่างเดียว')
    if SH: pg.screenshot(path=SH+'/f_view.png')
    pg.click('#fdq');pg.click('tr:has-text("2/69") [data-up]');ok(pg.is_visible('#fcA') and pg.is_visible('#fcR'),'จัดการไฟล์ มีเพิ่มและแทน')
    pg.click('#fdl summary');pg.click('#fdhi summary');pg.wait_for_function("()=>document.querySelectorAll('#fdhl li b').length==3");ok('แทนไฟล์ เป็นฉบับที่ 2' in pg.inner_text('#fdhl') and 'ชาญ' in pg.inner_text('#fdhl'),'ประวัติไฟล์ในหน้าเว็บ')
    pg.wait_for_timeout(300)
    if SH: pg.evaluate("()=>{document.getElementById('fd').style.maxHeight='none'}");pg.set_viewport_size({'width':900,'height':1250});pg.screenshot(path=SH+'/f_old.png');pg.set_viewport_size({'width':1280,'height':900})
    with pg.expect_popup(): pg.click('[data-fv="1"]')
    pg.wait_for_function("()=>document.getElementById('busy').hidden");ok(T("return T.tab('ประวัติการใช้งาน').rows.some(r=>r[3]=='เปิดฉบับเก่า')"),'เปิดฉบับเก่า');pg.bring_to_front();ok(pg.locator('[data-fx]').count()==2,'เอาออกได้ทุกไฟล์');pg.click('#fdl>li:nth-child(2) [data-fx]');pg.click('#fdl>li:nth-child(2) [data-fx]');ok(toast(pg,'เอาไฟล์ออก') and pg.locator('#fdl>li').count()==1,'เอาไฟล์ออก');pg.click('#fdq');ok('แทนไฟล์เดิม ฉบับที่ 2' in pg.inner_text('tr:has-text("2/69")'),'ป้ายแทนไฟล์ในตาราง');ok('โดย ร.อ.ชาญ' in pg.inner_text('tr:has-text("2/69")') and 'ไฟล์ที่' not in pg.inner_text('tr:has-text("1/69") td[data-l="สรุปประชุม"]'),'ตารางบอกว่าใครอัปไฟล์');c0=pg.inner_text('tr:has-text("2/69") td[data-l="สรุปประชุม"]');ok('ไฟล์ที่ 1 เวลา ' in c0 and 'วันที่ได้รับและอัปโหลด' in c0 and len([z for z in c0.split() if z[:-2].endswith('.') and z[-2:].isdigit()])==1,'วันเดียวกัน รวมเป็นบรรทัดเดียว',c0);ok('วันที่ได้รับ' in pg.inner_text('tr:has-text("1/69") td[data-l="สรุปประชุม"]'),'ไม่มีคนอัป ยังมีวันที่ได้รับ')
    if SH: pg.screenshot(path=SH+'/t_who.png',full_page=True)
    # ตั้งค่า
    pg.click('#gear');pg.wait_for_selector('#setv .sets');pg.wait_for_function("()=>document.getElementById('setv').textContent.includes('thana@example.com')",timeout=9000);pg.wait_for_selector('.mailbox',timeout=9000);S=pg.text_content('#setv');ok('9/70' in S and 'ก่อน' in S,'รายการที่ลบและสำเนา')
    pg.wait_for_timeout(500);ok(pg.locator('#plan li').count()>=1 and 'กำลังโหลด' not in pg.inner_text('#plan'),'อีเมลที่จะส่งต่อไป')
    if SH: pg.screenshot(path=SH+'/settings.png',full_page=True)
    pg.fill('#nl','ห้องประชุม 7');pg.click('form[data-f=l] .btn');pg.click('[data-tab=c]');pg.fill('#fi-p','กิตติ');pg.wait_for_selector('#fo-p button');pg.click('#fo-p button');ok('กิตติ' in pg.inner_text('.sets section >> nth=0') and pg.is_visible('#sbar'),'เพิ่มรายชื่อประจำ');T("T.G.mails.length=0;return 1");pg.click('[data-s=home]');ok(toast(pg,'ยังไม่บันทึก'),'กันออกโดยไม่บันทึก');pg.click('#sbs');ok(toast(pg,'บันทึกแล้ว แจ้ง Admin'),'บันทึกตั้งค่า');ok(T("return T.G.mails.length")==1,'อีเมลสรุป 1 ฉบับ')
    pg.wait_for_timeout(700);pg.click('#mlp li:has-text("กิตติ") [data-s=mail]');pg.fill('#nm','kitti@example.com');pg.click('#mlp form .solid');ok(toast(pg,'เพิ่มอีเมลแล้ว') and 'kitti@example.com' in pg.inner_text('#mlp'),'ใส่อีเมล')
    pg.wait_for_timeout(500);pg.click('[data-tab=m]');pg.click('[data-s=undel]');ok(toast(pg,'กู้คืนแล้ว'),'กู้คืน');pg.wait_for_timeout(900);pg.click('[data-tab=c]');pg.click('[data-s=back] >> nth=0');pg.wait_for_selector('#ask[open]');pg.click('[data-a=yes]');ok(toast(pg,'ย้อนข้อมูลแล้ว'),'ย้อนข้อมูล');pg.click('[data-s=home]');pg.wait_for_selector('#mainv table');ok(pg.is_visible('#mainv'),'กลับหน้าหลัก')
    # สั่งการ
    pg.wait_for_timeout(500);pg.click('#nv2');ok(pg.is_visible('#ov') and not pg.is_visible('#mainv') and 'ยังไม่มีข้อสั่งการ' in pg.inner_text('#ov #tb'),'หน้าสั่งการ ยังว่าง');pg.click('#ov #add');C=lambda i:pg.locator('#ov .it').nth(i);pg.select_option('#ov #m',label=[x for x in pg.eval_on_selector_all('#ov #m option','e=>e.map(x=>x.textContent)') if '2/69' in x][0]);pg.click('#ov #ok');ok('ผู้สั่งการ' in pg.inner_text('#ov #er'),'เตือนช่องที่ขาด')
    C(0).locator('[data-f=c]').fill('ผบ.บน.6');C(0).locator('[data-f=x]').fill('<b>เรื่องหนึ่ง</b>');C(0).locator('.un label').nth(0).click();pg.click('#ov #more');ok(C(1).locator('[data-f=c]').input_value()=='ผบ.บน.6' and 'บันทึก 2 ข้อ' in pg.inner_text('#ov #ok'),'เพิ่มอีกข้อ ใช้ค่าเดิม')
    C(1).locator('.un label').nth(0).click();C(1).locator('.un label').nth(3).click();C(1).locator('[data-f=u]').fill('ฝ่ายช่าง');C(1).locator('.un label').nth(2).click();C(1).locator('[data-f=x]').fill('เรื่องสอง');C(1).locator('[data-f=dd]').select_option('31');C(1).locator('[data-f=dm]').select_option('2');C(1).locator('[data-f=dy]').select_option(index=2);pg.click('#ov #ok');ok('ข้อที่ 2: เลือกกำหนดเสร็จ' in pg.inner_text('#ov #er'),'วันที่ไม่มีจริง',pg.inner_text('#ov #er'));y,m,d=T('return T.plus(-3)').split('-')
    C(1).locator('[data-f=dd]').select_option(str(int(d)));C(1).locator('[data-f=dm]').select_option(str(int(m)));C(1).locator('[data-f=dy]').select_option(str(int(y)));pg.click('#ov #more');pg.evaluate("()=>{const x=[...document.getElementById('ov').shadowRoot.querySelectorAll('[data-f=x]')].pop(),d=new DataTransfer();d.setData('text','1. วางหนึ่ง\\n2) วางสอง\\n- วางสาม');x.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))}")
    ok([C(i).locator('[data-f=x]').input_value() for i in range(pg.locator('#ov .it').count())][2:]==['วางหนึ่ง','วางสอง','วางสาม'],'วางหลายบรรทัด');C(4).locator('[data-rm]').click();pg.keyboard.press('Escape');ok(pg.is_visible('#ov #d') and 'ทิ้ง' in pg.inner_text('#ov #no'),'กันเผลอปิด')
    if SH: pg.wait_for_timeout(500);pg.screenshot(path=SH+'/o_add.png')
    T('T.G.mails.length=0;return 1');pg.click('#ov #ok');pg.wait_for_selector('#ask[open]');A=pg.inner_text('#ask');ok(all(x in A for x in('ข้อที่ 4: วางสอง','<b>เรื่องหนึ่ง</b>','ผู้สั่งการ: ผบ.บน.6','ฝ่ายช่าง','กำหนดเสร็จ','สั่งการใหม่ 4 ข้อ')) and T("return T.api(T.passOf('chan_t'),'sync',{ver:0}).orders.length")==0,'สรุปก่อนบันทึก ยังไม่ลงชีต',A)
    if SH: pg.screenshot(path=SH+'/rv.png');pg.set_viewport_size({'width':390,'height':800});pg.screenshot(path=SH+'/rv_m.png');pg.set_viewport_size({'width':1280,'height':900})
    pg.click('#askf [data-a=drop]');ok(pg.is_visible('#ask') and 'กดอีกครั้ง' in pg.inner_text('#askf'),'ยกเลิก ต้องยืนยัน');pg.click('#askf [data-a=back]');ok(pg.is_visible('#ov #d') and pg.locator('#ov .it').count()==4 and C(3).locator('[data-f=x]').input_value()=='วางสอง','ย้อนกลับไปแก้ ข้อมูลอยู่ครบ');pg.click('#ov #ok');ok(mail(pg,'later','สั่งการใหม่ 4 ข้อ') and T('return T.G.mails.length')==0 and 'สั่งการใหม่ 4 ข้อ' in pg.inner_text('#ov #qb'),'เพิ่ม 4 ข้อ รอส่ง');R1=pg.locator('#ov tr:has-text("เรื่องสอง")');ok(R1.locator('td').nth(3).inner_text().split()==['นขต.บน.6','ฝ่ายช่าง'] and 'เลยกำหนด' in R1.inner_text() and pg.locator('#ov #tb tr:not(.mt)').count()==4 and '<b>เรื่องหนึ่ง</b>' in pg.inner_text('#ov #tb') and '4' in pg.inner_text('#nvc'),'ตารางสั่งการ',R1.inner_text())
    if SH: pg.screenshot(path=SH+'/o_list.png',full_page=True)
    pg.click('#ov [data-send]');ok(toast(pg,'ส่งอีเมลแล้ว') and pg.is_hidden('#ov #qb') and T("return T.G.mails.length>0&&T.G.mails.every(m=>m.subject.includes('มีสั่งการใหม่ 4 ข้อ')&&m.htmlBody.includes('&#60;b&#62;เรื่องหนึ่ง'))"),'ปุ่มส่งอีเมลเลย')
    pg.locator('#ov tr:has-text("วางหนึ่ง") [data-e]').click();T("const p=T.passOf('thana_t'),x=T.api(p,'sync',{ver:0}).orders.find(q=>q.x=='วางหนึ่ง');return T.api(p,'ordSave',{id:x.id,was:x,now:{...x,r:'ของธนา'}}).ok");C(0).locator('[data-f=x]').fill('แก้ของฉัน');pg.click('#ov #ok');pg.wait_for_selector('#ask[open]');ok('ธนา' in pg.inner_text('#ask') and 'ของธนา' in pg.inner_text('#ask'),'สั่งการ: แก้พร้อมกัน ถาม');pg.click('#askf [data-a=mine]');ok(toast(pg,'บันทึกแล้ว') and 'ของธนา' in pg.locator('#ov tr:has-text("แก้ของฉัน")').inner_text(),'สั่งการ: เก็บของทั้งสองคน')
    pg.locator('#ov tr:has-text("แก้ของฉัน") [data-e]').click();pg.click('#ov #hs summary');pg.wait_for_function("()=>document.getElementById('ov').shadowRoot.querySelectorAll('#hl p').length==3");ok('เรื่องสั่งการ เดิม: วางหนึ่ง' in pg.inner_text('#ov #hl'),'สั่งการ: ประวัติ');C(0).locator('.s3').click();pg.click('#ov #ok');ok(mail(pg,'now','เรียบร้อยแล้ว 1 ข้อ') and 'ดำเนินการเรียบร้อย' in pg.locator('#ov tr:has-text("แก้ของฉัน")').inner_text(),'สั่งการ: เรียบร้อย');pg.locator('#ov tr:has-text("วางสอง") [data-e]').click();pg.click('#ov #del');pg.click('#ov #del');ok(toast(pg,'ลบแล้ว') and pg.locator('#ov #tb tr:not(.mt)').count()==3,'สั่งการ: ลบ')
    pg.click('#ov #add');C(0).locator('[data-f=c]').fill('ก');C(0).locator('[data-f=x]').fill('ทิ้ง');C(0).locator('.un label').nth(0).click();pg.click('#ov #ok');pg.click('#askf [data-a=drop]');pg.click('#askf [data-a=drop]');ok(toast(pg,'ไม่ได้บันทึก') and not pg.is_visible('#ov #d') and pg.locator('#ov tr:has-text("ทิ้ง")').count()==0,'ยกเลิก ไม่บันทึก')
    pg.click('#ov [data-k=late]');ok(pg.locator('#ov #tb tr:not(.mt)').count()==1,'สั่งการ: กรองเลยกำหนด')
    if os.environ.get('EXCELJS'):
        with pg.expect_download(timeout=40000) as d: pg.click('#ov #xl')
        ok('สั่งการจากการประชุม' in d.value.suggested_filename and d.value.suggested_filename.endswith('(กรอง).xlsx'),'สั่งการ: Excel',d.value.suggested_filename);d.value.save_as('/tmp/ord_out.xlsx');pg.wait_for_timeout(300);pg.click('#ov [data-k=""]');pg.click('#ov #pd');pg.wait_for_function("()=>document.getElementById('pv').open&&document.querySelector('#pvb canvas')",timeout=40000);pg.wait_for_timeout(300)
        if SH: pg.screenshot(path=SH+'/o_pdf.png')
        with pg.expect_download(timeout=40000) as d: pg.click('#pvd')
        ok(d.value.suggested_filename.endswith('.pdf'),'สั่งการ: PDF');pg.click('#pvx')
    pg.click('#ov #gear');pg.wait_for_function("()=>document.querySelector('#z-box .mailbox')&&!document.getElementById('z-plan').textContent.includes('กำลังโหลด')&&document.getElementById('oset').textContent.includes('วางสอง')");ok(pg.is_visible('#oset') and not pg.is_visible('#ntf') and 'สรุปข้อค้าง' in pg.inner_text('#z-plan') and 'เลยกำหนด' in pg.inner_text('#z-plan') and 'วางสอง' in pg.inner_text('#oset'),'ตั้งค่าสั่งการ แยกส่วน')
    if SH: pg.screenshot(path=SH+'/o_set.png',full_page=True)
    pg.fill('#z-units','ฝ่ายช่าง');pg.press('#z-units','Enter');pg.fill('#fi-o','กิตติ');pg.wait_for_selector('#fo-o button');pg.click('#fo-o button');pg.click('#askf [data-a=osum]');ok('กิตติ' in pg.inner_text('#oset') and pg.is_visible('#sbar'),'ตั้งค่าสั่งการ: เพิ่มหน่วยและผู้รับ');pg.click('#nv1');ok(toast(pg,'ยังไม่บันทึก') and pg.is_visible('#oset'),'ยังไม่บันทึก ออกไม่ได้');pg.click('#sbs');ok(toast(pg,'บันทึกแล้ว') and pg.is_hidden('#sbar'),'ตั้งค่าสั่งการ: บันทึก');pg.wait_for_timeout(600);pg.click('#oset [data-z=undel]');ok(toast(pg,'กู้คืนแล้ว'),'สั่งการ: กู้คืน');pg.click('#hback');ok(pg.locator('#ov tr:has-text("วางสอง")').count()==1,'กลับหน้าสั่งการ')
    bg=lambda q=pg:q.evaluate("()=>[getComputedStyle(document.body).backgroundColor,getComputedStyle(document.getElementById('ov').shadowRoot.querySelector('.btn')).backgroundColor].join()");b0=bg();ok('ธีมมืด' in pg.inner_text('#thm'),'ธีม: เริ่มต้นตามเครื่อง');pg.click('#thm');b1=bg();ok(b0.split(',')[0]!=b1.split(',')[0] and b0.split('),')[1]!=b1.split('),')[1] and 'ธีมสว่าง' in pg.inner_text('#thm'),'ธีม: มืดทั้งสองหน้า',[b0,b1])
    if SH: pg.wait_for_timeout(300);pg.screenshot(path=SH+'/dark_o.png');pg.locator('#ov [data-e]').first.click();pg.screenshot(path=SH+'/dark_f.png');pg.click('#ov #no');pg.click('#nv1');pg.screenshot(path=SH+'/dark_m.png',full_page=True);pg.click('#gear');pg.wait_for_timeout(1500);pg.click('[data-tab=o]');pg.screenshot(path=SH+'/dark_s.png');pg.click('#hback')
    pg.reload();pg.wait_for_selector('#mainv table');ok(bg()==b1,'ธีม: โหลดใหม่แล้วยังจำ');pg.click('#thm');ok(bg()==b0,'ธีม: กลับเป็นสว่าง');pg.click('#nv2')
    pg.click('#nvv');ok('เวอร์ชัน 1.3' in pg.inner_text('#verv') and 'เวอร์ชัน 1.0' in pg.inner_text('#verv'),'หน้าเวอร์ชัน');pg.click('#vback');ok(pg.is_visible('#ov'),'กลับจากหน้าเวอร์ชัน');pg.click('#nv1');pg.click('tr:has-text("กลุ่มหนึ่ง ครั้งที่ 1/69") [data-ord]');ok(pg.is_visible('#ov') and 'ยังไม่มี' in pg.inner_text('#ov #tb') or 'ตามที่กรอง' in pg.inner_text('#ov #tb'),'ปุ่มสั่งการในแถวประชุม');pg.click('#nv1');ok('สั่งการ (4)' in pg.inner_text('#list'),'จำนวนข้อในแถวประชุม')
    # Viewer / Editor / ไม่มีสิทธิ์ / มือถือ
    c2,p2=ctx('phum_s',390,800);signin(p2,'phum_s');hub(p2);ok(not p2.is_visible('#add') and not p2.is_visible('#gear') and not p2.is_visible('#exp') and p2.locator('[data-edit],[data-done]').count()==0,'Viewer ดูอย่างเดียว');ok('ไฟล์ที่ 1 เวลา' in p2.inner_text('#list') and 'แทนไฟล์เดิม ฉบับที่ 2' in p2.inner_text('#list'),'Viewer เห็นว่าใครอัป');ok(p2.evaluate('document.documentElement.scrollWidth<=innerWidth'),'มือถือไม่ล้น')
    p2.click('#nv2');ok(p2.locator('#ov #tb tr:not(.mt)').count()==4 and not p2.is_visible('#ov #add') and not p2.is_visible('#ov #gear') and not p2.is_visible('#ov #exb') and p2.locator('#ov [data-e]').count()==0 and p2.is_hidden('#ov #qb'),'Viewer เห็นข้อสั่งการทุกข้อ แก้ไม่ได้');ok(p2.evaluate('document.documentElement.scrollWidth<=innerWidth'),'มือถือไม่ล้น (สั่งการ)')
    if SH: p2.screenshot(path=SH+'/o_phone.png',full_page=True)
    p2.click('#nv1');ok(p2.evaluate('document.documentElement.scrollWidth<=innerWidth'),'มือถือไม่ล้น')
    with p2.expect_popup() as pop: p2.click('tr:has-text("1/69") [data-open]')
    q=pop.value;p2.wait_for_function("()=>document.getElementById('busy').hidden");ok(T("return T.tab('ประวัติการใช้งาน').rows.some(r=>r[3]=='เปิดไฟล์'&&r[2]=='Viewer')"),'Viewer เปิดไฟล์ผ่านเว็บ');ok(not p2.is_visible('#toast'),'เปิดไฟล์ไม่มีข้อความผิดพลาด',p2.inner_text('#toast') if p2.is_visible('#toast') else '');ok('drive.google.com' not in p2.inner_html('#list'),'ไม่มีลิงก์ Drive ในรายการ')
    if SH: p2.screenshot(path=SH+'/phone.png',full_page=True)
    c3,p3=ctx('thana_t',390,800);signin(p3,'thana_t');hub(p3);ok(p3.is_visible('#add') and not p3.is_visible('#gear'),'Editor');p3.click('tr:has-text("ครั้งที่ 1/69") [data-edit]');ok(not p3.is_visible('#del') and p3.locator('#link').count()==0,'Editor ลบประชุมไม่ได้ และไม่มีช่องลิงก์ในหน้าแก้ไข');p3.click('#cancel');p3.click('tr:has-text("ครั้งที่ 1/69") [data-up]');ok(p3.locator('[data-fx]').count()==0 and p3.is_visible('#fcA') and p3.is_visible('#fcR'),'Editor เพิ่มและแทนได้ เอาออกไม่ได้');ok(p3.evaluate('document.getElementById("fd").scrollWidth<=document.getElementById("fd").clientWidth'),'หน้าต่างไฟล์ไม่ล้นบนมือถือ')
    if SH: p3.screenshot(path=SH+'/files_phone.png')
    p3.click('#fdq')
    c4,p4=ctx('somchai_t');signin(p4,'somchai_t');p4.goto(U,referer=O+'/app/');p4.wait_for_function("()=>document.getElementById('lockh').textContent.includes('ไม่มีสิทธิ์')",timeout=9000);ok(not p4.is_visible('#sys'),'ไม่มีสิทธิ์เข้าไม่ได้')
    pg.evaluate("()=>App.signOut()");pg.wait_for_url(lambda u:'/recordmeeting/' not in u.split('?')[0],timeout=15000);ok('/recordmeeting/' not in pg.url.split('?')[0],'ออกจากระบบแล้วออกจากหน้านี้')
    ok(not errs,'ไม่มี error ในหน้า',errs[:6])
srv.kill();print(f'ผ่าน {n-len(bad)}/{n}');sys.exit(1 if bad else 0)
