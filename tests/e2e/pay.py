import asyncio, random, uuid
from playwright.async_api import async_playwright
U='http://localhost:4600'
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch();errs=[]
    async def ctx(n,w=390,h=844):
        c=await b.new_context(viewport={'width':w,'height':h});pg=await c.new_page();pg.on('pageerror',lambda e:errs.append(n+':'+str(e)));return pg
    async def api(pg,path,body=None):
        return await pg.evaluate("""async([p,b])=>{const r=await fetch('/api'+p,{method:b?'POST':'GET',headers:b?{'content-type':'application/json'}:{},body:b?JSON.stringify(b):undefined});let d=null;try{d=await r.json()}catch(e){};return [r.status, d]}""",[path,body])
    async def go(pg,path,shot,wait=1500,full=True):
        await pg.goto(U+path);await pg.wait_for_selector('#splash',state='detached');await pg.wait_for_timeout(wait)
        if await pg.evaluate('document.documentElement.scrollWidth>innerWidth+1'): errs.append('débordement '+path)
        await pg.screenshot(path=f'tests/e2e/shots/pay/{shot}.png',full_page=full)
    L=await ctx('L',1280,860); await go(L,'/','landing_desktop')
    Lm=await ctx('Lm'); await go(Lm,'/','landing_mobile')
    A=await ctx('A');B=await ctx('B');ADM=await ctx('ADM',1280,900);tag=str(random.randrange(10**6))
    for pg,n in ((A,'Richo'),(B,'Nadia')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached')
        await api(pg,'/auth/register',{'prenom':n,'pseudo':n.lower()+tag,'email':n+tag+'@t.com','password':'motdepasse9','consent':True})
        await api(pg,'/profile/adult',{'confirm':True}); await api(pg,'/wallet/profile',{'country':'HT'})
    await ADM.goto(U);await ADM.wait_for_selector('#splash',state='detached');await api(ADM,'/auth/login',{'email':'admin@test.local','password':'MotDePasseAdmin2026'})
    print('réglages',(await api(ADM,'/admin/settings',{'finance.depositsEnabled':True,'finance.stakesEnabled':True}))[0])
    # dépôt par l'interface : bouton → lien unique → retour → crédit vérifié
    await go(A,'/wallet','wallet_avant')
    await A.click('button.btn.moncash'); await A.wait_for_url('**/wallet**'); await A.wait_for_timeout(2500)
    await A.screenshot(path='tests/e2e/shots/pay/wallet_apres.png',full_page=True)
    bal=(await api(A,'/wallet'))[1]['balances']; print('solde A',bal)
    for pg in (B,): r=await api(pg,'/wallet/deposit',{'amount':500,'idempotencyKey':uuid.uuid4().hex}); await api(pg,f"/wallet/deposit/{r[1]['payment']['id']}/verify",{})
    await go(A,'/multijoueur','multi_gratuit')
    await A.click('text=Avec argent réel'); await A.wait_for_timeout(1200); await A.screenshot(path='tests/e2e/shots/pay/multi_mise.png',full_page=True)
    await A.check('.money-setup input[type=checkbox]'); await A.click('.money-setup button.btn'); await A.wait_for_url('**/partie/**'); await A.wait_for_timeout(1500)
    gid=A.url.split('/partie/')[1]
    await A.screenshot(path='tests/e2e/shots/pay/salon_mise.png',full_page=True)
    await go(B,'/partie/'+gid,'b_conditions')
    await B.check('.stake-join input[type=checkbox]'); await B.click('.stake-join button.btn'); await B.wait_for_timeout(2500)
    await B.screenshot(path='tests/e2e/shots/pay/b_partie.png',full_page=True)
    for s in ['finance','transactions','commissions','tresorerie','paiement','parametres','wallets','rapports','fraude']:
        await go(ADM,'/admin/'+s,'adm_'+s)
    await ADM.goto(U+'/admin/transactions');await ADM.wait_for_selector('.tbl.tx tr.click');await ADM.click('.tbl.tx tr.click');await ADM.wait_for_timeout(1500);await ADM.screenshot(path='tests/e2e/shots/pay/adm_tx_detail.png',full_page=True)
    print('ERREURS',errs)
    await b.close()
asyncio.run(main())
