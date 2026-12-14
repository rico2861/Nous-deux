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
    async def shot(pg,name):
        if await pg.evaluate('document.documentElement.scrollWidth>innerWidth+1'): errs.append('débordement '+name)
        await pg.screenshot(path=f'tests/e2e/shots/jeux/{name}.png',full_page=False)
    A=await ctx('A');D=await ctx('D',1280,900);tag=str(random.randrange(10**6))
    for pg,n in ((A,'Richo'),(D,'Nadia')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached')
        await api(pg,'/auth/register',{'prenom':n,'pseudo':n.lower()+tag,'email':n+tag+'@t.com','password':'motdepasse9','consent':True})
    await A.goto(U+'/multijoueur');await A.wait_for_timeout(1500);await A.screenshot(path='tests/e2e/shots/jeux/multi.png',full_page=True)
    for mode,cfg in [('rpsx',{'players':4,'bots':3,'target':3}),('quiz',{'players':3,'bots':2,'count':5}),('othello',{'bots':1}),('dames',{'bots':1,'size':10}),('memory',{'players':3,'bots':2,'pairs':12})]:
      for pg,dev in ((A,'m'),(D,'d')):
        r=await api(pg,'/games',{'mode':mode,'config':cfg})
        gid=r[1]['game']['id']
        if r[1]['game']['status']!='play': s=await api(pg,f'/games/{gid}/start',{})
        await pg.goto(U+'/partie/'+gid);await pg.wait_for_selector('.arena',timeout=8000);await pg.wait_for_timeout(1200)
        if mode=='rpsx': await pg.click('.rps-pick >> nth=0'); await pg.wait_for_timeout(1500)
        if mode=='quiz': await pg.click('.quiz-opt >> nth=1'); await pg.wait_for_timeout(1200)
        if mode=='othello':
            if await pg.locator('.oth-c.can').count(): await pg.click('.oth-c.can >> nth=0'); await pg.wait_for_timeout(1200)
        if mode=='dames':
            if await pg.locator('.dm-c.can').count(): await pg.click('.dm-c.can >> nth=2'); await pg.wait_for_timeout(300)
        if mode=='memory':
            if await pg.locator('.mem-c:not(:disabled)').count(): await pg.click('.mem-c:not(:disabled) >> nth=0'); await pg.wait_for_timeout(300)
        await pg.evaluate('document.querySelector(".outcome, .oc-back")?.remove()')
        await shot(pg,f'{dev}_{mode}')
    print('ERREURS',errs);await b.close()
asyncio.run(main())
