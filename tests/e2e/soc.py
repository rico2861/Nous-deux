import asyncio, random, uuid
from playwright.async_api import async_playwright
U='http://localhost:4600'
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch();errs=[]
    async def ctx(n,w=390,h=844):
        c=await b.new_context(viewport={'width':w,'height':h});pg=await c.new_page();pg.on('pageerror',lambda e:errs.append(n+':'+str(e)));return pg
    async def api(pg,path,body=None):
        return await pg.evaluate("""async([p,b])=>{const r=await fetch('/api'+p,{method:b?'POST':'GET',headers:b?{'content-type':'application/json'}:{},body:b?JSON.stringify(b):undefined});return [r.status, await r.json()]}""",[path,body])
    A=await ctx('A');B=await ctx('B');C=await ctx('C'); ADM=await ctx('ADM',1280,900); tag=str(random.randrange(10**6))
    me={}
    for pg,n,g in ((A,'Richo','homme'),(B,'Nadia','femme'),(C,'Marc','homme')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached');await api(pg,'/auth/register',{'prenom':n,'email':n+tag+'@t.com','password':'motdepasse9','consent':True})
        await api(pg,'/me/settings',{'gender':g}); me[n]=(await api(pg,'/auth/me'))[1]['user']
    gid=(await api(A,'/games',{'mode':'rps','maxPlayers':2}))[1]['game']['id']; await api(B,f'/games/{gid}/join',{})
    act=lambda pg,t,pl: api(pg,f'/games/{gid}/action',{'action_id':str(uuid.uuid4()),'type':t,'payload':pl})
    await act(A,'ready',{}); await act(B,'ready',{})
    for k in range(20):
        v=(await api(A,'/games/'+gid))[1]
        if v['live']['phase']=='results': break
        w=(v['live']['opened_at']-v['serverNow'])/1000
        if v['live']['phase']=='open' and w>0: await A.wait_for_timeout(int(w*1000)+50); continue
        if v['live']['phase']=='open': await act(A,'answer',{'round':v['live']['round'],'choice':1}); await act(B,'answer',{'round':v['live']['round'],'choice':0})
        for pg in (A,B): await act(pg,'next',{})
        await A.wait_for_timeout(300)
    await A.goto(U+'/partie/'+gid); await A.wait_for_selector('.after-game',timeout=15000); await A.wait_for_timeout(800); await A.screenshot(path='tests/e2e/shots/soc/after.png',full_page=True)
    await A.click("text=J'ai aimé"); await A.wait_for_timeout(500)
    if await A.locator('.profile-q .chip').count(): await A.locator('.profile-q .chip').first.click()
    await A.goto(U+'/joueurs'); await A.wait_for_selector('#splash',state='detached'); await A.wait_for_selector('.player-item',timeout=15000); await A.wait_for_timeout(500); await A.screenshot(path='tests/e2e/shots/soc/network.png',full_page=True)
    await A.goto(U+'/joueurs/'+me['Marc']['pseudo']); await A.wait_for_selector('#splash',state='detached'); await A.wait_for_selector('.profile-head',timeout=15000); await A.wait_for_timeout(500); await A.screenshot(path='tests/e2e/shots/soc/profile.png',full_page=True)
    await A.click('text=Signaler'); await A.wait_for_selector('.modal-back'); await A.click('text=Harcèlement ou insultes'); await A.fill('textarea','Messages insultants pendant une partie'); await A.screenshot(path='tests/e2e/shots/soc/report.png')
    await A.click('text=Envoyer le signalement'); await A.wait_for_timeout(1200); print('après signalement, adresse :', A.url)
    await A.goto(U+'/joueurs/'+me['Marc']['pseudo']); await A.wait_for_timeout(1500); print('profil bloqué indisponible :', await A.locator('text=Profil indisponible').count()==1)
    await A.goto(U+'/profil'); await A.wait_for_selector('#splash',state='detached'); await A.wait_for_selector('.level-card',timeout=15000); await A.wait_for_timeout(500); await A.screenshot(path='tests/e2e/shots/soc/me.png'); await A.locator('.level-card').scroll_into_view_if_needed(); await A.screenshot(path='tests/e2e/shots/soc/me2.png')
    await A.goto(U+'/'); await A.wait_for_selector('#splash',state='detached'); await A.wait_for_timeout(800); await A.screenshot(path='tests/e2e/shots/soc/home.png')
    await ADM.goto(U); await ADM.wait_for_selector('#splash',state='detached'); r=await api(ADM,'/auth/login',{'email':'admin@test.local','password':'MotDePasseAdmin2026'}); print('admin login', r[0])
    for path,name in (('/admin/intelligence','intel'),('/admin/moderation','moderation'),('/admin/ia','ia'),('/admin/contenu','contenu'),('/admin/utilisateurs/'+me['Marc']['id'],'dossier')):
        await ADM.goto(U+path); await ADM.wait_for_selector('#splash',state='detached'); await ADM.wait_for_timeout(2000); await ADM.screenshot(path=f'tests/e2e/shots/soc/adm_{name}.png',full_page=True)
    await ADM.goto(U+'/admin/moderation'); await ADM.wait_for_timeout(2000)
    await ADM.click('text=Avertir'); await ADM.wait_for_timeout(1500); print('notifications de Marc :', [n['kind'] for n in (await api(C,'/notifications'))[1]['notifications']])
    for pg in (A,ADM): print('débordement', await pg.evaluate('document.documentElement.scrollWidth>innerWidth'))
    print('erreurs', errs[:8]); await b.close()
asyncio.run(main())
