import asyncio
from playwright.async_api import async_playwright
U='http://localhost:4600'
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch();errs=[]
    async def ctx(w,h,n):
        c=await b.new_context(viewport={'width':w,'height':h},has_touch=True);pg=await c.new_page();pg.on('pageerror',lambda e:errs.append(n+':'+str(e)));return pg
    async def api(pg,path,body=None):
        return await pg.evaluate("""async([p,b])=>{const r=await fetch('/api'+p,{method:b?'POST':'GET',headers:b?{'content-type':'application/json'}:{},body:b?JSON.stringify(b):undefined});return [r.status, await r.json()]}""",[path,body])
    A=await ctx(390,844,'A');B=await ctx(360,740,'B')
    for pg,n,e in ((A,'Richo','rh@t.com'),(B,'Nadia','nh@t.com')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached');await api(pg,'/auth/register',{'prenom':n,'email':e,'password':'motdepasse9','consent':True});await api(pg,'/profile/adult',{'confirm':True})
    g=(await api(A,'/games',{'mode':'wyrhot','maxPlayers':2}))[1]['game']['id']
    await A.goto(U+'/?game='+g);await A.wait_for_selector('#splash',state='detached');await A.wait_for_timeout(800)
    await B.goto(U+'/?game='+g);await B.wait_for_selector('#splash',state='detached');await A.wait_for_selector('.lv-intro')
    await A.locator('.lv-level').nth(2).click(); await A.screenshot(path='tests/e2e/shots/wy_intro.png'); await A.click('.lv-intro .btn.full')
    await B.wait_for_selector('.lv-level'); await B.locator('.lv-level').nth(1).click(); await B.click('.lv-intro .btn.full')
    plan=[(0,0,0,0,0,0),(1,1,1,0,1,0),(0,1,0,1,0,0),'skip',(1,1,1,1,1,0),'lower',(0,0,0,0,1,0),(1,0,0,1,1,1)]
    for r,x in enumerate(plan):
        await A.wait_for_selector('.lv-hot .lv-q',timeout=25000)
        tag=await A.locator('.lv-q .tag').inner_text()
        if x=='skip':
            await B.wait_for_selector('.lv-consent .link'); await B.locator('.lv-consent .link').nth(0).click()
        elif x=='lower':
            await A.locator('.lv-consent .link').nth(1).click()
        else:
            cr,pr,br,cn,pn,bn=x
            for pg,c,pp,bt in ((A,cr,pr,br),(B,cn,pn,bn)):
                await pg.wait_for_selector('.lv-opts.n2 button.lv-opt:not([disabled])',timeout=15000)
                await pg.locator('.lv-opts.n2').nth(0).locator('button').nth(c).click()
                await pg.locator('.lv-opts.n2').nth(1).locator('button').nth(pp).click()
                if bt: await pg.click('.lv-nv-bluff input')
                if r==1 and pg==A: await A.screenshot(path='tests/e2e/shots/wy_open.png')
                await pg.click('.lv .btn.full')
        await A.wait_for_selector('.lv-reveal',timeout=15000)
        print('manche',r+1,tag,'|',(await A.locator('.lv-reveal').inner_text()).replace('\n',' ')[60:190])
        if r==4: await A.wait_for_timeout(500); await A.screenshot(path='tests/e2e/shots/wy_reveal.png')
        await A.wait_for_selector('.lv-reveal',state='detached',timeout=15000)
    await A.wait_for_selector('.lv-end',timeout=15000); await A.wait_for_timeout(1000); await A.screenshot(path='tests/e2e/shots/wy_end.png',full_page=True)
    d=(await api(A,'/games/'+g))[1]; print('scores',d['live']['score']['per'],'titre',d['live']['title'])
    for pg in (A,B): print('débordement',await pg.evaluate('document.documentElement.scrollWidth>innerWidth'))
    print('erreurs',errs[:4]);await b.close()
asyncio.run(main())
