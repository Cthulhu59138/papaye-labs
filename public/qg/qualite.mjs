import {escape as e} from '../dashboard-model.mjs'
const states=['Bloqué','Réserves','Non évalué','Validé']
const decisions=['GO','GO avec réserves','NO GO','NON ÉVALUABLE']
const modes=['Appareil physique','Navigateur réel','Émulation','Analyse','Simulation','Non testé']
const labels=['Détectée','À confirmer','Confirmée','Affectée','En correction','À retester','Rouverte','','','Acceptée avec réserve']
const fmt=t=>t?new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(t):'Date inconnue'
const check=c=>{if(!c)throw Error()}
const valid=(n,m)=>Number.isInteger(n)&&n>=0&&n<m
const line=v=>typeof v==='string'&&v.length>0&&v.length<=100&&!/[<>@/\\\u0000-\u001f]/.test(v)
export function verify(d){
 const date=t=>Number.isSafeInteger(t)&&t>1609459200000&&t<=d.created
 check(d.schema===1&&date(d.created)&&d.expiry===d.created+7200000&&Number.isSafeInteger(d.now)&&d.now>=d.created&&d.now<8640000000000000)
 check(Array.isArray(d.rows)&&d.rows.length===5&&new Set(d.rows.map(r=>r.name)).size===5)
 check(typeof d.aligned==='boolean'&&Number.isSafeInteger(d.end)&&d.actions===d.rows.filter(r=>r.action).length)
 if(d.aligned)check(d.rows.every(r=>r.matched)&&d.end<=d.expiry+7200000)
 for(const r of d.rows){
  if(r.candidate!==undefined){
   check(!r.known&&!r.matched&&r.stage!==3&&!r.production&&r.confirmed===null&&line(r.candidate))
   check(r.previous===null||date(r.previous))
   check(r.deployed===null||line(r.deployed))
  }
  check(line(r.name)&&line(r.version)&&valid(r.stage,4)&&(r.decision===null||valid(r.decision,4)))
  check([r.known,r.matched].every(x=>typeof x==='boolean')&&Number.isSafeInteger(r.until)&&r.until>=d.created&&r.until<=d.expiry)
  check((r.control===null||date(r.control))&&(!r.matched||r.known)&&valid(r.production,3)&&(r.confirmed===null||date(r.confirmed)))
  if(r.production)check(r.known&&date(r.control)&&date(r.confirmed)&&r.confirmed>=r.control&&r.until<=r.control+2592000000&&r.until<=r.confirmed+2592000000)
  check(Array.isArray(r.issues)&&r.issues.length<=80&&r.issues.every(v=>Array.isArray(v)&&v.length===3&&valid(v[0],4)&&valid(v[1],10)&&labels[v[1]]&&valid(v[2],3)))
  check(Array.isArray(r.modes)&&r.modes.length<=6&&r.modes.every(k=>valid(k,6)))
  check(r.stage===3?r.production===2&&r.decision===0&&r.issues.length===0&&r.modes.length&&r.action==='':line(r.action))
  if(r.decision===2||r.issues.some(([p,s])=>p<2&&s>=2))check(r.stage===0)
  if(r.stage===1)check((r.decision===1||r.production===1)&&r.known)
 }
 return d
}
const filters=['Tous',...states,'P0 / P1','P2 / P3','Régressions']
const includes=(r,n)=>n===0||r.state===n-1||r.issues.some(([p,,g])=>n===5?p<2:n===6?p>1:n===7&&g===1)
const expand=(r,i)=>{
 const critical=r.issues.filter(([p])=>p<2).length
 const facts=[['Recette',r.decision===null?'Avis absent':decisions[r.decision]],['Dernier test',fmt(r.control)],['Support testé',r.modes.map(m=>modes[m]).join(' · ')||'Non précisé'],['Production',(r.green?'Validé':r.production===1?'Réserves':'Non évalué')+(r.confirmed?' · '+fmt(r.confirmed):'')]]
 if(r.candidate){
  facts[0][0]='Avis candidat'
  facts.splice(3,1,['Candidat',r.candidate+' · '+states[r.state]],['Service observé',r.deployed||'Version à confirmer'],['Contrôle du service',r.previous?'Réserves · contrôle partiel · '+fmt(r.previous):'Non évalué'])
 }
 const issue=r.issues.slice().sort(([a],[b])=>a-b).map(([p,s,g])=>'<li>P'+p+' · '+labels[s]+(g===1?' · Régression':g===2?' · Régression à préciser':'')+'</li>').join('')
 const next=r.action||(r.green?'':'Vérifier à nouveau la version en service')
 return '<details data-product="'+i+'"><summary><span><b>'+e(r.name)+'</b><small>'+e(r.candidate?'Candidat · '+r.candidate:r.version)+'</small>'+(r.candidate?'<small>Service · '+e(r.deployed||'à confirmer')+(r.previous?' · Réserves':' · Non évalué')+'</small>':'')+'</span><strong class="qs s'+r.state+'">'+states[r.state]+'</strong></summary>'+
 (next?'<p class="nextQ">'+(critical?'<b>'+critical+' P0 / P1 · </b>':'')+e(next)+'</p>':'')+
 '<dl>'+facts.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+e(v)+'</dd></div>').join('')+'</dl>'+
 (issue?'<h3>Écarts ouverts</h3><ul>'+issue+'</ul>':'<p>Aucun écart ouvert dans ce relevé.</p>')+
 '<p class="limitQ">'+(r.candidate?'Le statut du candidat ne change pas celui du service. ':!r.known?'Version hors du périmètre vérifié. ':!r.matched?'Version en service à rapprocher. ':r.production===1?'Accès, appareil ou cache à confirmer. ':!r.green?'Vérification à compléter. ':'')+'Limité aux contrôles indiqués. Aucun essai sur appareil déduit.</p></details>'
}
export const version='q1c'
export function quality(api,current,host,onError=()=>{}){
 let notice="",pending=null
 let data,serial=0,timer,limit,why='Chargement',disabled=false,filtersOpen=false,filter=0,started=0,mono=0
 const now=()=>data?.now+Math.max(0,Date.now()-started,performance.now()-mono)
 function view(){
  const rows=data?.rows||[]
  const stale=why||(!data?'Flux absent':now()>=data.expiry?'Relevé expiré':rows.some(r=>!r.known)?'Version à rapprocher':rows.some(r=>now()>=r.until)?'Contrôle ancien':!data.aligned||now()>=data.end?'Version en service à confirmer':'')
  const items=rows.map(r=>{
   const green=!stale&&r.stage===3
   return {...r,green,state:r.stage===3&&!green?2:r.stage}
  }).sort((a,b)=>a.state-b.state||Number(b.issues.some(([p])=>p<2))-Number(a.issues.some(([p])=>p<2)))
  const counts=states.map((_,k)=>items.filter(r=>r.state===k).length)
  const todo=items.filter(r=>!r.green).length
  // Une seule facette, huit choix exclusifs, toujours calculés sur tous les produits.
  const totals=filters.map((_,i)=>items.filter(r=>includes(r,i)).length)
  return {items,stale,counts,todo,totals}
 }
 function markup(full){
  if(disabled)return full?'<button class="link" data-tab="qg">Retour à l’accueil</button><p>Vue indisponible.</p>':''
  const {items,stale,counts,todo,totals}=view()
  // Pendant la lecture, un ancien vert ne vaut plus confirmation. Ne perdre
  // le choix qu'après arbitrage sur la réponse ou l'incident définitif.
  if(why!=='Actualisation'&&pending!==null){filter=pending;pending=null;notice=''}
  if(filter&&!totals[filter]){
   if(why==='Actualisation')pending=filter
   notice='Filtre « '+filters[filter]+' » '+(pending!==null?'en vérification':'retiré, aucun produit compatible')+'. Retour à Tous.'
   filter=0
  }
  const alert=stale?'État non actualisé':''
  const note=stale?stale+' · '+fmt(data?.created):!todo?'Rien à décider':todo+' suite'+(todo>1?'s':'')+' à examiner'
  const chips=items.length?'<span class="chipsQ">'+states.map((s,k)=>'<span><b>'+counts[k]+'</b> '+s+'</span>').join('')+'</span>':''
  const retry='<button type="button" class="retryQ" data-qa-retry>'+(stale?'Réessayer':'Actualiser')+'</button>'
  if(!full)return '<div class="peekQ"><button type="button" data-tab="quality"><span class="titleQ"><b>Qualité</b><span>'+ (alert||note) +'</span><b aria-hidden="true">›</b></span>'+chips+(alert?'<small>'+note+'</small>':'')+'</button>'+(stale?retry:'')+'</div>'
  const tabs=filters.map((s,k)=>'<button data-qfilter="'+k+'" aria-pressed="'+(k===filter)+'"'+(totals[k]?'':' disabled')+'>'+s+' · '+totals[k]+'</button>').join('')
  const blocked=items.filter(r=>r.state===0).map(r=>e(r.name)).join(', ')
  const visible=items.filter(r=>includes(r,filter))
  return '<div class="detailQ"><button class="link" data-tab="qg">‹ Accueil</button><h1>Qualité</h1><p>Studio QA · contrôle transversal</p>'+
   '<div class="healthQ '+(stale?'warnQ':'')+'"><div role="status" aria-atomic="true"><b>'+(alert||note)+'</b><small>'+(stale?note:'Relevé du '+fmt(data.created))+'</small></div>'+retry+'</div>'+
   (blocked?'<p class="dangerQ">'+(stale?'Derniers blocages connus':'Bloqué')+' · '+blocked+'</p>':'')+
   (items.length?'<p class="hintC">Suivi du studio · lecture seule · heure de Paris</p><div class="barQ"><p class="countQ" role="status">'+visible.length+' sur '+items.length+' produits'+(filter?' · '+filters[filter]:'')+(notice?'<span class="reasonQ">'+e(notice)+'</span>':'')+'</p><button class="tuneQ" data-showfilters aria-controls="filtersQ" aria-expanded="'+filtersOpen+'">'+(filtersOpen?'Masquer les filtres':'Filtrer')+'</button></div><div id="filtersQ" class="filtersQ" role="group" aria-label="Filtrer les produits" '+(filtersOpen?'':'hidden')+'>'+tabs+'</div>'+
   '<div class="rowsQ">'+visible.map(r=>expand(r,data.rows.findIndex(x=>x.name===r.name))).join('')+'</div>':'<p>Dernière vérification inconnue. Réessayer pour consulter les produits.</p>')+'</div>'
 }
 function paint(reset=false){
  const root=host.querySelector('#qaView')
  if(!root||!current())return
  const focus=root.contains(document.activeElement)?document.activeElement:null
  const open=reset?[]:[...root.querySelectorAll('details[open]')].map(el=>el.dataset.product)
  root.innerHTML=markup(root.dataset.full==='yes')
  for(const el of root.querySelectorAll('details'))el.open=open.includes(el.dataset.product)
  if(focus){
   const selector=focus.matches('summary')?'[data-product="'+focus.parentNode.dataset.product+'"] summary':focus.hasAttribute('data-qfilter')?'[data-qfilter="'+focus.dataset.qfilter+'"]':focus.hasAttribute('data-showfilters')?'[data-showfilters]':focus.hasAttribute('data-tab')?'[data-tab]':'[data-qa-retry]'
   const target=root.querySelector(selector)
   const fallback=root.querySelector('[data-qfilter="0"]')??host.querySelector('#main')
   ;(target&&!target.disabled?target:filtersOpen?fallback:root.querySelector('[data-showfilters]')||host.querySelector('#main'))?.focus({preventScroll:true})
  }
 }
 function invalidate(){serial++;clearTimeout(timer);clearTimeout(limit);why='Vérification impossible';paint()}
 function clear(){serial++;clearTimeout(timer);clearTimeout(limit);data=null;disabled=true;filter=0;pending=null;notice=''}
 async function refresh(){
  const id=++serial,start=Date.now(),at=performance.now()
  clearTimeout(timer);clearTimeout(limit)
  why='Actualisation';paint()
  try{
   const x=await Promise.race([api('/api/qualite'),new Promise((_,reject)=>{limit=setTimeout(()=>reject(Error()),3000)})])
   if(!current()||id!==serial)return
   check(Math.max(Date.now()-start,performance.now()-at)<=3000);verify(x);if(data&&x.created<data.created)throw Error()
   data=x;started=start;mono=at;disabled=false;why=''
   const delay=Math.min(x.expiry,x.end||x.expiry,...x.rows.map(r=>r.until))-now()
   if(delay>0)timer=setTimeout(()=>{if(id===serial&&current()){why='Validité à renouveler';try{paint()}catch{onError()}}},Math.floor(delay))
  }catch(err){
   if(!current()||id!==serial)return
   if([401,403].includes(err?.status)){clear();if(err.status===403){const msg=host.querySelector('#flashC');if(msg)msg.textContent='Accès Qualité refusé.'}}
   else why='Vérification impossible'
  }finally{if(id===serial)clearTimeout(limit)}
  paint()
 }
 return {clear,invalidate,refresh,paint,select(i){
  const k=Number(i)
  if(!valid(k,filters.length)||!view().totals[k]){paint();return}
  pending=null;notice='';filter=k;paint(true)
 },toggle(){filtersOpen=!filtersOpen;paint()},reset(){filter=0;filtersOpen=false;pending=null;notice=''}}
}
