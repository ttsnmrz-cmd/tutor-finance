"""Run from classroom-app after building the fixture. No Daily connection."""
from shutil import which
import subprocess
from playwright.sync_api import sync_playwright

server = subprocess.Popen(['node', '--input-type=module', '-e', """
import {serve} from './tests/staging/video-server.mjs';
const {session}=serve({dir:process.env.PP149_OUT||'/tmp/pp149-output',start:Date.now()+360000});
process.stdin.on('data',()=>session.reschedule(Date.now()+300000));
"""], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
try:
    accounts = dict(server.stdout.readline().split() for _ in range(2))
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which('chromium'),
                                     args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
        outside, joins = [], []
        def guard(route):
            url = route.request.url
            if not url.startswith('http://127.0.0.1:'):
                outside.append(url)
                return route.abort()
            if url.endswith('/join'):
                joins.append(True)
            route.continue_()
        def account(role,width):
            p = browser.new_page(viewport={'width':width,'height':900})
            p.set_default_timeout(4500)
            p.route('**/*',guard)
            p.add_init_script('''window.calls=[];
window.devices=[];
window.audioRequests=[];
const capture=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
navigator.mediaDevices.getUserMedia=async constraints=>{
 if(constraints.audio)audioRequests.push(constraints.audio);
 const stream=await capture(constraints);
 devices.push(...stream.getTracks());
 return stream;
};
''')
            p.on('pageerror',lambda e: print('page error',e))
            p.goto(accounts[role])
            p.wait_for_selector('[data-role='+role+']')
            return p
        t,s = account('teacher',1440),account('student',820)
        def click(p,label):
            p.get_by_role('button',name=label,exact=True).click()
        def wait_until(p,condition):
            # Playwright's wait_for_function uses eval, blocked by the fixture CSP.
            for _ in range(90):
                if p.evaluate(condition):
                    return
                p.wait_for_timeout(50)
            raise AssertionError(condition)
        def idle(p):
            wait_until(p,'devices.every(t=>t.readyState==="ended")')
        def join(p):
            click(p,'Войти в звонок')
            p.wait_for_selector('.pp149-leave')
        assert t.request.post(t.url+'join').status==403
        for p in (t,s):
            assert not p.locator('.pp149-panel').count()
        server.stdin.write('reschedule\n')
        server.stdin.flush()
        from base64 import b64decode
        def settings():
            click(t,'Настройки видео')
            t.wait_for_selector('.pp149-settings button[aria-pressed=true]')
        def apply_background():
            click(t,'Применить')
            t.wait_for_selector('.pp149-settings',state='detached')
        settings()
        png=b64decode(t.evaluate("document.createElement('canvas').toDataURL().split(',')[1]"))
        t.locator('.pp149-settings input[type=file]').set_input_files({'name':'test.png','mimeType':'image/png','buffer':png})
        loaded='document.querySelector("img.pp149-bg-preview")?.naturalWidth>0'
        wait_until(t,loaded)
        apply_background()
        t.reload()
        settings()
        wait_until(t,loaded)
        click(t,'Размытие')
        click(t,'Отмена')
        wait_until(t,loaded)
        click(t,'Без эффекта')
        apply_background()
        t.reload()
        settings()
        assert t.locator('.pp149-settings button[aria-pressed=true]').inner_text()=='Без эффекта'
        click(t,'Размытие')
        apply_background()
        t.reload()
        t.wait_for_selector('.pp149-panel')
        assert t.evaluate('devices.length===0 && calls.length===0') and not joins and not outside
        for p in (t,s):
            click(p,'Проверить камеру и микрофон')
            p.wait_for_selector('meter')
            assert p.evaluate('devices.length===2 && calls.length===0')
            assert p.evaluate('audioRequests[0].noiseSuppression === true && audioRequests[0].echoCancellation === true')
            click(p,'Остановить проверку')
            idle(p)
            assert not p.locator('.lab149-nav').count()
        t.once('dialog',lambda d:d.dismiss())
        click(t,'Начать урок')
        assert not s.locator('.lab149-nav').count()
        t.on('dialog',lambda d:d.accept())
        click(t,'Начать урок')
        for p in (t,s):
            p.wait_for_selector('.lab149-nav')
            assert p.evaluate('calls.length===0')
        assert not joins and not outside
        assert s.evaluate('!window.DailyIframe')
        s.evaluate('''() => {
          window.savedCapture=navigator.mediaDevices.getUserMedia;
          navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError')};
        }''')
        click(s,'Проверить камеру и микрофон')
        s.wait_for_selector('.pp149-error')
        click(s,'Дальше')
        click(s,'Назад')
        s.evaluate('() => {navigator.mediaDevices.getUserMedia=window.savedCapture}')
        assert not joins
        join(t)
        assert s.evaluate('calls.length===0')
        join(s)
        for p in (t,s):
            buttons = p.locator(".pp149-tools button")
            assert buttons.count() == (4 if p is t else 5)
            height=p.locator('.pp149-panel').bounding_box()['height']
            print('active panel',p.viewport_size['width'],height)
            assert height <= 184
            assert not p.locator(".pp149-self").count()
            if p is t:
                click(p,'Настройки видео')
                p.locator(".pp149-eye").click()
                assert not p.locator('.pp149-settings').count()
                p.locator(".pp149-self").wait_for()
                click(p,'Настройки видео')
                p.locator(".pp149-eye").click()
            else:
                click(p,'Показать своё видео')
                p.locator(".pp149-self").wait_for()
                assert p.evaluate('!calls[0].localVideo() && calls.length===1 && !calls[0].closed')
                click(p,'Скрыть своё видео')
            assert not p.locator('.pp149-settings').count()
            assert not p.locator(".pp149-self").count()
            boxes = [b.bounding_box() for b in buttons.all()]
            assert all(b["x"] == boxes[0]["x"] for b in boxes)
            assert all(a["y"] + a["height"] <= b["y"] for a,b in zip(boxes, boxes[1:]))
            click(p,'Микрофон')
            wait_until(p,'audioRequests.length === 2 && audioRequests[1].noiseSuppression === true && audioRequests[1].echoCancellation === true')
            p.evaluate('void (calls[0].updateInputSettings=async ({video})=>{calls[0].effect=video.processor.type})')
            click(p,'Камера')
            if p is t:
                wait_until(p,"calls[0].effect==='background-blur'")
                settings()
                click(t,'Без эффекта')
                apply_background()
                assert t.evaluate("calls[0].effect==='none' && !calls[0].closed")
                assert t.evaluate("document.activeElement.matches('.pp149-tools [aria-expanded=false]')")
            else:
                assert p.evaluate('!calls[0].effect')
                # The eye controls only the local overlay; the exact camera track stays live.
                p.evaluate("window.beforeEye=calls[0].participants().self.tracks.video.track; window.beforeMic=calls[0].participants().self.tracks.audio.track")
                frame=p.locator('.pp149-tiles>.pp149-tile:first-child').bounding_box()
                click(p,'Показать своё видео')
                p.wait_for_selector('.pp149-self video:not([hidden])')
                assert p.evaluate("document.querySelector('.pp149-self video').srcObject.getVideoTracks()[0]===beforeEye")
                overlay=p.locator('.pp149-self').bounding_box()
                assert overlay['y'] >= frame['y'] and overlay['y']+overlay['height'] <= frame['y']+frame['height']
                assert p.locator('.pp149-tiles>.pp149-tile:first-child').bounding_box()==frame
                click(p,'Скрыть своё видео')
                assert not p.locator('.pp149-self').count()
                assert p.evaluate("calls[0].localVideo() && beforeEye.readyState==='live' && calls[0].participants().self.tracks.video.track===beforeEye && calls[0].participants().self.tracks.audio.track===beforeMic && calls.length===1 && !calls[0].closed")
            click(p,'Настройки видео')
            click(p,'Свернуть видео')
            click(p,'Дальше')
            click(p,'Развернуть видео')
            assert p.evaluate('calls.length===1 && !calls[0].closed')
        click(s,'Положить трубку')
        idle(s)
        assert s.evaluate('calls[0].closed') and t.evaluate('!calls[0].closed')
        click(s,'Назад')
        join(s)
        s.reload()
        s.wait_for_selector('.lab149-nav')
        assert s.evaluate('calls.length===0') and len(joins)==3
        join(s)
        click(s,'Камера')
        click(t,'Положить трубку')
        idle(t)
        assert s.evaluate('!calls[0].closed')
        join(t)
        click(t,'Микрофон')
        click(t,'Завершить урок')
        for p in (t,s):
            p.get_by_text('Урок завершён',exact=True).wait_for()
            idle(p)
            assert p.evaluate('calls.every(c=>c.closed)')
            assert not p.locator('.pp149-panel').count()
        assert len(joins)==5 and not outside
        print('PASS desktop/tablet, two isolated accounts, local preview, Start, explicit join, hang up, rejoin, reload, Finish, no external traffic')
        browser.close()
finally:
    server.terminate()
    server.wait()
