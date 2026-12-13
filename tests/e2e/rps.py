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
    for pg,n,e in ((A,'Richo','rr2@t.com'),(B,'Nadia','nr2@t.com')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached');await api(pg,'/auth/register',{'prenom':n,'email':e,'password':'motdepasse9','consent':True})
    g=(await api(A,'/games',{'mode':'rps','maxPlayers':2}))[1]['game']['id']
    await A.goto(U+'/?game='+g);await A.wait_for_selector('#splash',state='detached');await A.wait_for_timeout(800)
    await B.goto(U+'/?game='+g);await B.wait_for_selector('#splash',state='detached');await A.wait_for_selector('.lv-intro')
    await A.click('.lv-intro .btn');await B.wait_for_selector('.lv-intro');await B.click('.lv-intro .btn')
    plan=[(1,0),(0,0),(2,1),(0,None),(1,2),(2,0),(0,1),(1,1),(2,2)]
    k=0
    for a,bb in plan:
        try: await A.wait_for_selector('button.lv-hand:not([disabled])',timeout=12000)
        except: break
        if k==0: await A.screenshot(path='tests/e2e/shots/rps_open.png')
        await A.locator('button.lv-hand').nth(a).click()
        if bb is not None: await B.wait_for_selector('button.lv-hand:not([disabled])'); await B.locator('button.lv-hand').nth(bb).click()
        await A.wait_for_selector('.lv-rps-reveal',timeout=8000)
        if k==0: await A.wait_for_timeout(500); await A.screenshot(path='tests/e2e/shots/rps_reveal.png')
        print('coup',k+1,'|',(await A.locator('.lv-rps-reveal .lv-verdict').inner_text()).replace('\n',' '))
        k+=1
        await A.wait_for_selector('.lv-rps-reveal',state='detached',timeout=8000)
        if await A.locator('.lv-end').count(): break
    await A.wait_for_selector('.lv-end',timeout=10000); await A.wait_for_timeout(1000); await A.screenshot(path='tests/e2e/shots/rps_end.png',full_page=True)
    d=(await api(A,'/games/'+g))[1]; print('scores',d['live']['score']['per'],'titre',d['live']['title'],'flip',d['live'].get('flip'))
    for pg in (A,B): print('débordement',await pg.evaluate('document.documentElement.scrollWidth>innerWidth'))
    print('erreurs',errs[:4]);await b.close()
asyncio.run(main())
