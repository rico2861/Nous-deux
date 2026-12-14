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
        await pg.screenshot(path=f'tests/e2e/shots/wallet/{name}.png',full_page=True)
    A=await ctx('A');D=await ctx('D',1280,900);tag=str(random.randrange(10**6))
    for pg,n in ((A,'Richo'),(D,'Nadia')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached')
        await api(pg,'/auth/register',{'prenom':n,'pseudo':n.lower()+tag,'email':n+tag+'@t.com','password':'motdepasse9','consent':True})
    await A.goto(U+'/wallet');await A.wait_for_selector('.wl-hero');await A.wait_for_timeout(800);await shot(A,'m_neuf')
    await A.click('.wl-act.primary');await A.wait_for_timeout(600);await shot(A,'m_depot_eligibilite')
    for pg in (A,D): await api(pg,'/profile/adult',{'confirm':True}); await api(pg,'/wallet/profile',{'country':'HT'})
    await A.goto(U+'/wallet');await A.wait_for_selector('.wl-hero');await A.click('.wl-act.primary');await A.wait_for_timeout(500);await shot(A,'m_depot_1')
    await A.click('.chip-row .chip >> text=1 000');await A.click('.modal-foot .btn:not(.ghost)');await A.wait_for_timeout(400);await shot(A,'m_depot_2')
    await A.click('.modal-foot .btn.moncash');await A.wait_for_url('**/wallet**');await A.wait_for_timeout(2500);await shot(A,'m_apres')
    await A.click('.wl-act >> text=Retirer');await A.wait_for_timeout(400);await shot(A,'m_retrait')
    await A.keyboard.press('Escape');await A.click('.wl-row');await A.wait_for_timeout(400);await shot(A,'m_detail')
    await D.goto(U+'/wallet');await D.wait_for_selector('.wl-hero');await D.wait_for_timeout(800);await shot(D,'d_wallet')
    print('solde',(await api(A,'/wallet'))[1]['balances'],(await api(A,'/wallet'))[1]['totals'])
    print('ERREURS',errs);await b.close()
asyncio.run(main())
