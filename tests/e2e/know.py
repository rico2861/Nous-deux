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
    for pg,n,e in ((A,'Richo','rk@t.com'),(B,'Nadia','nk@t.com')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached');await api(pg,'/auth/register',{'prenom':n,'email':e,'password':'motdepasse9','consent':True})
    g=(await api(A,'/games',{'mode':'know','maxPlayers':2}))[1]['game']['id']
    await A.goto(U+'/?game='+g);await A.wait_for_selector('#splash',state='detached');await A.wait_for_timeout(800)
    await B.goto(U+'/?game='+g);await B.wait_for_selector('#splash',state='detached');await A.wait_for_selector('.lv-intro')
    await A.click('.lv-intro .btn');await B.wait_for_selector('.lv-intro');await B.click('.lv-intro .btn')
    plan=[(1,1,False),(0,2,False),(3,3,False),(2,2,True),(0,0,False),(1,1,False)]
    for r,(ans,guess,hint) in enumerate(plan):
        C,Gp=(A,B) if r%2==0 else (B,A)
        await C.wait_for_selector('.lv-opts button.lv-opt:not([disabled])',timeout=20000)
        if r==0: await B.screenshot(path='tests/e2e/shots/kn_wait.png'); await A.screenshot(path='tests/e2e/shots/kn_answer.png')
        await C.locator('.lv-opts button.lv-opt').nth(ans).click()
        await Gp.wait_for_selector('.lv-opts button.lv-opt:not([disabled])',timeout=20000)
        if hint:
            await Gp.click('.lv-next'); await Gp.wait_for_timeout(700); await Gp.screenshot(path='tests/e2e/shots/kn_hint.png')
        await Gp.locator('.lv-opts button.lv-opt').nth(guess).click()
        await A.wait_for_selector('.lv-verdict',timeout=15000)
        print('manche',r+1,'|',(await A.locator('.lv-verdict').inner_text()).replace('\n',' ')[:80])
        if r==2: await A.wait_for_timeout(400); await A.screenshot(path='tests/e2e/shots/kn_reveal.png')
        await A.wait_for_selector('.lv-verdict',state='detached',timeout=15000)
    await A.wait_for_selector('.lv-open',timeout=20000);await B.wait_for_selector('.lv-open')
    await A.screenshot(path='tests/e2e/shots/kn_open.png')
    for pg,own,gs in ((A,'Griot','lambi'),(B,'Lambi en sauce','le griot')):
        f=pg.locator('.lv-open .field'); await f.nth(0).fill(own); await f.nth(1).fill(gs); await pg.click('.lv-open .btn')
    await B.wait_for_selector('.lv-opts.n3 button',timeout=15000); await B.screenshot(path='tests/e2e/shots/kn_judge.png')
    await B.locator('.lv-opts.n3 button').nth(1).click()
    await A.wait_for_selector('.lv-nv-rows',timeout=15000); await A.wait_for_timeout(500); await A.screenshot(path='tests/e2e/shots/kn_final.png')
    await A.click('.lv-next'); await B.click('.lv-next')
    await A.wait_for_selector('.lv-end',timeout=20000); await A.wait_for_timeout(1000); await A.screenshot(path='tests/e2e/shots/kn_end.png',full_page=True)
    d=(await api(A,'/games/'+g))[1]; print('scores',d['live']['score']['per'],'titre',d['live']['title'])
    for pg in (A,B): print('débordement',await pg.evaluate('document.documentElement.scrollWidth>innerWidth'))
    print('erreurs',errs[:4]);await b.close()
asyncio.run(main())
