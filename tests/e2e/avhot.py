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
    for pg,n,e in ((A,'Richo','rh1@t.com'),(B,'Nadia','nh1@t.com')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached');await api(pg,'/auth/register',{'prenom':n,'email':e,'password':'motdepasse9','consent':True});await api(pg,'/profile/adult',{'confirm':True})
    g=(await api(A,'/games',{'mode':'avhot','maxPlayers':2}))[1]['game']['id']
    await A.goto(U+'/?game='+g);await A.wait_for_selector('#splash',state='detached');await A.wait_for_timeout(800)
    await B.goto(U+'/?game='+g);await B.wait_for_selector('#splash',state='detached');await A.wait_for_selector('.lv-intro')
    await A.screenshot(path='tests/e2e/shots/av_intro.png')
    await A.locator('.lv-level').nth(2).click();await A.screenshot(path='tests/e2e/shots/av_levels.png');await A.click('.lv-intro .btn.full');await B.wait_for_selector('.lv-intro');await B.locator('.lv-level').nth(2).click();await B.click('.lv-intro .btn.full')
    P={'A':A,'B':B}
    async def live(pg): return (await api(pg,'/games/'+g))[1]['live']
    ids=(await live(A))['players']; who={ids[0]:'A',ids[1]:'B'}
    picks=['action','verite','wheel','verite','action','wheel']
    for r in range(6):
        L=await live(A); pl=P[who[L['pub']['player']]]
        await pl.wait_for_selector('.lv-tv-pick button:not([disabled])',timeout=20000)
        if r==0: await pl.screenshot(path='tests/e2e/shots/av_pick.png')
        await pl.locator('.lv-tv-pick button').nth({'verite':0,'action':1,'wheel':2}[picks[r]]).click()
        await pl.wait_for_timeout(1300)
        L=await live(A); tv=L['pub']['tv']; w=P[who[tv['writer']]]
        await w.wait_for_selector('.lv-ideas .chip',timeout=15000)
        if r==4:
            await w.screenshot(path='tests/e2e/shots/av_write_hot.png')
            await w.click('text=Baisser l\'intensité'); await w.wait_for_timeout(1500)
            print('après baisse : palier', (await live(A))['roundTier'], 'peut encore baisser', (await live(A))['canLower'])
            await w.wait_for_selector('.lv-ideas .chip',timeout=15000)
        if r==0: await w.screenshot(path='tests/e2e/shots/av_write.png')
        await w.locator('.lv-ideas .chip').nth(0).click(); await w.click('.lv-open .btn.full')
        await w.wait_for_timeout(1300)
        for d in tv['doers']:
            dp=P[who[d]]
            if tv['kind']=='action':
                await dp.wait_for_selector('.photo-pick input[type=file]',state='attached',timeout=15000)
                await dp.set_input_files('.photo-pick input[type=file]','tests/e2e/fixtures/photo.jpg'); await dp.wait_for_selector('.preview img',timeout=10000)
                await dp.click('.photo-pick .btn.full')
            else:
                await dp.wait_for_selector('.lv-open textarea',timeout=15000)
                if r==1: await dp.screenshot(path='tests/e2e/shots/av_answer.png')
                await dp.fill('.lv-open textarea','Ouvrir un petit restaurant à Jacmel'); await dp.click('.lv-open .btn.full')
        await A.wait_for_timeout(1500)
        L=await live(A)
        if L['phase']=='open' and L['step']==3:
            for d in tv['doers']:
                v = tv['writer'] if not tv['duel'] else [x for x in tv['doers'] if x!=d][0]
                vp=P[who[v]]; await vp.wait_for_selector('.lv-tv-judge .lv-opt',timeout=10000)
                if r==0: await vp.screenshot(path='tests/e2e/shots/av_judge.png')
                await vp.locator('.lv-tv-judge .lv-opt').nth(0).click(); await vp.wait_for_timeout(600)
        await A.wait_for_selector('.lv-reveal',timeout=15000); await A.wait_for_timeout(800)
        if r==0: await A.screenshot(path='tests/e2e/shots/av_reveal.png',full_page=True)
        print('tour',r+1,picks[r],'→',('duel' if tv['duel'] else tv['kind'])+(' surprise' if tv['swap'] else ''),'|',(await A.locator('.lv-reveal').inner_text()).replace('\n',' ')[:110])
        await A.click('.lv-next'); await B.wait_for_selector('.lv-next'); await B.click('.lv-next')
        await A.wait_for_selector('.lv-reveal',state='detached',timeout=10000)
    await A.wait_for_selector('.lv-end',timeout=15000); await A.wait_for_timeout(800); await A.screenshot(path='tests/e2e/shots/av_end.png',full_page=True)
    d=(await api(A,'/games/'+g))[1]; print('scores',d['live']['score']['per'],'titre',d['live']['title'])
    for pg in (A,B): print('débordement',await pg.evaluate('document.documentElement.scrollWidth>innerWidth'))
    print('erreurs',errs[:4]);await b.close()
asyncio.run(main())
