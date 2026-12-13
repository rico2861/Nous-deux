import asyncio, random
from playwright.async_api import async_playwright
U='http://localhost:4600'
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch();errs=[]
    async def ctx(n,w=390,h=844):
        c=await b.new_context(viewport={'width':w,'height':h});pg=await c.new_page();pg.on('pageerror',lambda e:errs.append(n+':'+str(e)));return pg
    async def api(pg,path,body=None):
        return await pg.evaluate("""async([p,b])=>{const r=await fetch('/api'+p,{method:b?'POST':'GET',headers:b?{'content-type':'application/json'}:{},body:b?JSON.stringify(b):undefined});return [r.status, await r.json()]}""",[path,body])
    async def go(pg,path,shot,wait=1500,full=True):
        await pg.goto(U+path);await pg.wait_for_selector('#splash',state='detached');await pg.wait_for_timeout(wait)
        ov=await pg.evaluate('document.documentElement.scrollWidth>innerWidth+1')
        if ov: errs.append('débordement '+path)
        await pg.screenshot(path=f'tests/e2e/shots/plat/{shot}.png',full_page=full)
    A=await ctx('A');B=await ctx('B');ADM=await ctx('ADM',1280,900);tag=str(random.randrange(10**6))
    for pg,n in ((A,'Richo'),(B,'Nadia')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached');await api(pg,'/auth/register',{'prenom':n,'pseudo':n.lower()+tag,'email':n+tag+'@t.com','password':'motdepasse9','consent':True})
    await ADM.goto(U);await ADM.wait_for_selector('#splash',state='detached');await api(ADM,'/auth/login',{'email':'admin@test.local','password':'MotDePasseAdmin2026'})
    ts=(await api(ADM,'/admin/tournaments'))[1]['tournaments'];tid=ts[0]['id'];slug=ts[0]['slug']
    for pg in (A,B): print('inscription',(await api(pg,f'/tournaments/{tid}/register',{}))[0])
    await go(ADM,'/admin','adm_overview')
    for s in ['tournois','tournois/'+tid,'tournois/nouveau','catalogue','wallets','retraits','moncash','registre','finance','fraude','parametres','roles','audit']:
        await go(ADM,'/admin/'+s,'adm_'+s.replace('/','_'))
    await go(A,'/tournois','tournois'); await go(A,'/tournois/'+slug,'tournoi_page')
    await go(A,'/multijoueur','multi'); await go(A,'/classements','classements'); await go(A,'/wallet','wallet')
    await A.goto(U+'/');await A.wait_for_selector('#splash',state='detached')
    more=A.locator('.tabbar button:has-text("Plus")')
    if await more.count(): await more.click(); await A.wait_for_timeout(400); await A.screenshot(path='tests/e2e/shots/plat/plus.png')
    else: errs.append('pas de bouton Plus')
    print('ERREURS',errs)
    await b.close()
asyncio.run(main())
