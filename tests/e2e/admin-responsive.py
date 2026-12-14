# Administration : toutes les pages du menu à 375, 768 et 1440 px ; débordement horizontal et erreurs JS.
import asyncio
from playwright.async_api import async_playwright
U='http://localhost:4600'
SLUGS=['','intelligence','finance','transactions','depots','retraits','commissions','tresorerie','wallets','registre','paiement','rapports','catalogue','parties','contenu','tournois','utilisateurs','moderation','photos','fraude','ia','previsions','laboratoire','parametres','roles','erreurs','outils']
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); c=await b.new_context(viewport={'width':1440,'height':900}); pg=await c.new_page(); errs=[]; over=[]
    pg.on('pageerror',lambda e:errs.append(str(e)[:120]))
    await pg.goto(U); await pg.wait_for_selector('#splash',state='detached')
    r=await pg.evaluate("""async()=>{const r=await fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'admin@test.local',password:'MotDePasseAdmin2026'})});return r.status}""")
    for w in (375,768,1440):
        await pg.set_viewport_size({'width':w,'height':900})
        for s in SLUGS:
            await pg.goto(U+'/admin'+('/'+s if s else '')); await pg.wait_for_selector('#splash',state='detached'); await pg.wait_for_timeout(700)
            o=await pg.evaluate('document.documentElement.scrollWidth-innerWidth')
            if o>1: over.append(f'{s or "accueil"}@{w}:+{o}')
            if s in ('','finance','transactions') and w in (375,1440): await pg.screenshot(path=f'tests/e2e/shots/redesign/admin_{s or "accueil"}_{w}.png')
    print('login',r); print('DEBORDEMENTS',over); print('ERREURS',errs); await b.close()
asyncio.run(main())
