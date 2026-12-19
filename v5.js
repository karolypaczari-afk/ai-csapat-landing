'use strict';
const $=s=>document.querySelector(s),all=(s,r=document)=>Array.from(r.querySelectorAll(s))
if($('#menu')){
 const menu=$('#menu'),nav=$('#nav')
 function setMenu(open){
   nav.classList.toggle('open',open)
   menu.setAttribute('aria-expanded',String(open))
 }
 menu.onclick=()=>setMenu(!nav.classList.contains('open'))
 nav.onclick=()=>setMenu(false)
 document.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&nav.classList.contains('open')){
     setMenu(false)
     menu.focus()
   }
 })
 document.addEventListener('focusin',e=>{
   if(nav.classList.contains('open')&&!menu.contains(e.target)&&!nav.contains(e.target))setMenu(false)
 })
 matchMedia('(max-width:1080px)').addEventListener('change',()=>setMenu(false))
}
{
 const panel=$('#gm-ad-consent')
 // Keep keyboard focus clear of the fixed consent panel, even in landscape.
 if(panel&&window.ResizeObserver){
   new ResizeObserver(()=>{
     const inset=panel.hidden?0:Math.max(0,innerHeight-panel.getBoundingClientRect().top)
     document.documentElement.style.setProperty('--consent-inset',inset+'px')
   }).observe(panel)
 }
}
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
const mobile=matchMedia('(max-width:900px)')
function labelStudioTabs(){
 for(const button of all('.studio .tabs button')){
   const number=button.querySelector('span').textContent
   button.setAttribute('aria-label',(mobile.matches?number+' ':'')+button.querySelector('strong').textContent)
 }
}
labelStudioTabs()
mobile.addEventListener('change',labelStudioTabs)
function animate(el,frames,duration,easing='ease-out'){
 if(!reduce&&duration)el.animate(frames,{duration,easing})
}
// The outgoing picture stays behind the new one during a dissolve.
function blend(old,next,ms,easing='ease-out'){
 if(reduce||!ms||!old||!next||!old.offsetWidth)return
 const layer=old.cloneNode(true)
 layer.removeAttribute('id')
 layer.inert=true
 layer.setAttribute('aria-hidden','true')
 const chat=old.closest('.chat')
 const host=next.parentElement
 if(chat)layer.classList.remove('pane')
 layer.classList.add('outgoing')
 Object.assign(layer.style,{position:'absolute',top:old.offsetTop+'px',left:old.offsetLeft+'px',width:old.offsetWidth+'px',zIndex:2})
 layer.style.pointerEvents='none'
 host.append(layer)
 const fade=layer.animate([{opacity:1},{opacity:0}],{duration:ms,easing})
 fade.onfinish=fade.oncancel=()=>layer.remove()
}
function startHero(root){
 const copy=all('article [data-scene]',root)
 const frames=copy.map((label,i)=>({
   label,actors:all('.actor[data-scene="'+i+'"]',root),badges:all('.badge[data-scene="'+i+'"]',root)
 }))
 const motion=matchMedia('(prefers-reduced-motion: reduce)')
 let current=0,timer,visible=false,running=[]
 function settle(){
   for(const a of running)a.cancel()
   running=[]
   clearTimeout(timer)
 }
 function schedule(delay=0){
   clearTimeout(timer)
   if(visible&&!document.hidden&&!motion.matches)timer=setTimeout(advance,5800+delay)
 }
 function tween(el,keys,duration,easing='ease-out',delay=0){
   const effect=el.animate(keys,{duration,easing,delay,fill:'backwards'})
   running.push(effect)
 }
 function pose(opacity,x=0,y=0){return {opacity,transform:'translate('+x+'px,'+y+'px)'}}
 function advance(){
   settle()
   const from=frames[current]
   current=(current+1)%frames.length
   const to=frames[current]
   root.dataset.hero=String(current)
   for(const f of frames){
     for(const el of [f.label,...f.actors,...f.badges])el.style.opacity=f===to?'1':'0'
     f.label.setAttribute('aria-hidden',String(f!==to))
   }
   if(motion.matches)return
   if(mobile.matches){
     for(const el of [...from.actors,...from.badges])tween(el,[pose(1),pose(0)],480)
     for(const el of [...to.actors,...to.badges])tween(el,[pose(0),pose(1)],480)
     tween(from.label,[pose(1),pose(0)],165)
     tween(to.label,[pose(0),pose(1)],315,'ease-out',165)
     schedule(480)
     return
   }
   // The intermediate pose keeps the outgoing lead in front of the new supporting pair.
   for(const k of [0,1]){
     const dir=k?1:-1,offset=k?16:12
     tween(from.actors[k],[pose(1),pose(0,dir*56,offset)],170,'ease-in')
     tween(to.actors[k],[pose(0,dir*56,offset),{...pose(1,0,-3),offset:160/590},pose(1)],590,'linear',160)
     tween(from.badges[k],[pose(1),pose(0,0,dir*10)],160,'ease-in')
     tween(to.badges[k],[pose(0,0,dir*10),{...pose(1,0,dir*10),offset:160/590},pose(1)],590,'linear',160)
   }
   tween(from.actors[2],[pose(1),{...pose(1,0,-5),offset:330/525,easing:'ease-in'},pose(0,0,38)],525,'linear')
   tween(to.actors[2],[pose(0,0,38),pose(1)],225,'ease-out',525)
   tween(from.label,[pose(1),pose(0)],190,'ease-in')
   tween(to.label,[pose(0),{...pose(.42),offset:140/560},pose(1)],560,'ease-out',190)
   schedule(750)
 }
 root.querySelector('.advance').onclick=advance
 new IntersectionObserver(([e])=>{visible=e.isIntersecting;schedule()}).observe(root)
 document.addEventListener('visibilitychange',()=>schedule())
 motion.addEventListener('change',()=>{settle();schedule()})
 mobile.addEventListener('change',()=>{settle();schedule()})
}
if($('.show[data-hero]'))startHero($('.show[data-hero]'))
for(const root of all('[data-loop],[data-switch]')){
 const panels=all(':scope > .pane',root),buttons=all(root.matches('.setup')?':scope > div:first-child > .tabs button':':scope > .tabs button',root)
 const mode=root.dataset.loop,chat=mode==='chat',setup=mode==='setup'
 let i=0,timer,wait,active=false
 if(setup)nearViewport(root,()=>all('img',root).forEach(im=>im.loading='eager'))
 function select(n,reason='start'){
   clearTimeout(timer);clearTimeout(wait)
   if(reason!=="start")all(".outgoing",root).forEach(el=>el.remove())
   const prev=panels[i],next=panels[n],auto=reason==='auto',change=reason!=='start'&&!reduce
   const short=panels.length===3
   const hold=chat?(n?5700:12000):setup?(short?4500:[650,1250,1400,1650,1550][n]):5800
   let ms=0
   if(change&&prev!==next){
     if(chat)ms=auto?360:320
     if(setup)ms=short?450:i===0?180:360
     if(chat){
       animate(next,[{opacity:0},{opacity:1}],ms)
       blend(prev,next,ms)
     }else if(setup)blend(prev.querySelector('img'),next.querySelector('img'),ms)
     else if(root.matches('.setup')){
       ms=450
       blend(prev.querySelector('[data-loop] .pane:not([hidden]) img'),next.querySelector('[data-loop] .pane img'),ms)
       animate(next.querySelector('p'),[{opacity:0},{opacity:1}],ms)
     }
   }
   i=n
   panels.forEach((p,k)=>{p.hidden=k!==i;if(p.hidden)all('video',p).forEach(v=>v.pause())})
   next.querySelector('[data-loop]')?.restart?.()
   buttons.forEach((b,k)=>b.setAttribute('aria-pressed',String(i===k)))
   if(chat){
     let a=next.querySelector('.answer')
     a.style.visibility=auto?'hidden':'visible'
     if(auto){
       ms+=i?1800:3000
       wait=setTimeout(()=>{a.style.visibility='visible';animate(a,[{opacity:0},{opacity:1}],220)},ms)
       ms+=220
     }
   }
   if(active&&!reduce)timer=setTimeout(()=>select((i+1)%panels.length,'auto'),hold+ms)
 }
 buttons.forEach((b,k)=>b.onclick=()=>select(k,'manual'))
 if(!buttons.length){let b=document.createElement('button');b.className='advance';b.textContent='→';b.setAttribute('aria-label','Következő jelenet');b.onclick=()=>select((i+1)%panels.length,'manual');root.appendChild(b)}
 root.restart=()=>select(0); select(0)
 if(mode&&!reduce){
   let visible=false
   function sync(){
     active=visible&&!document.hidden
     if(active)select(i)
     else clearTimeout(timer)
   }
   new IntersectionObserver(([e])=>{visible=e.isIntersecting;sync()}).observe(root)
   document.addEventListener('visibilitychange',sync)
 }
}
function nearViewport(el,load){
 const io=new IntersectionObserver(entries=>{
   if(entries.some(entry=>entry.isIntersecting)){io.disconnect();load()}
 },{rootMargin:'400px 0px'})
 io.observe(el)
}
for(const video of all('video[data-poster]'))nearViewport(video,()=>{video.poster=video.dataset.poster})
let demo=$('.demo video')
if(demo){
 const resizeDemo=()=>{demo.poster='/assets/v5/'+(mobile.matches?'atlaszm':'atlasz')+'-preview.webp'}
 nearViewport(demo,resizeDemo)
 mobile.addEventListener('change',()=>{if(demo.poster)resizeDemo();let playing=!demo.paused;demo.load();if(playing)demo.play().catch(()=>{})})
}
if(!reduce)for(const v of all('.demo video,.replay video')){
 new IntersectionObserver(([e])=>{if(e.intersectionRatio>=.35)v.play().catch(()=>{});else v.pause()},{threshold:.35}).observe(v)
}
const A=window.GM_A2,state={fo:1,ceg:1,cycle:'havi'}
const ft=n=>Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' Ft'
function quote(k,trial=false){
 const t=A.tiers[k],cycle=trial?'havi':state.cycle,fo=trial?1:Math.max(state.fo,t.minSeats),ceg=trial?3:Math.max(state.ceg,t.includedCompanies)
 const extra=ceg-t.includedCompanies,monthly=t.base+(fo-t.includedSeats)*A.seatPrice+extra*A.companyPrice
 const products=(trial?A.trial.id:t.variations[cycle][fo])+':1'+(extra?','+A.extra.variations[cycle]+':'+extra:'')
 const p=new URLSearchParams({products,csomag:t.tier,ciklus:cycle,fo,ceg})
 if(trial)p.set('proba','1')
 return {href:A.paidCheckout+'?'+p,monthly,fo,ceg}
}
function tName(k){return A.tiers[k].label}
function update(motion=false){
 if(motion)for(const el of all('.sum,.billing,.calc output'))animate(el,[{opacity:.35},{opacity:1}],180)
 const six=state.cycle==='6havi',custom=state.fo>A.maxSeats||state.ceg>A.maxCompanies
 $('#fo').textContent=state.fo+' fő';$('#ceg').textContent=state.ceg+' cég'
 all('[data-cycle]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.cycle===state.cycle)))
 all('[data-inc]').forEach(b=>{let key=b.dataset.field;b.disabled=b.dataset.inc==='-1'?state[key]<=1:state[key]>(key==='fo'?A.maxSeats:A.maxCompanies)})
 all('.plan').forEach((el,i)=>{
 const k=A.order[i],buy=el.querySelector('.buy'),sum=el.querySelector('.sum'),bill=el.querySelector('.billing')
 if(custom){sum.textContent='Egyedi ár';bill.textContent='Kérj személyre szabott ajánlatot.';buy.innerHTML='<a class="btn" href="mailto:info@genmarketer.hu?subject=Egyedi%20ajánlat">Ajánlatot kérek</a>';el.querySelector('p strong').textContent=state.fo+' fő, '+state.ceg+' cég';return}
 const {href,monthly,fo,ceg}=quote(k),total=monthly*A.cycles['6havi'].multiplier,trial=!i&&!six&&state.fo<=A.trial.seats&&state.ceg<=A.trial.companies
 sum.textContent=ft(six?total/6:monthly)+'/hó'
 bill.textContent='Bruttó ár · '+(six?'6 havonta '+ft(total)+' egyben':'6 havival '+ft(total/6)+'/hó')
 buy.innerHTML=(trial?'<a class="btn" href="'+quote('pro',true).href+'">3 nap próba 990 Ft-ért →</a>':'')+'<a class="'+(trial?'secondary':'btn')+'" href="'+href+'">'+(trial?'Előfizetek, 19 990 Ft/hó':tName(k)+' előfizetés →')+'</a>'
 el.querySelector('p strong').textContent=fo+' fő, '+ceg+' cég'
 })
}
if($('#fo')){
 all('[data-inc]').forEach(b=>b.onclick=()=>{state[b.dataset.field]+=Number(b.dataset.inc);update(true);bindCheckout()})
 all('[data-cycle]').forEach(b=>b.onclick=()=>{state.cycle=b.dataset.cycle;update(true);bindCheckout()})
 update()
}
all('[data-offer]').forEach(a=>a.href=quote(a.dataset.offer,a.dataset.offer==='pro').href)
const anchors={top:'hero',work:'hogyan',plans:'arazas',knowledge:'csapat',help:'gyik',connect:'fiokok',media:'filmek',setup:'bekotes','munka-celoldal':'filmek',munkak:'hogyan','teljes-csapat':'csapat',letszam:'arazas',egyutt:'hogyan'}
Object.assign(anchors,{
 'use-casek':'hogyan','gm-orch':'hogyan',ujragondolas:'csapat','gm-mc-grid':'csapat',
 connectorok:'fiokok',kereso:'arazas','gm-a2-lfo':'arazas','gm-a2-lceg':'arazas',
 'gyik-kezdes':'gyik','gyik-feltetelek':'gyik','eves-fizetes':'arazas','hanyan-hasznalhatjak':'arazas',
 'nem-ertek-az-ai-hoz':'bekotes',telepites:'bekotes',adataim:'gyik'
})
const faqLinks={'ai-fiok':0,'mar-van-ugynoksegem':3,'tanacs-vagy-vegrehajtas':4,
 'kolthet-e-a-penzembol':5,'tobb-hirdetesi-fiok':7,szamla:8,'megsem-jo':9,garancia:10}
function resolveAnchor(){
 if(!document.body.classList.contains('home'))return
 const key=location.hash.slice(1).replace(/-cim$/,'')
 if(!key||key==='top')return
 let target
 if(Object.hasOwn(faqLinks,key)){
   target=all('#gyik details')[faqLinks[key]]
   if(target)target.open=true
 }else if(key==='velemenyek')target=$('#hogyan figure')
 else if(key==='osszehasonlitas')target=$('#arazas a[href="/csomagok/"]')
 else if(['tibor','tibor-nevjegy','karoly'].includes(key))target=$('footer a[href*="/rolunk/"]')
 else if(key.startsWith('gm-cx-'))target=$('#fiokok')
 else if(/^(wst|wsp|top3p|top3t|munka)-/.test(key)){
   const creative=/(video|design|kep|kreativ|celoldal)/.test(key)
   target=$(creative?'#filmek':'#hogyan')
   if(creative&&key.includes('video'))$('.studio button[data-tab="1"]')?.click()
 }else target=document.getElementById(Object.hasOwn(anchors,key)?anchors[key]:key)
 target?.scrollIntoView({block:target.matches('a,figure')?'center':'start'})
}
window.addEventListener('hashchange',resolveAnchor);resolveAnchor()



function bindCheckout(){
 all('.buy a,[data-offer]').forEach((a,i)=>{
 if(!a.href.startsWith(A.paidCheckout+'?'))return
 const params=new URL(a.href).searchParams
 const key=params.get('proba')==='1'?'pro_trial':params.get('csomag').replace('a2_','')
 a.dataset.gmCta=(a.hasAttribute('data-offer')?'pricing-table-':'pricing-')+(key==='pro_trial'?'pro':key==='pro'&&a.classList.contains('secondary')?'pro-paid':key)
 a.dataset.gmCheckout=key
 a.dataset.gmPackage=key
 })
 window.gmBindV5?.()
}

bindCheckout()


if($('#sizes'))$('#sizes').onclick=function(){
 const show=$('.ratios').hidden
 $('.ratios').hidden=!show;$('.bouquet').hidden=show
 this.setAttribute('aria-pressed',String(show))
 this.textContent=show?'← A három kreatív':'Mutasd három méretben →'
}
for(const v of all('video')){
 if(v.closest(".replay"))continue
 const play=()=>{if(v.paused)v.play().catch(()=>{v.controls=true});else v.pause()}
 v.addEventListener('keydown',e=>{if(!v.controls&&(e.key===' '||e.key==='Enter')){e.preventDefault();play()}})
 if(v===demo){v.addEventListener('click',play);continue}
 if(!v.closest('.movie'))continue
 const button=document.createElement('button')
 button.type='button'
 button.className='movie-play'
 button.setAttribute('aria-label',v.getAttribute('aria-label'))
 button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 4.7a1.5 1.5 0 0 1 2.3-1.26l12 7.3a1.48 1.48 0 0 1 0 2.52l-12 7.3A1.5 1.5 0 0 1 6 19.3Z"/></svg>'
 v.parentElement.append(button)
 v.removeAttribute('role')
 v.tabIndex=-1
 button.onclick=play
 v.addEventListener('click',()=>{if(!v.controls)play()})
 v.addEventListener('playing',()=>{
   v.controls=true
   v.tabIndex=0
   if(document.activeElement===button)v.focus({preventScroll:true})
   button.hidden=true
 })
 v.addEventListener('pause',()=>{button.hidden=false})
 v.addEventListener('ended',()=>{button.hidden=false;v.controls=false;v.tabIndex=-1;v.load()})
}


for(const button of all('.portrait')){
 const dialog=document.getElementById(button.getAttribute('aria-controls'))
 button.onclick=()=>{dialog.showModal();dialog.scrollTop=0}
 dialog.addEventListener('click',e=>{
   if(e.target!==dialog)return
   const rect=dialog.getBoundingClientRect()
   if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)dialog.close()
 })
}
