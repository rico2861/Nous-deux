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
    for pg,n,e in ((A,'Richo','rw@t.com'),(B,'Nadia','nw@t.com')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached');await api(pg,'/auth/register',{'prenom':n,'email':e,'password':'motdepasse9','consent':True})
    g=(await api(A,'/games',{'mode':'who','maxPlayers':2}))[1]['game']['id']
    await A.goto(U+'/?game='+g);await A.wait_for_selector('#splash',state='detached');await A.wait_for_timeout(800)
    await B.goto(U+'/?game='+g);await B.wait_for_selector('#splash',state='detached');await A.wait_for_selector('.lv-intro')
    await A.screenshot(path='tests/e2e/shots/who_intro.png')
    await A.click('.lv-intro .btn');await B.wait_for_selector('.lv-intro');await B.click('.lv-intro .btn')
    plan=[(0,0),(1,0),(1,1),(0,0),(0,1),(1,1),(1,1),(0,None),(0,0),(1,1)]
    for r,(a,bb) in enumerate(plan):
        d=(await api(A,'/games/'+g))[1]['live']
        await A.wait_for_selector('button.lv-opt:not([disabled])',timeout=15000);await B.wait_for_selector('button.lv-opt:not([disabled])',timeout=15000)
        if r==0: await A.screenshot(path='tests/e2e/shots/who_open.png')
        if str(r) in d['cards'] or r==9: await A.screenshot(path=f'tests/e2e/shots/who_card{r}.png')
        # option k = rang du joueur : Richo (A) est le rang 0
        await A.locator('button.lv-opt').nth(a).click()
        if bb is not None: await B.locator('button.lv-opt').nth(bb).click()
        await A.wait_for_selector('.lv-reveal',timeout=12000)
        v=(await A.locator('.lv-verdict').inner_text()).replace('\n',' ')
        print('manche',r+1,d['cards'].get(str(r),''),'|',v[:70])
        if r==1:
            await B.fill('.lv-say-form .field','Tu boudes toujours, avoue !');await B.click('.lv-say-form .btn');await A.wait_for_timeout(1300)
            await A.screenshot(path='tests/e2e/shots/who_talk.png')
            await A.click('.lv-next');await B.click('.lv-next')
        elif r==4:
            await A.click('.lv-next');await B.click('.lv-next')
    await A.wait_for_selector('.lv-end',timeout=20000);await B.wait_for_selector('.lv-end');await A.wait_for_timeout(1800)
    await A.screenshot(path='tests/e2e/shots/who_end.png',full_page=True)
    d=(await api(A,'/games/'+g))[1]
    print('total',d['live']['score'],'titre',d['live']['title'],'stats',d['live']['stats'])
    for pg in (A,B): print('débordement',await pg.evaluate('document.documentElement.scrollWidth>innerWidth'))
    print('erreurs',errs[:4]);await b.close()
asyncio.run(main())
