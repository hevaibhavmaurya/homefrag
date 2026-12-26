"""Render the test range with each weapon and verify reload and action poses."""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    p=b.new_page(viewport={'width':1100,'height':510})
    p.set_default_timeout(90000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto('http://localhost:3000/?test=arena')
    p.wait_for_function('!!window.homefrag')
    p.evaluate('homefrag.manual=true')
    p.click('#range')
    p.wait_for_function("homefrag.game.state==='play'")
    p.evaluate("window.advance=(frames)=>{for(let i=0;i<frames;i++)homefrag.game.step(1/60);homefrag.tick(.016)};advance(220)")
    p.screenshot(path='/tmp/Range.png')
    for i in [3,0,1,2,4,5]:
        p.evaluate("""i=>{
          const g=homefrag.game
          g.switchGun(i,true)
          advance(65)
          g.gun.ammo=2
          g.reload()
          advance(Math.floor(g.reloadMax*30))
        }""",i)
        assert p.evaluate("""()=>{
          const g=homefrag.game.gun
          return g.magazine.visible&&g.magazine.position.y<-.001&&g.support.position.y<-.04
        }"""),i
        if i==3:p.screenshot(path='/tmp/Reload.png')
        if i==4:
            p.evaluate('advance(17)')
            assert p.evaluate('homefrag.game.gun.ammo===3')
            p.evaluate('homefrag.game.press();advance(1);homefrag.game.release()')
            assert p.evaluate('homefrag.game.gun.ammo===2 && !homefrag.game.reloading')
        p.evaluate('advance(190)')
        assert p.evaluate('!homefrag.game.reloading')
    assert not errors,errors
    print('Six weapon rigs, interrupted shotgun reload and hand poses passed')
    b.close()
