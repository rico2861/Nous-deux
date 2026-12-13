import asyncio, json, random, sys
from playwright.async_api import async_playwright
U='http://localhost:4600'
PNG='data:image/png;base64,'+__import__('base64').b64encode(bytes([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])+bytes([1]*400)).decode()
def bot(g,s,pub,uid):
    R=random.randrange
    if g=='wyl': return {'choice':R(4),'predict':R(4),'trend':'same'}
    if g=='flag': return {'vote':'GRD'[R(3)],'predict':'GRD'[R(3)],'devil':R(3)==0} if s==0 else {'text':'Parce que la confiance se construit !','side':'G'} if s==1 else {'convinced':True}
    if g=='guessnum': return {'value':R(11)}
    if g=='sync': return {'text':random.choice(['mangue','Mangue','ananas']),'bet':R(4)==0} if s==0 else {'same':True}
    if g=='riddle': return {'choice':R(4)}
    if g=='photo': return None if s==0 else {'stars':1+R(5)}
    if g=='askme': return {'card':R(3)} if s==0 else {'text':'Et pourquoi donc ?'} if s==2 else {'text':'Parce que c\'est mon plus beau souvenir.'}
    if g=='fid': return {'choice':R(4),'predict':R(4)}
    if g=='mash': return {'choice':R(4),'veto':(3 if R(3)==0 else None)} if s==0 else {'rally':R(2)==0}
    if g=='q36': return {'go':True} if s==0 else {'text':'Une réponse sincère et douce.'}
    if g=='flirt': return {'pick':R(3)} if s==0 else {'text':'Tu me fais sourire.','heat':R(3),'predict':R(3)}
    if g=='avhot': return {'pick':'wheel'} if s==0 else {'text':'Un défi qui fait sourire'} if s==1 else {'text':'Voilà ma réponse'} if s==2 else {'ok':True}
async def main(games):
  async with async_playwright() as p:
    b=await p.chromium.launch();errs=[]
    async def ctx(w,h,n):
        c=await b.new_context(viewport={'width':w,'height':h});pg=await c.new_page();pg.on('pageerror',lambda e:errs.append(n+':'+str(e)));return pg
    async def api(pg,path,body=None):
        return await pg.evaluate("""async([p,b])=>{const r=await fetch('/api'+p,{method:b?'POST':'GET',headers:b?{'content-type':'application/json'}:{},body:b?JSON.stringify(b):undefined});return [r.status, await r.json()]}""",[path,body])
    A=await ctx(390,844,'A');B=await ctx(360,740,'B')
    tag=str(random.randrange(10**6))
    for pg,n in ((A,'Richo'),(B,'Nadia')):
        await pg.goto(U);await pg.wait_for_selector('#splash',state='detached');await api(pg,'/auth/register',{'prenom':n,'email':n+tag+'@t.com','password':'motdepasse9','consent':True});await api(pg,'/profile/adult',{'confirm':True})
    for g in games:
        gid=(await api(A,'/games',{'mode':g,'maxPlayers':2}))[1]['game']['id']
        await A.goto(U+'/?game='+gid);await A.wait_for_selector('#splash',state='detached');await A.wait_for_timeout(500)
        await B.goto(U+'/?game='+gid);await B.wait_for_selector('#splash',state='detached')
        await A.wait_for_selector('.lv-intro',timeout=15000);await A.screenshot(path=f'tests/e2e/shots/more/{g}_intro.png')
        d=(await api(A,'/games/'+gid))[1]; ids=d['live']['players']; P={ids[0]:A,ids[1]:B}
        for pg in (A,B): await api(pg,f'/games/{gid}/action',{'action_id':str(__import__('uuid').uuid4()),'type':'ready','payload':{'level':'audacieux','short':True}})
        shot=set(); t0=asyncio.get_event_loop().time()
        while asyncio.get_event_loop().time()-t0<400:
            d=(await api(A,'/games/'+gid))[1]; L=d['live']
            if L['phase']=='results':
                await A.wait_for_selector('.lv-end',timeout=15000);await A.wait_for_timeout(600);await A.screenshot(path=f'tests/e2e/shots/more/{g}_end.png',full_page=True); break
            if L['phase']=='reveal':
                k=('rv',L['round'])
                if k not in shot and L['round']<2:
                    shot.add(k); await A.wait_for_timeout(900); await A.screenshot(path=f'tests/e2e/shots/more/{g}_reveal{L["round"]}.png',full_page=True)
                for pg in (A,B): await api(pg,f'/games/{gid}/action',{'action_id':str(__import__('uuid').uuid4()),'type':'next','payload':{}})
                await A.wait_for_timeout(300); continue
            if L['phase']!='open': await A.wait_for_timeout(300); continue
            wait=(L['opened_at']-d['serverNow'])/1000
            if wait>0: await A.wait_for_timeout(int(wait*1000)+80); continue
            k=(L['round'],L['step'])
            if k not in shot and L['round']<2:
                shot.add(k); await A.wait_for_timeout(700)
                for nm,pg in (('A',A),('B',B)): await pg.screenshot(path=f'tests/e2e/shots/more/{g}_{L["round"]}_{L["step"]}{nm}.png',full_page=True)
            for uid,pg in P.items():
                v=(await api(pg,'/games/'+gid))[1]['live']
                if not v['needs'] or v['mine'] or v['step']!=L['step'] or v['round']!=L['round']: continue
                if g=='photo' and L['step']==0: await api(pg,f'/games/{gid}/photo',{'data':PNG,'caption':'Ma photo'}); continue
                pl=bot(g,L['step'],v.get('pub'),uid)
                if g=='askme' and L['step']==0 and random.random()<.3 and (v.get('pub') or {}).get('forbid'): pl={'forbidden':True}
                r=await api(pg,f'/games/{gid}/action',{'action_id':str(__import__('uuid').uuid4()),'type':'answer','payload':{'round':L['round'],'step':L['step'],**pl}})
                if r[0]>=300: print(g,'refus',r[0],r[1].get('error') or r[1], L['round'],L['step'])
            await A.wait_for_timeout(250)
        L=(await api(A,'/games/'+gid))[1]['live']
        print(g, L['phase'], 'manches', len(L['results']), 'score', L['score'].get('per'), L['score']['total'], 'titre', L.get('title'))
        for pg in (A,B):
            if await pg.evaluate('document.documentElement.scrollWidth>innerWidth'): print('  débordement !')
    print('erreurs', errs[:6]); await b.close()
asyncio.run(main(sys.argv[1:]))
