# Vérifie les pages principales à 7 largeurs : aucun débordement horizontal, aucune erreur JS,
# modales (dépôt, confirmation) et navigation. Serveur : E2E_FAKE_PAY=1 node tests/e2e/server.mjs. Captures dans tests/e2e/shots/redesign.
import asyncio, random, sys
from playwright.async_api import async_playwright
U='http://localhost:4600'
W=[int(x) for x in (sys.argv[1].split(',') if len(sys.argv)>1 else '320,375,430,768,1024,1440,1920'.split(','))]
PAGES=[('/dashboard','accueil'),('/jeux','catalogue'),('/multijoueur','multi'),('/wallet','wallet'),('/classements','classements'),('/tournois','tournois'),('/profil','profil'),('/notifications','notifications')]
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); errs=[]; over=[]
    c=await b.new_context(viewport={'width':390,'height':844}); pg=await c.new_page()
    pg.on('pageerror',lambda e:errs.append(str(e)))
    await pg.goto(U); await pg.wait_for_selector('#splash',state='detached'); tag=str(random.randrange(10**6))
    await pg.evaluate("""async(t)=>{const f=(p,b)=>fetch('/api'+p,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)});await f('/auth/register',{prenom:'Ricardo',pseudo:'rico'+t,email:'r'+t+'@t.com',password:'motdepasse9',consent:true});await f('/profile/adult',{confirm:true});await f('/wallet/profile',{country:'HT'})}""",tag)
    # une partie en cours pour la salle de jeu
    gid=await pg.evaluate("""async()=>{const r=await fetch('/api/games',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mode:'domino',config:{players:2,bots:1}})});const d=await r.json();if(d.game.status!=='play')await fetch('/api/games/'+d.game.id+'/start',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});return d.game.id}""")
    pages=PAGES+[('/partie/'+gid,'salle')]
    for w in W:
        await pg.set_viewport_size({'width':w,'height':900 if w>=768 else 800})
        for path,name in pages:
            await pg.goto(U+path); await pg.wait_for_selector('#splash',state='detached'); await pg.wait_for_timeout(900)
            o=await pg.evaluate('document.documentElement.scrollWidth-innerWidth')
            if o>1: over.append(f'{name}@{w}:+{o}px')
            if w in (375,1440): await pg.screenshot(path=f'tests/e2e/shots/redesign/{w}_{name}.png',full_page=(name!='salle'))
    # modales
    await pg.set_viewport_size({'width':375,'height':800})
    await pg.goto(U+'/wallet'); await pg.wait_for_selector('.wl-hero'); print('hero ok'); await pg.click('.wl-act.primary'); await pg.wait_for_timeout(800); print('modal', await pg.evaluate("document.querySelector('.modal')?.innerText?.slice(0,200)")); await pg.wait_for_selector('.dep');
    await pg.screenshot(path='tests/e2e/shots/redesign/375_modal_depot.png')
    await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
    ok=await pg.locator('.dep').count()==0
    await pg.goto(U+'/partie/'+gid); await pg.wait_for_selector('.arena'); 
    if await pg.locator('text=Abandonner').count():
        await pg.click('text=Abandonner'); await pg.wait_for_selector('.confirm-body'); await pg.screenshot(path='tests/e2e/shots/redesign/375_modal_confirm.png'); await pg.click('.modal-foot .btn.ghost')
    print('DEBORDEMENTS',over); print('ERREURS',errs); print('modale dépôt fermée par Échap', ok)
    await b.close()
asyncio.run(main())
