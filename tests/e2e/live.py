import asyncio, random
from playwright.async_api import async_playwright
U='http://localhost:4600'
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch();errs=[]
    async def ctx(w,h,n):
        c=await b.new_context(viewport={'width':w,'height':h},has_touch=True);pg=await c.new_page();pg.on('pageerror',lambda e:errs.append(n+':'+str(e)));return pg
    async def api(pg,path,body=None):
        return await pg.evaluate("""async([p,b])=>{const r=await fetch('/api'+p,{method:b?'POST':'GET',headers:b?{'content-type':'application/json'}:{},body:b?JSON.stringify(b):undefined});return r.json()}""",[path,body])
    A=await ctx(390,844,'A');B=await ctx(360,740,'B')
    for pg,n in ((A,'A'),(B,'B')):
        async def onr(r, n=n):
            if '/action' in r.url:
                try: t=await r.text()
                except: t=''
                if r.status!=200: print('ACTION',n,r.status,t[:100])
        pg.on('response', lambda r, onr=onr: asyncio.ensure_future(onr(r)))
    for pg,n,e in ((A,'Richo','r6@t.com'),(B,'Nadia','n6@t.com')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached');await api(pg,'/auth/register',{'prenom':n,'email':e,'password':'motdepasse9','consent':True})
    g=(await api(A,'/games',{'mode':'tot','maxPlayers':2}))['game']['id']
    await A.goto(U+'/?game='+g);await A.wait_for_selector('#splash',state='detached');await A.wait_for_timeout(800)
    await B.goto(U+'/?game='+g);await B.wait_for_selector('#splash',state='detached');await B.wait_for_timeout(1500);await A.wait_for_timeout(1200)
    await A.screenshot(path='tests/e2e/shots/lv_intro.png')
    await A.click('.lv-intro .btn');await B.wait_for_timeout(500);await B.click('.lv-intro .btn')
    await A.wait_for_timeout(1200);await A.screenshot(path='tests/e2e/shots/lv_count.png')
    rounds=0
    for r in range(11):
        try: await A.wait_for_selector('button.lv-opt:not([disabled])',timeout=15000)
        except Exception as e:
            await A.screenshot(path='tests/e2e/shots/lv_fail.png'); d=await api(A,'/games/'+g); print('FAIL r',r,d['live']['phase'],d['live']['round'],d['live']['answered'],d['live']['mine']); raise
        await B.wait_for_selector('button.lv-opt:not([disabled])',timeout=15000)
        if r==0: await A.screenshot(path='tests/e2e/shots/lv_open.png')
        n=await A.locator('button.lv-opt').count()
        ca=0 if r%3!=2 else 1; cb=0
        await A.locator('button.lv-opt').nth(ca).click()
        if r==1: await A.wait_for_timeout(300);await A.screenshot(path='tests/e2e/shots/lv_waiting.png')
        if r!=6: await B.locator('button.lv-opt').nth(cb).click()
        await A.wait_for_selector('.lv-reveal',timeout=12000)
        if r in (1,6): await A.wait_for_timeout(700);await A.screenshot(path=f'tests/e2e/shots/lv_reveal{r}.png')
        if r==1: await B.click('.lv-emo >> nth=3');await A.wait_for_timeout(1300);print('réaction vue par Richo :',await A.locator('.lv-got').count())
        rounds+=1
        print('manche',r+1,'options',n, 'verdict', (await A.locator('.lv-verdict').inner_text())[:60].replace('\n',' '))
        if r==9: await A.wait_for_selector('.lv-banner.final',timeout=8000);await A.screenshot(path='tests/e2e/shots/lv_final_banner.png')
    await A.wait_for_selector('.lv-end',timeout=15000);await B.wait_for_selector('.lv-end',timeout=15000);await A.wait_for_timeout(1800)
    await A.screenshot(path='tests/e2e/shots/lv_end.png',full_page=True);await B.screenshot(path='tests/e2e/shots/lv_end_b.png')
    print('total A',await A.locator('.lv-big').inner_text(),'| B',await B.locator('.lv-big').inner_text())
    print('titre',await A.locator('.lv-title').inner_text())
    d=await api(A,'/games/'+g);print('statut',d['game']['status'],'score serveur',d['live']['score'])
    for pg in (A,B): print('débordement',await pg.evaluate('document.documentElement.scrollWidth>innerWidth'))
    print('erreurs',errs[:4]);await b.close()
asyncio.run(main())
