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
    A=await ctx('A');B=await ctx('B');ADM=await ctx('ADM',1280,900);tag=str(random.randrange(10**6))
    for pg,n in ((A,'Richo'),(B,'Nadia')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached');await api(pg,'/auth/register',{'prenom':n,'email':n+tag+'@t.com','password':'motdepasse9','consent':True})
    gid=(await api(A,'/games',{'mode':'tot','maxPlayers':2}))[1]['game']['id'];await api(B,f'/games/{gid}/join',{})
    for pg in (A,B): await api(pg,f'/games/{gid}/action',{'action_id':str(uuid.uuid4()),'type':'ready','payload':{}})
    await A.goto(U+'/partie/'+gid); await A.wait_for_selector('#splash',state='detached')
    await A.wait_for_selector('.lv-uneasy',timeout=15000); await A.screenshot(path='tests/e2e/shots/res/un1.png')
    await A.click('.lv-uneasy'); await A.wait_for_timeout(700); await A.screenshot(path='tests/e2e/shots/res/un2.png')
    await ADM.goto(U); await ADM.wait_for_selector('#splash',state='detached'); await api(ADM,'/auth/login',{'email':'admin@test.local','password':'MotDePasseAdmin2026'})
    await ADM.goto(U+'/admin/contenu'); await ADM.wait_for_selector('#splash',state='detached'); await ADM.wait_for_timeout(2000)
    el=ADM.locator('text=Signaux des joueurs'); await el.scroll_into_view_if_needed(); await ADM.screenshot(path='tests/e2e/shots/res/un3.png')
    print('erreurs',errs); await b.close()
asyncio.run(main())
