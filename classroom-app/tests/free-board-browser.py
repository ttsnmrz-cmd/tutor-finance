"""Run against Vite with a local Chromium executable as argument."""
import sys
from playwright.sync_api import sync_playwright

lines = ['Hello!', 'Can I help you find something for your trip to the mountains?',
         'Yes, please.', 'Do you have this warm waterproof jacket in a slightly larger size?',
         'Size eight.', 'What about this one? Would you like to try it on?',
         'Where is the changing room?', 'Over there.', 'What do you think?',
         'It looks great on you, and it will keep you warm even in the middle of winter.',
         'Perfect!', 'Then I’ll take it. Thank you very much for helping me today.']
check = """() => {
 const cards = [...document.querySelectorAll('.pp-board-anchors>button')];
 const boxes = cards.map(c=>{
  const r=c.getBoundingClientRect(), b=c.querySelector('.pp-board-number').getBoundingClientRect();
  for(const el of [c,c.querySelector('.pp-board-copy')]){
   if(el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1||
      /scroll|auto/.test(getComputedStyle(el).overflow))throw Error('overflow '+el.textContent);
  }
  if(b.left<r.left||b.top<r.top||b.right>r.right||b.bottom>r.bottom)throw Error("badge outside card");
  return {x:r.left,y:r.top,r:r.right,d:r.bottom};
 });
 if(boxes.length!==12)throw Error('missing cards');
 for(const [i,a] of boxes.entries())for(const b of boxes.slice(i+1)){
  if(a.x<b.r&&a.r>b.x&&a.y<b.d&&a.d>b.y)throw Error('overlap '+i);
 }
 const root=document.documentElement;
 const scroll=document.querySelector('.pp-board-scroll');
 if(root.scrollWidth>root.clientWidth||scroll.scrollWidth>scroll.clientWidth+1)throw Error('horizontal scroll');
 if(new Set(cards.map(el=>el.offsetWidth)).size<2)throw Error('fixed width');
 return boxes.length;
}"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=sys.argv[1],args=['--no-sandbox'])
    for width in [1366,768]:
        for theme in ['light','dark']:
            page=browser.new_page(viewport={'width':width,'height':950})
            page.set_default_timeout(12000)
            page.goto('http://127.0.0.1:8778/tests/staging/free-board.fixture.html')
            page.evaluate("theme=>document.documentElement.dataset.theme=theme",theme)
            page.locator('textarea').first.fill('\n'.join(lines))
            tools=page.locator('.pp-board-tools button')
            assert tools.count()==2
            page.locator('.pp-board-patterns [data-pattern=grid]').click()
            assert page.locator('.pp-board').get_attribute('data-pattern')=='grid'
            page.locator('.pp-board-gutter button').first.click()
            assert page.locator('.pp-tone-menu button').count()==5
            page.locator('.pp-tone-menu [data-color=blue]').click()
            for full in [False,True]:
                if full:
                    tools.last.click()
                    page.wait_for_function('!!document.fullscreenElement')
                for i in range(4):
                    if i: tools.first.click()
                    page.evaluate('document.fonts.ready')
                    page.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
                    page.evaluate(check)
                    numbers=page.locator('.pp-board-anchors>button').evaluate_all("""cards => Object.fromEntries(cards.map(c=>[
                        c.querySelector('.pp-board-copy').textContent, c.querySelector('.pp-board-number').textContent]))""")
                    assert numbers=={line:str(i) for i,line in enumerate(lines,1)}
                    assert page.get_by_text('Hello!',exact=True).locator('..').get_attribute('data-tone')=='blue'
                tools.nth(1).hover()
                page.locator('[role=tooltip]').wait_for()
                print(width,theme,full,'OK',flush=True)
            page.close()
    page=browser.new_page(viewport={"width":1100,"height":920})
    page.goto("http://127.0.0.1:8778/tests/staging/free-board.fixture.html?preview")
    page.evaluate("document.documentElement.dataset.theme='light'")
    page.locator(".pp-board").wait_for()
    assert page.locator(".mb-preview-text-size,.pp-board-add").count()==0
    assert page.locator(".pp-board-tools button").count()==2
    assert page.locator(".mb-student-body").bounding_box()["width"]-page.locator(".pp-board").bounding_box()["width"]<20
    labels = "buttons => buttons.map(b => b.getAttribute('aria-label'))"
    expected = page.locator(".pp-board-tools button").evaluate_all(labels)
    for role in ["teacher", "student"]:
        page.goto(f"http://127.0.0.1:8778/tests/staging/free-board.fixture.html?live&{role}")
        page.locator(".pp-board").wait_for()
        assert page.locator(".pp-board-tools button").evaluate_all(labels) == expected, role
        assert page.locator(".pp-board-add").count() == 0
        print(role, "matches preview")
    for ratio in [2/3,1,16/9]:
        page.goto(f'http://127.0.0.1:8778/tests/staging/free-board.fixture.html?ratio={ratio}')
        page.locator('textarea').first.fill('London\nCovent Garden Market\nHyde Park')
        page.wait_for_function("document.querySelector('.mb-gallery-image')?.naturalWidth>0")
        assert page.locator('.mb-gallery-image').bounding_box()['height']<=160
        rect=page.locator('[data-photo]>.pp-board').bounding_box()
        assert abs(rect['width']/rect['height']-ratio)<.01
        assert page.locator('.pp-board-anchors button').first.evaluate("e=>getComputedStyle(e).fontSize")=='17px'
        print('Background OK',ratio)
    # Each edge is reachable even with a wider, taller neighbour.
    page.set_viewport_size({'width':1280,'height':1400})
    for suffix in ['', '?ratio=1.5']:
        page.goto('http://127.0.0.1:8778/tests/staging/free-board.fixture.html'+suffix)
        page.locator('textarea').first.fill('Waterloo Bridge\nCovent Garden Market and the Royal Opera House in London\nHyde Park')
        if suffix:
            page.locator('[data-photo]').wait_for()
        board=page.locator('.pp-board')
        board.scroll_into_view_if_needed()
        card=page.get_by_text('Waterloo Bridge',exact=True).locator('..')
        for right,bottom in [(True,True),(False,True),(False,False),(True,False)]:
            card.hover()
            page.mouse.down()
            bounds=board.bounding_box()
            page.mouse.move(bounds['x']+(bounds['width'] if right else 0),bounds['y']+(bounds['height'] if bottom else 0))
            page.mouse.up()
            r=card.bounding_box()
            assert card.locator('.pp-board-number').inner_text()=='1'
            assert abs((r['x']+r['width']-bounds['width'] if right else r['x'])-bounds['x'])<=1
            assert abs((r['y']+r['height']-bounds['height'] if bottom else r['y'])-bounds['y'])<=1
        print('Four corners OK',suffix)
