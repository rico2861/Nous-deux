import asyncio, random
from playwright.async_api import async_playwright
U='http://localhost:4600'
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch();errs=[]
    async def ctx(n,w=390,h=844):
        c=await b.new_context(viewport={'width':w,'height':h});pg=await c.new_page();pg.on('pageerror',lambda e:errs.append(n+':'+str(e)));return pg
    async def api(pg,path,body=None):
        return await pg.evaluate("""async([p,b])=>{const r=await fetch('/api'+p,{method:b?'POST':'GET',headers:b?{'content-type':'application/json'}:{},body:b?JSON.stringify(b):undefined});let d=null;try{d=await r.json()}catch(e){};return [r.status, d]}""",[path,body])
    A=await ctx('A');D=await ctx('D',1280,900);tag=str(random.randrange(10**6))
    for pg,n in ((A,'Richo'),(D,'Nadia')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached')
        await api(pg,'/auth/register',{'prenom':n,'pseudo':n.lower()+tag,'email':n+tag+'@t.com','password':'motdepasse9','consent':True})
    # quelques parties terminées contre l'IA pour remplir les classements
    for k in range(3):
        r=await api(A,'/games',{'mode':'rpsx','config':{'players':2,'bots':1,'target':1}}); gid=r[1]['game']['id']
        if r[1]['game']['status']!='play': await api(A,f'/games/{gid}/start',{})
        for t in range(12):
            v=(await api(A,f'/games/{gid}'))[1]
            if v['game']['status']=='done': break
            await api(A,f'/games/{gid}/arena',{'move':{'type':'pick','choice':'rock'}}); await A.wait_for_timeout(300)
            v=(await api(A,f'/games/{gid}'))[1]
            if v['arena'].get('phase')=='roundover': await A.wait_for_timeout(3900)
    for pg,dev in ((A,'m'),(D,'d')):
        for path,name in (('/','accueil'),('/classements','classements'),('/classements?onglet=history','historique'),('/jeux','jeux'),('/multijoueur','multi')):
            await pg.goto(U+path);await pg.wait_for_selector('#splash',state='detached');await pg.wait_for_timeout(1500)
            if await pg.evaluate('document.documentElement.scrollWidth>innerWidth+1'): errs.append('débordement '+path+dev)
            await pg.screenshot(path=f'tests/e2e/shots/plat2/{dev}_{name}.png',full_page=True)
    print('ERREURS',errs);await b.close()
asyncio.run(main())
