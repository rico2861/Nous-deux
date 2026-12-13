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
    for pg,n,e in ((A,'Richo','rn2@t.com'),(B,'Nadia','nn2@t.com')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached');await api(pg,'/auth/register',{'prenom':n,'email':e,'password':'motdepasse9','consent':True})
    g=(await api(A,'/games',{'mode':'never','maxPlayers':2}))[1]['game']['id']
    await A.goto(U+'/?game='+g);await A.wait_for_selector('#splash',state='detached');await A.wait_for_timeout(800)
    await B.goto(U+'/?game='+g);await B.wait_for_selector('#splash',state='detached');await A.wait_for_selector('.lv-intro')
    await A.screenshot(path='tests/e2e/shots/nv_intro.png')
    await A.click('.lv-intro .btn');await B.wait_for_selector('.lv-intro');await B.click('.lv-intro .btn')
    # [vérité R (0 déjà fait / 1 jamais), bluff R, vérité N, bluff N, R croit ?, N croit ?]
    plan=[(0,0,1,0,1,1),(1,1,0,0,1,1),(0,0,0,1,0,1),(1,0,1,0,0,1),(0,1,1,1,1,0),(1,0,None,0,None,1),(0,0,1,0,1,0),(1,1,0,0,1,1)]
    for r,(tr,br,tn,bn,jr,jn) in enumerate(plan):
        for pg,t,bl in ((A,tr,br),(B,tn,bn)):
            if t is None: continue
            await pg.wait_for_selector('.lv-nv-bluff',timeout=20000)
            await pg.locator('button.lv-opt').nth(t).click()
            if bl: await pg.click('.lv-nv-bluff input')
            if r==1 and pg==A: await A.screenshot(path='tests/e2e/shots/nv_announce.png')
            await pg.click('.lv .btn.full')
        for pg,jj in ((A,jr),(B,jn)):
            if jj is None: continue
            await pg.wait_for_selector('.lv-claim',timeout=25000)
            if r==1 and pg==B: await B.screenshot(path='tests/e2e/shots/nv_judge.png')
            await pg.locator('button.lv-opt').nth(0 if jj else 1).click()
        await A.wait_for_selector('.lv-nv-rows',timeout=25000)
        rows=(await A.locator('.lv-nv-rows').inner_text()).replace('\n',' ')
        print('manche',r+1,'|',rows[:150])
        if r==1:
            await B.fill('.lv-say-form .field','Bien joué… mais je te surveille.');await B.click('.lv-say-form .btn');await A.wait_for_timeout(1300)
            await A.screenshot(path='tests/e2e/shots/nv_reveal.png')
        await A.click('.lv-next');await B.wait_for_selector('.lv-next');await B.click('.lv-next')
    await A.wait_for_selector('.lv-end',timeout=20000);await B.wait_for_selector('.lv-end');await A.wait_for_timeout(1200)
    await A.screenshot(path='tests/e2e/shots/nv_end.png',full_page=True)
    d=(await api(A,'/games/'+g))[1]
    print('scores',d['live']['score']['per'],'titre',d['live']['title'],'gagnant',d['live']['stats']['winner']==d['live']['players'][0])
    for pg in (A,B): print('débordement',await pg.evaluate('document.documentElement.scrollWidth>innerWidth'))
    print('erreurs',errs[:4]);await b.close()
asyncio.run(main())
