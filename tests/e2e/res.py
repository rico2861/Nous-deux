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
    A=await ctx('A');B=await ctx('B');ADM=await ctx('ADM',1280,900);tag=str(random.randrange(10**6));me={}
    for pg,n in ((A,'Richo'),(B,'Nadia')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached');await api(pg,'/auth/register',{'prenom':n,'email':n+tag+'@t.com','password':'motdepasse9','consent':True});me[n]=(await api(pg,'/auth/me'))[1]['user']
    gid=(await api(A,'/games',{'mode':'ttt'}))[1]['game']['id'];await api(B,f'/games/{gid}/join',{})
    for pg in (A,B): await pg.goto(U+'/partie/'+gid); await pg.wait_for_selector('#splash',state='detached')
    await A.wait_for_timeout(1500)
    v=(await api(A,'/games/'+gid))[1]; ids=[x['id'] for x in v['players']]; f=v['board']['turn']
    P=A if ids[f]==me['Richo']['id'] else B; O=B if P is A else A
    for pg,c in ((P,0),(O,3),(P,1),(O,4),(P,2)): r=await api(pg,f'/games/{gid}/move',{'cell':c}); assert r[0]==200,r
    await A.wait_for_timeout(3500)
    print('A outcome', await A.locator('.outcome').count(), 'B outcome', await B.locator('.outcome').count())
    await P.screenshot(path='tests/e2e/shots/res/win.png'); await O.screenshot(path='tests/e2e/shots/res/lose.png')
    for pg in (P,O):
        if await pg.locator('.outcome').count(): await pg.locator('.outcome').click(position={'x':20,'y':20})
    await P.wait_for_timeout(800); await P.screenshot(path='tests/e2e/shots/res/board_after.png',full_page=True)
    # duel en direct (pierre-feuille-ciseaux) avec message
    g2=(await api(A,'/games',{'mode':'rps','maxPlayers':2}))[1]['game']['id']; await api(B,f'/games/{g2}/join',{})
    act=lambda pg,t,pl: api(pg,f'/games/{g2}/action',{'action_id':str(uuid.uuid4()),'type':t,'payload':pl})
    await act(A,'ready',{}); await act(B,'ready',{})
    for k in range(30):
        v=(await api(A,'/games/'+g2))[1]
        if v['live']['phase']=='results': break
        w=(v['live']['opened_at']-v['serverNow'])/1000
        if v['live']['phase']=='open' and w>0: await A.wait_for_timeout(int(w*1000)+50); continue
        if v['live']['phase']=='open': await act(A,'answer',{'round':v['live']['round'],'choice':1}); await act(B,'answer',{'round':v['live']['round'],'choice':0})
        for pg in (A,B): await act(pg,'next',{})
        await A.wait_for_timeout(300)
    await A.goto(U+'/partie/'+g2); await A.wait_for_selector('#splash',state='detached'); await A.wait_for_timeout(2500); await A.screenshot(path='tests/e2e/shots/res/duel_end.png')
    await A.goto(U+'/profil'); await A.wait_for_selector('#splash',state='detached'); await A.wait_for_selector('.results-card',timeout=15000); await A.locator('.results-card').scroll_into_view_if_needed(); await A.screenshot(path='tests/e2e/shots/res/me_results.png')
    await ADM.goto(U); await ADM.wait_for_selector('#splash',state='detached'); print('admin',(await api(ADM,'/auth/login',{'email':'admin@test.local','password':'MotDePasseAdmin2026'}))[0])
    for path,n in (('/admin/parties/'+g2,'adm_duel'),('/admin/parties/'+gid,'adm_ttt'),('/admin/intelligence','adm_intel'),('/admin/utilisateurs/'+me['Richo']['id'],'adm_dossier')):
        await ADM.goto(U+path); await ADM.wait_for_selector('#splash',state='detached'); await ADM.wait_for_timeout(2500); await ADM.screenshot(path=f'tests/e2e/shots/res/{n}.png',full_page=True)
    print('lobby online', (await api(A,'/lobby'))[1].get('online'))
    for pg,n in ((A,'A'),(ADM,'ADM')):
        print(n,'débordement', await pg.evaluate('document.documentElement.scrollWidth>innerWidth'))
    print('erreurs', errs)
    await b.close()
asyncio.run(main())
