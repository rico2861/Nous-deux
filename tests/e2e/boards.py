import asyncio, random
from playwright.async_api import async_playwright
U='http://localhost:4600'
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch();errs=[]
    async def ctx(n):
        c=await b.new_context(viewport={'width':390,'height':844});pg=await c.new_page();pg.on('pageerror',lambda e:errs.append(n+':'+str(e)));return pg
    async def api(pg,path,body=None):
        return await pg.evaluate("""async([p,b])=>{const r=await fetch('/api'+p,{method:b?'POST':'GET',headers:b?{'content-type':'application/json'}:{},body:b?JSON.stringify(b):undefined});return [r.status, await r.json()]}""",[path,body])
    A=await ctx('A');B=await ctx('B'); tag=str(random.randrange(10**6))
    for pg,n in ((A,'Richo'),(B,'Nadia')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached');await api(pg,'/auth/register',{'prenom':n,'email':n+tag+'@t.com','password':'motdepasse9','consent':True})
    async def game(mode):
        gid=(await api(A,'/games',{'mode':mode,'maxPlayers':2}))[1]['game']['id']
        await api(B,f'/games/{gid}/join',{})
        await A.goto(U+'/?game='+gid);await A.wait_for_selector('#splash',state='detached');await A.wait_for_timeout(900)
        return gid
    # morpion chaos
    g=await game('ttt'); await A.screenshot(path='tests/e2e/shots/b_ttt0.png')
    print('chaos', (await api(A,f'/games/{g}/move',{'action':'option','variant':'chaos'}))[0])
    seq=[(A,0),(B,4),(A,8),(B,2),(A,6),(B,7)]
    for pg,c in seq: r=await api(pg,f'/games/{g}/move',{'cell':c}); 
    await A.wait_for_timeout(2500); await A.screenshot(path='tests/e2e/shots/b_ttt1.png')
    # puissance 4
    g=await game('c4'); print('timer',(await api(A,f'/games/{g}/move',{'action':'option','timer':True}))[0])
    for pg,c in [(A,3),(B,0),(A,3)]: await api(pg,f'/games/{g}/move',{'col':c})
    await A.wait_for_timeout(2500); await A.screenshot(path='tests/e2e/shots/b_c4.png')
    # pendu
    g=await game('hang'); await A.screenshot(path='tests/e2e/shots/b_hang0.png')
    print('cat',(await api(A,f'/games/{g}/move',{'action':'word','cat':'Haïti'}))[0])
    await api(B,f'/games/{g}/move',{'letter':'A'}); print('hint',(await api(B,f'/games/{g}/move',{'action':'hint'}))[0])
    await B.goto(U+'/?game='+g);await B.wait_for_selector('#splash',state='detached');await B.wait_for_timeout(1200); await B.screenshot(path='tests/e2e/shots/b_hang1.png',full_page=True)
    # 25 questions
    gid=(await api(A,'/games',{'mode':'q25'}))[1]['game']['id']; await api(B,f'/games/{gid}/join',{}); await api(A,f'/games/{gid}/start',{})
    await A.goto(U+'/?game='+gid);await A.wait_for_selector('#splash',state='detached');await A.wait_for_timeout(1000); await A.screenshot(path='tests/e2e/shots/b_q25a.png',full_page=True)
    await api(A,f'/games/{gid}/secret',{'word':'mangue','quick':True,'cat':'Nourriture'}); await api(B,f'/games/{gid}/clue',{})
    await A.wait_for_timeout(2500); await A.screenshot(path='tests/e2e/shots/b_q25b.png')
    await api(A,f'/games/{gid}/clue',{'text':'Un fruit jaune'})
    await B.goto(U+'/?game='+gid);await B.wait_for_selector('#splash',state='detached');await B.wait_for_timeout(1200); await B.screenshot(path='tests/e2e/shots/b_q25c.png')
    print('erreurs',errs); await b.close()
asyncio.run(main())
