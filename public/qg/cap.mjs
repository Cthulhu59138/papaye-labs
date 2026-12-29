import {escape as e,safeHref} from '../dashboard-model.mjs'
import {glyph as icon} from '../qg.mjs'
import {isOpen,orderMarkup} from '../qg-queue.mjs'
const tabs=[['qg','Accueil'],['projects','Projets'],['studio','Studios'],['overview','Journal']]
const tidy=x=>String(x??'').toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu,'').trim()
const when=t=>Number.isFinite(Date.parse(t))?new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(t)):'date inconnue'
const age=t=>{const n=Math.floor((Date.now()-Date.parse(t))/60000);return !Number.isFinite(n)||n<0?'date à vérifier':n<60?n+' min':n<1440?Math.floor(n/60)+' h '+n%60+' min':Math.floor(n/1440)+' j'}
const recent=t=>Date.now()>=Date.parse(t)&&Date.now()-Date.parse(t)<=5400000
const btn=(k,v,s,c='')=>`<button type="button" class="${c}" data-${k}="${e(String(v))}">${s}</button>`
const arrow=icon('next'),point=icon('external')
const nav=(k,s)=>btn('tab',k,s,'link')
const name=s=>s?.id==='studio'?'Studio jeux':s?.name||'Studio inconnu'
function external(url,label,archive=false){
 const u=safeHref(url);if(!u)return ''
 const h=new URL(u)
 if(h.port)return ''
 if(archive?!(h.hostname==='chatgpt.com'||h.hostname.endsWith('.chatgpt.site')):(!/^[a-z0-9-]+\.papaye-labs\.fr$/.test(h.hostname)||h.hash||h.search))return ''
 return `<a class="${archive?'arch':'go'}" href="${e(u)}" target="_blank" rel="noreferrer noopener" referrerpolicy="no-referrer">${e(label)} ${point}</a>`
}
const blockedRow=p=>p.status!=='Terminé'&&(p.status==='Bloqué'||p.brief?.state==='Bloqué')
function group(data){
 const all=new Map()
 for(const p of data.projects){
  const k=p.brief?.group?'g:'+p.brief.group:'p:'+p.id
  if(!all.has(k))all.set(k,[])
  all.get(k).push(p)
 }
 return [...all.values()].map((rows,i)=>{
  const blocker=rows.find(blockedRow)
  const p=blocker||rows[0], b=p.brief||{}, closed=rows.every(x=>x.status==='Terminé'), review=rows.find(x=>x.review&&!x.review.closed)?.review
  const act=!closed&&!blocker&&b.task&&b.rank&&(b.state!=='À décider'||review)
  const status=blocker?'Bloqué':closed?'Terminé':b.state||p.status
  const href=rows.find(x=>x.brief?.href)?.brief.href
  const title=b.title||p.title
  const kind=blocker?'blocked':closed?'archives':status==='À décider'&&review?'decide':status==='En attente'||status==='En pause'?'wait':(act||['Installé','Essai requis','Disponible'].includes(status))?'try':'team'
  const short=b.task||(blocker&&p.next)||(closed?'Dossier clôturé.':p.status==='À cadrer'?'Préparer le périmètre avant de commencer.':'Consulter la dernière étape avec l’équipe.')
  return {i,rows,p,b,title,href,review,status,kind,short,rank:act?b.rank:Infinity,cat:b.category||'Autres'}
 }).sort((a,b)=>Number(!!b.b.priority)-Number(!!a.b.priority)||a.rank-b.rank||a.i-b.i)
}
// Extension facultative. Le démarrage et le relevé ne doivent jamais l'attendre.
function quality(api,current,host){
 let widget,loading=false,attempt=0,generation=0,deadline
 function fallback(){
  const root=host.querySelector('#qaView')
  if(!root||!current())return
  const full=root.dataset.full==='yes'
  root.innerHTML=(full?'<button class="link" data-tab="qg">‹ Accueil</button>':'')+
   '<div class="healthQ warnQ"><div role="status"><b>Qualité · État non actualisé</b><small>'+
   (loading?'Chargement…':'Module indisponible')+'</small></div>'+
   (loading?'':'<button class="retryQ" type="button" data-qa-retry>Réessayer</button>')+'</div>'
 }
 function drop(){
  generation++;clearTimeout(deadline);loading=false
  const old=widget;widget=null
  try{old?.clear()}catch{}
 }
 function fail(id){
  if(id!==generation)return
  drop();fallback()
 }
 function invoke(key,...args){
  const id=generation
  if(!widget){if(key==='paint')fallback();return}
  try{Promise.resolve(widget[key](...args)).catch(()=>fail(id))}catch{fail(id)}
 }
 function refresh(){
  if(!current()||loading)return
  if(widget)return invoke('refresh')
  loading=true
  const id=++generation
  const valid=()=>current()&&id===generation
  deadline=setTimeout(()=>fail(id),2000)
  import('./qualite.mjs?v=q1c'+(attempt++?'&retry='+attempt:'')).then(mod=>{
   if(!valid())return
   if(mod.version!=='q1c')throw Error()
   widget=mod.quality(api,valid,host,()=>fail(id))
   for(const key of ['paint','refresh','clear','invalidate','toggle','select','reset'])
    if(typeof widget[key]!=='function')throw Error()
   clearTimeout(deadline);loading=false
   invoke('refresh')
  }).catch(()=>fail(id))
 }
 return {refresh,clear:drop,paint:()=>invoke('paint'),select:i=>invoke('select',i),
  reset:()=>invoke('reset'),toggle:()=>invoke('toggle'),invalidate(){
   if(widget)invoke('invalidate')
   else {drop();fallback()}
  }}
}
export function createReader(){
 let dispose
 function clear(){dispose?.();dispose=null}
 async function mount(host,api,state,brand,logout){
  clear()
  let alive=true,data,model,items=[],route='qg',query='',cat='',stage='',origin='',last=0,serial=0,loading=false,closeFocus,seq=0
  const current=()=>alive&&state.authenticated&&state.reader
  const qa=quality(api,current,host)
  const get=k=>host.querySelector('#'+k)
  const find=i=>items.find(x=>x.i===Number(i))
  const by=id=>data.studios.find(s=>s.id===id)
  const involved=(p,id)=>p.studio===id||p.assignment?.partners?.includes(id)
  const fresh=()=>!deferred&&!data?.progress?.late&&data?.progress?.nas==='current'&&recent(data?.progress?.reviewedAt)
  const activeFor=s=>data.projects.filter(p=>p.assignment?.active&&recent(p.assignment.at)&&involved(p,s.id)&&(!p.assignment.activeStudios||p.assignment.activeStudios.includes(s.id)))
  const busy=s=>fresh()&&recent(s.capacity?.at)&&activeFor(s).length===1
  const busyNames=()=>data.studios.filter(busy).map(s=>name(s)+' · '+(activeFor(s)[0].brief?.title||activeFor(s)[0].title))
  const stamp=()=>data?.progress?.reviewedAt?'Relevé · '+age(data.progress.reviewedAt):'Relevé'
  const jobText=()=>!fresh()?'Activité à revérifier':busyNames().length?'En cours · '+busyNames().join(', '):'Aucun travail en cours confirmé'
  function top(){
   host.innerHTML=`<div class="cap q-reader workspace-body">
    <header class="barC"><div class="bound">
    ${btn('tab','qg','<img width="38" height="38" src="/qg/papaye-solaires-a1-standard-192.png" alt="">Papaye <b>QG</b>','logoC')}
    <button class="timeC" data-refresh aria-label="Actualiser le relevé"><span id="stamp">${stamp()}</span><svg class="q-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6"/></svg></button>
    <button class="leaveC" data-signout>Sortir</button></div></header>
    <nav class="navC" aria-label="QG">${tabs.map(([k,t])=>`<button data-tab="${k}" ${route===k?'aria-current="page"':''}>${icon(k==='studio'?'business':k)}${t}</button>`).join('')}</nav>
    <main id="main" tabindex="-1" class="bound"><div id="flashC" role="status"></div><div id="surface"></div></main>
    <dialog id="sheet" aria-labelledby="sheetTitle"></dialog></div>`
  }
  const open=(x,label='Détails')=>btn('item',x.i,label+arrow,'moreC')
  const launch=x=>x.href?external(x.href,x.rows.find(p=>p.brief?.href===x.href)?.brief.cta||'Ouvrir'):''
  function row(x,action=false){
   const choice=x.kind==='decide',tag=choice?'Choix':x.status,ic=choice?'design':x.href?'web':x.kind==='wait'?'overview':'tasks'
   return `<article class="lineC ${choice?'decisionC':''}">
    <button class="selectC" data-item="${x.i}"><span class="symbolC">${icon(ic)}</span><span class="copyC"><strong>${e(x.title)}</strong>
    ${!action?`<small>${e(x.cat)} · ${e(tag)}${['blocked','wait'].includes(x.kind)?' · '+e(name(by(x.p.studio))):''}${x.rows.length>1?' · '+x.rows.length+' fiches':''}</small>`:''}
    <span>${e(x.short)}</span></span>${arrow}</button>
    ${x.href?`<div class="ctaC">${launch(x)}</div>`:''}</article>`
  }
  function home(){
   const list=items.filter(x=>Number.isFinite(x.rank)).slice(0,5)
   const unknown=items.some(x=>x.rows.some(p=>p.status==='En attente de décision'&&!p.brief?.state))
   const count=list.length
   const lead=list.find(x=>x.b.priority)
   const choices=list.filter(x=>x!==lead&&x.kind==='decide'), tests=list.filter(x=>x!==lead&&x.kind!=='decide')
   const blocked=items.filter(x=>x.kind==='blocked')
   const wait=items.filter(x=>x.kind==='wait'),team=items.filter(x=>x.kind==='team')
   const section=(s,arr)=>arr.length?`<section><h2>${s}<span>${arr.length}</span></h2><div class="paper">${arr.map(x=>row(x,true)).join('')}</div></section>`:''
   const first=lead
   return `<h1 class="srC">Pilotage</h1>
    ${!fresh()?'<p class="warnC" role="status">Dernier relevé à revérifier. Les actions ci-dessous sont à confirmer.</p>':''}
    ${btn('tab','studio','<span class="led"></span><span id="jobText">'+e(jobText())+'</span>'+arrow,'pulseC')}
    <div class="flagsC">
     ${blocked.length?btn('stage','blocked',`<b>Bloqués · ${blocked.length}</b><span>${e(blocked[0].title)} · ${e(name(by(blocked[0].p.studio)))}</span>${arrow}`,'blockC'):'<p class="clearC">Aucun blocage signalé</p>'}
     ${wait.length?btn('stage','wait',`<b>En attente · ${wait.length}</b>${arrow}`,'waitingC'):'<p class="clearC">En attente · 0</p>'}
    </div>
    <div id="qaView" aria-live="polite"></div>
    <div class="columnsC"><div>
    ${first?`<section class="leadC"><div class="eyebrowC">D’abord ${lead?'· '+e(name(by(first.p.studio)))+' · essai tablette':'· suivi'}</div>
    <h2>${e(first.title)}</h2><p>${e(first.short)}</p>
    <div class="actionC">${launch(first)}${open(first,'Détail et priorité')}</div></section>`:''}
    ${choices.length?section('À décider',choices):unknown?'<p class="zeroC">Des choix restent à vérifier avec l’équipe.</p>':'<p class="zeroC">Aucun choix proposé dans les projets.</p>'}
    ${!list.length?'<p>Pas de sélection vérifiée. Consulte les fiches à jour dans Projets.</p>':''}
    </div><div>${section('Autres essais',tests)}
    ${team.length?`<section><h2>Côté équipe</h2><div class="paper">${btn('stage','team',`<b>À préparer · ${team.length}</b><span>${e(team.slice(0,2).map(x=>x.title).join(', '))}${team.length>2?'…':''}</span>${arrow}`,'queueC')}</div></section>`:''}
    ${nav('projects','Voir les '+items.length+' projets '+arrow)}
    <p class="hintC">${count} action${count===1?' proposée':'s proposées'} pour toi. Les autres essais restent dans Projets. Aucun envoi automatique.</p></div></div>`
  }
  const states=[['ready','Disponibles'],['decide','Décisions prêtes'],['try','Essais possibles'],['blocked','Bloqués'],['wait','En attente'],['team','À préparer'],['archives','Terminés']]
  const stages=new Map(states)
  const total=n=>n+' projet'+(n===1?'':'s')
  // Rechercher une fiche qui porte simultanément les critères, puis compter le projet une fois.
  function matches(x,q,f){
   if(f.cat&&x.cat!==f.cat)return false
   if(f.stage&&f.stage!=='ready'&&x.kind!==f.stage)return false
   return x.rows.some(p=>{
    if(f.origin&&!involved(p,f.origin))return false
    if(f.stage==='ready'&&!['Disponible','Installé'].includes(p.brief?.state||p.status))return false
    if(f.stage==='blocked'&&!blockedRow(p))return false
    if(!q)return true
    return [x.cat,p.brief?.title,p.brief?.state,p.brief?.task,p.title,p.version,p.status,p.id,p.assignment?.unit,name(by(p.studio)),
     ...(p.assignment?.partners||[]).map(id=>name(by(id))),p===x.p?x.short:''].some(v=>tidy(v).includes(q))
   })
  }
  function projects(){
   return `<h1>Projets</h1><div class="filtersC">
   <label class="searchC">${icon('search')}<input type="search" id="findC" placeholder="Nom, studio, version…" aria-label="Rechercher des projets" autocomplete="off" value="${e(query)}"></label>
   <select id="stageC" aria-label="État des projets"></select>
   <select id="teamC" aria-label="Studio associé"></select></div>
   <div id="categoriesC" class="catC" role="group" aria-label="Catégorie"></div>
   <div class="countC"><span role="status" aria-atomic="true" id="counter"></span>
    <button class="link" data-clear-filters>Retirer les filtres</button>${btn('reset','','Effacer','link')}</div>
   <div id="resolveC"></div><div id="results"></div>`
  }
  function results(notice=''){
   const q=tidy(query),f={stage,origin,cat}
   const list=filters=>items.filter(x=>matches(x,q,filters))
   const arr=list(f),n=arr.reduce((a,x)=>a+x.rows.length,0)
   const active=Object.keys(f).filter(k=>f[k])
   const label=k=>({stage:'État · '+(stages.get(stage)||stage),origin:'Studio · '+name(by(origin)),cat:'Catégorie · '+cat})[k]
   const empty=!arr.length
   get('surface').querySelector('[data-clear-filters]').hidden=!active.length
   const count=total(arr.length)+' · '+n+' fiche'+(n===1?'':'s')
   get('resolveC').replaceChildren()
   const facet=(key,id,all,values)=>{
    const control=get(id)
    control.hidden=empty
    if(empty){control.replaceChildren();return}
    const options=[[ '',all ],...values].map(([k,v])=>[k,v,list({...f,[key]:k}).length]).filter(([, ,size])=>size>0)
    if(key==='cat'){
     const focus=document.activeElement?.dataset?.cat
     control.innerHTML=options.map(([k,v,size])=>`<button data-cat="${e(k)}" aria-pressed="${k===cat}">${e(v)} · ${size}</button>`).join('')
     if(focus!=null)Array.from(control.children).find(b=>b.dataset.cat===focus)?.focus({preventScroll:true})
    }else control.innerHTML=options.map(([k,v,size])=>`<option value="${e(k)}" ${k===f[key]?'selected':''}>${e(v)} · ${size}</option>`).join('')
   }
   facet('stage','stageC','Tous les états',states)
   facet('origin','teamC','Tous les studios',data.studios.map(s=>[s.id,name(s)]))
   facet('cat','categoriesC','Tout',[...new Set(items.map(x=>x.cat))].map(v=>[v,v]))
   let hint=''
   if(empty){
    const hit=list({})
    hint=!items.length?'Aucun projet dans ce relevé.':!q?'Filtres incompatibles avec le nouveau relevé.':!hit.length?'Aucun résultat pour ce texte.':'Recherche incompatible avec les filtres.'
    // Ne jamais élargir sans geste. À égalité conserver état puis studio puis catégorie.
    const keep=[7,6,5,3,4,2,1,0].map(mask=>Object.fromEntries(active.filter(k=>mask&({stage:4,origin:2,cat:1})[k]).map(k=>[k,f[k]])))
     .find(subset=>list(subset).length)
    const drop=keep?active.filter(k=>!keep[k]):[]
    if(drop.length===active.length)get('surface').querySelector('[data-clear-filters]').hidden=true
    get('resolveC').innerHTML=`<p aria-hidden="true">${e(hint)}</p>
     ${active.length?'<p>Filtres conservés · '+e(active.map(label).join(' / '))+'</p>':''}
     ${drop.length?btn('relax',drop.join(','),'Voir '+total(list(keep).length)+' sans '+e(drop.map(label).join(' / ')),'link'):''}
     ${query?btn('unsearch','','Effacer le texte','link'):''}`
   }
   get('counter').textContent=[notice,count].filter(Boolean).join(' · ')
   if(hint){
    const info=document.createElement('span');info.className='srC';info.textContent=' · '+hint
    get('counter').append(info)
   }
   get('results').innerHTML=empty?'':`<div class="paper gridC">${arr.map(x=>row(x)).join('')}</div>`
  }

    function board(r){
      if(!r?.entries?.length)return '';
      return `<section class="rq-board" aria-label="Éléments de décision">
        <p class="rq-context">${e(r.context)}</p>
        <p class="rq-hint">Touchez une image pour l’agrandir.</p>
        <div class="rq-grid">${r.entries.map((a,i)=>`<button type="button" class="rq-tile${a.confirmed?' rq-ok':''}" data-preview="${i}" data-asset="${e(a.asset)}" aria-label="Agrandir · ${e(a.title)} · ${e(a.status)}">
          <span class="rq-img" aria-hidden="true">Chargement…</span>
          <span class="rq-title">${e(a.title)}</span><span class="rq-state">${a.confirmed?'✓ ':''}${e(a.status)}</span>
        </button>`).join('')}</div>
        <div class="rq-advice"><b>${r.closed?'Décision retenue':'Notre conseil'}</b><p>${e(r.recommendation)}</p></div>

        <p class="rq-route">${e(r.instruction)}</p><small>${e(r.source)}</small></section>`;
    }
    const media=new Map();
    function resetMedia(){
      for(const item of media.values())if(item.url)URL.revokeObjectURL(item.url);
      media.clear();
      host.querySelector('.rq-view')?.remove();
    }
    async function showImage(box,id,format,label){
      if(!/^[0-9]{1,3}$/.test(id)||!current()||!box.isConnected)return;
      const key=id+'/'+format;
      if(!media.has(key)){
        const record={};
        media.set(key,record);
        record.ready=api('/api/qg-media/'+key,{download:true}).then(blob=>{
          if(!current()||media.get(key)!==record)return;
          if(blob.type!=='image/png')throw Error();
          return record.url=URL.createObjectURL(blob);
        }).catch(()=>{if(media.get(key)===record)media.delete(key);});
      }
      const url=await media.get(key).ready;
      if(!current()||!box.isConnected)return;
      if(!url){box.textContent='Image indisponible';return;}
      const img=new Image();img.alt=label;
      img.onerror=()=>{box.textContent='Image indisponible';};
      img.src=url;box.replaceChildren(img);
    }
    function thumbnails(root){
      for(const b of root.querySelectorAll('[data-preview]')){
        const detail=b.closest('.r-project');
        if(detail&&!detail.open)continue;
        void showImage(b.querySelector('.rq-img'),b.dataset.asset,'thumb','');
      }
    }
    function enlarge(b){
      const title=b.querySelector('.rq-title').textContent;
      const dialog=document.createElement('dialog');
      dialog.className='rq-view';
      dialog.setAttribute('aria-labelledby','rq-caption');
      dialog.innerHTML=`<div class="rq-bar"><strong id="rq-caption">${e(title)}</strong><button type="button" class="button subtle" autofocus>Fermer</button></div>
        <div class="rq-full" role="status">Chargement…</div><p>${e(b.querySelector('.rq-state').textContent)}</p>`;
      host.append(dialog);
      dialog.querySelector('button').onclick=()=>dialog.close();
      dialog.onclose=()=>{dialog.remove();if(b.isConnected)b.focus({preventScroll:true});};
      dialog.showModal();
      void showImage(dialog.querySelector('.rq-full'),b.dataset.asset,'full',title);
    }
  function evidence(p){
   const s=by(p.studio),a=p.assignment
   const assets=(p.links||[]).map(([label,url])=>external(url,label,true)).join('')
   const assignment=a?'<details class="assignmentC"><summary>Qui fait quoi</summary><dl>'+[
    ['Unité',a.unit],['Tâche',a.task],['Date du point',when(a.at)],['Partenaires',(a.partners||[]).map(id=>name(by(id))).join(', ')||'Aucun indiqué'],
    ['Activité',activeFor(s).length>1?'Affectation à clarifier':!a.active?'Aucune activité confirmée':busy(s)&&activeFor(s)[0]===p?'Travail signalé':'À revérifier']
   ].map(([k,v])=>'<dt>'+k+'</dt><dd>'+e(v||'Non renseigné')+'</dd>').join('')+'</dl></details>':''
   return `<section class="proofC"><h3>${e(p.title)}</h3><p>${e(p.version)} · ${e(p.status)}</p>
    <dl>${[['Essai et installation',p.physical],['Constat',p.checkpoint],['Suite du relevé',p.next],['Responsable',name(s)],['Soutien',a?.support],['Priorité',a?.priority],['Source',p.source],['Fiche',p.id],['Date',p.date]].filter(x=>x[1]).map(([k,v])=>`<dt>${k}</dt><dd>${e(v)}</dd>`).join('')}</dl>
    ${assignment}
    ${assets?'<details><summary>Liens historiques · versions antérieures possibles</summary>'+assets+'</details>':''}
    ${btn('unit',p.studio,'Détail du studio '+arrow,'link')}</section>`
  }
  function sheet(title,html){
   const d=get('sheet');resetMedia()
   if(!d.open)closeFocus=document.activeElement
   d.innerHTML=`<header><h2 id="sheetTitle">${e(title)}</h2><button data-close aria-label="Fermer le détail" autofocus>×</button></header><div class="sheetBody">${html}</div>`
   if(!d.open)d.showModal()
   d.scrollTop=0;d.querySelector('[data-close]').focus({preventScroll:true})
   thumbnails(d)
  }
  // Journal en lecture seule. Aucune corrélation entre un texte copié et un reçu.
  const observed=new Map()
  let deferred=false
  const failed=j=>/^Échec(?:$| )/.test(j.status)
  const chain=['En attente','Reçue','Prise en compte','En exécution','Exécutée']
  function acceptJournal(q){
   if(!Array.isArray(q?.studios)||!Array.isArray(q.journal))return null
   const seen=new Set(),updates=[]
   for(const j of q.journal){
    if(!j||typeof j.id!=='string'||!j.id.trim()||seen.has(j.id)||!Array.isArray(j.events)||!j.events.length||
      !j.studio||!j.action||j.action==='first'&&!j.item||typeof j.status!=='string'||q.studios.filter(s=>s?.id===j.studio).length!==1)return null
    seen.add(j.id)
    const last=j.events.length-1,terminal=failed(j)||j.status==='Exécutée'
    const times=j.events.map(v=>Date.parse(v?.at))
    if(times.some((v,i)=>!Number.isFinite(v)||v>Date.now()||i>0&&v<times[i-1])||
       times[last]!==Date.parse(j.at)||j.events[last].status!==j.status||j.open!==!terminal||
       !j.events.every((v,i)=>v.status===chain[i]||(i===last&&i>0&&i<=4&&terminal)))return null
    const prev=observed.get(j.id)
    if(prev&&(prev.item!==j.item||prev.studio!==j.studio||prev.action!==j.action||
       !prev.events.every((v,i)=>v.status===j.events[i]?.status&&v.at===j.events[i]?.at)||
       !prev.open&&prev.events.length!==j.events.length))return null
    updates.push(j)
   }
   for(const j of updates)observed.set(j.id,j)
   return q
  }
  function priorityStatus(p){
   if(!model)return 'Suivi indisponible · aucun ordre vérifiable.'
   const entries=model.journal.filter(j=>j.studio===p.studio&&j.item===p.id&&j.action==='first')
    .sort((a,b)=>Date.parse(b.events[0].at)-Date.parse(a.events[0].at))
   const j=entries[0]
   const known=[...observed.values()].filter(r=>r.studio===p.studio&&r.item===p.id&&r.action==='first')
   if(known.some(r=>!j||Date.parse(r.events[0].at)>Date.parse(j.events[0].at)))return 'Suivi indisponible · dernière référence absente.'
   if(!j)return 'Aucune demande de priorité visible dans le journal.'
   if(entries.length>1&&Date.parse(entries[1].events[0].at)===Date.parse(j.events[0].at))return 'Suivi à revérifier · références simultanées.'
   const label='Dernière demande connue · '+when(j.at)+' · Paris · réf. '+j.id+' · '
   if(failed(j))return label+'Échec. Vérifier le motif dans le journal avant toute reprise.'
   if(j.status==='Exécutée'&&j.events.length!==5)return label+'historique incomplet · rang à revérifier.'
   const status=j.status==='En attente'?'En attente · réception non confirmée':j.status
   // The current API contains no independent confirmation of the exact team order.
   return label+status+' · '+(fresh()&&!deferred&&data.health?.state==='current'&&recent(j.at)?'rang non confirmé.':'rang actuel à revérifier.')
  }
  function updateReceipt(){
   const node=get('receipt')
   if(!node)return
   const msg=priorityStatus(find(node.dataset.index).p)
   if(msg!==node.textContent)node.textContent=msg
  }
  function updateJournal(){
   if(route!=='overview')return
   const surface=get('surface'),blocks=[...surface.querySelectorAll('details')]
   const key=d=>d.closest('.q-receipt')?.querySelector('small')?.textContent||'compteurs'
   const opened=blocks.filter(d=>d.open).map(key),focus=blocks.find(d=>d.contains(document.activeElement))
   const scroll=window.scrollY
   surface.innerHTML=journal()
   for(const d of surface.querySelectorAll('details')){
    d.open=opened.includes(key(d))
    if(focus&&key(focus)===key(d))d.querySelector('summary').focus({preventScroll:true})
   }
   window.scrollTo(0,scroll)
  }
  function detail(x){
   const review=x.review||x.rows.find(p=>p.review)?.review
   const permitted=x.b.task&&x.kind!=='archives'&&(!x.b.priority||items.filter(i=>Number.isFinite(i.rank)).slice(0,5).includes(x))
   const choices=permitted&&x.kind==='decide'?review.options:[]
   sheet(x.title,`<p class="eyebrowC">${e(x.cat)} · ${e(x.status)}</p><h3>${e(x.short)}</h3>
    ${x.b.why?'<p>'+e(x.b.why)+'</p>':''}${x.b.note?'<p class="warnC">'+e(x.b.note)+'</p>':''}
    ${permitted&&x.b.priority?'<p><b>Relais · '+e(x.p.assignment?.unit||name(by(x.p.studio)))+' avec '+e(name(by(x.p.studio)))+'</b><br>Colle le brouillon dans la conversation avec Moon Moon. Le QG ne modifie pas la file.</p><p role="status" id="receipt" data-index="'+x.i+'">'+e(priorityStatus(x.p))+'</p>':''}
    ${launch(x)}${x.rows.filter(p=>p!==x.p&&p.brief?.task).map(p=>'<p>'+e(p.brief.task)+'</p>').join('')}
    ${board(review)}
    ${choices.length?`<fieldset><legend>Préparer ma réponse</legend>${choices.map(([v],i)=>btn('option',i,e(v)+'<small>'+e(choices[i][1])+'</small>','optionC')).join('')}</fieldset>`:''}
    ${permitted?`<div class="draftC"><label for="draft">Brouillon non envoyé · message à Moon Moon</label>
     ${x.b.priority?btn('intent','test','Donner mon retour','link')+btn('intent','rank','Demander la priorité','link'):''}
     <textarea id="draft" rows="4" maxlength="900" autocomplete="off" spellcheck="false"></textarea>
     <button data-copy class="go">Copier la demande</button><p id="feedback" role="status">À coller dans la conversation. Aucun envoi depuis le QG. Copie le texte avant de quitter cette page.</p></div>`:''}
    <h2>Versions et preuves</h2>${x.rows.map(evidence).join('')}`)
   const t=get('draft')
   if(t)t.value='Moon Moon, concernant « '+x.title+' », '+(x.kind==='decide'?'je souhaite revoir les options avant de choisir.':x.kind==='try'?'voici mon retour d’essai à préciser.':'peux-tu vérifier la prochaine étape et me faire un point ?')
   const rankMessage='Moon Moon, merci de garder « '+x.title+' » en tête des priorités de '+name(by(x.p.studio))+' en cas de conflit. Confirme-moi l’ordre retenu avec l’équipe, sans interrompre le travail en cours.'
   const b=get('sheet')
   const initial=t?.value
   b.querySelectorAll('[data-intent]').forEach(el=>el.onclick=()=>{
    if(t.value!==initial&&t.value!==rankMessage&& !window.confirm('Remplacer ce brouillon modifié ?'))return
    t.value=el.dataset.intent==='rank'?rankMessage:initial
    t.dispatchEvent(new Event('input'));t.focus()
   })
   b.querySelectorAll('[data-option]').forEach(el=>{el.setAttribute('aria-pressed','false');el.onclick=()=>{
    const initial=t?.value
   b.querySelectorAll('[data-intent]').forEach(el=>el.onclick=()=>{
    if(t.value!==initial&&t.value!==rankMessage&& !window.confirm('Remplacer ce brouillon modifié ?'))return
    t.value=el.dataset.intent==='rank'?rankMessage:initial
    t.dispatchEvent(new Event('input'));t.focus()
   })
   b.querySelectorAll('[data-option]').forEach(y=>y.setAttribute('aria-pressed',String(y===el)))
    const o=choices[+el.dataset.option];t.value='Moon Moon, pour « '+x.title+' », mon choix est « '+o[0]+' ». '+(el.dataset.option==='1'?'Je précise la modification souhaitée ci-dessous.':'Merci de confirmer la prise en compte.')
    get('feedback').textContent='Brouillon modifiable. Rien n’a été envoyé.';t.focus()
   }})
   if(t)t.oninput=()=>{get('feedback').textContent='Brouillon modifié · rien envoyé.';b.querySelector('[data-copy]').disabled=!t.value.trim()}
  }
  function studios(){
   return `<h1>Studios</h1><p>${e(jobText())}. La dernière affectation connue ne garantit pas la disponibilité.</p>
    <div id="qaView" aria-live="polite"></div><div class="paper gridC">${data.studios.map(s=>btn('unit',s.id,`<span class="symbolC">${icon(s.id)}</span>
    <span class="copyC"><strong>${e(name(s))}</strong><span>${busy(s)?e((activeFor(s)[0].brief?.title||activeFor(s)[0].title)):activeFor(s).length>1?'Affectation à clarifier':!fresh()||!recent(s.capacity?.at)?'À revérifier':'Disponibilité non confirmée'}</span>
    <small>${items.filter(x=>x.rows.some(p=>involved(p,s.id))).length} projets associés · ${age(s.capacity?.at)}</small></span>${arrow}`,'selectC')).join('')}</div>`
  }
  function unit(s){
   const jobs=items.filter(x=>x.rows.some(p=>involved(p,s.id)))
   sheet(name(s),`<h3>${e(s.headline||'Dernier point')}</h3><p>${e(when(s.capacity?.at))} · ${busy(s)?'Travail signalé':'Activité à confirmer'}</p>
    <p>${e(s.capacity?.note||'Disponibilité inconnue')}</p><h3>Suite consignée</h3><p>${e(s.decision)}</p><p>${e(s.milestone)}</p>
    ${s.thread&&/^https:\/\/chatgpt\.com\/c\/[a-f\d-]{36}$/.test(s.thread)?external(s.thread,'Fil du studio',true):''}
    <h3>Projets associés</h3>${jobs.map(x=>btn('item',x.i,e(x.title)+arrow,'link')).join('')||'Aucun projet associé.'}`)
  }
  function journal(){
   const f=data.progress,m=model?.journal||[]
   const receipts=list=>list.map(j=>orderMarkup(j,data.projects.find(p=>p.id===j.item)?.title||j.item,name(by(j.studio)))).join('')
   return `<h1>Journal</h1><section class="paper logC"><h2>Dernier relevé</h2>
    <p>${when(f?.reviewedAt)} · Paris · ${age(f?.reviewedAt)}</p>
    <p>Contrôle des notes · ${when(f?.checkedAt)} · ${({current:'vérifiées',changed:'à rapprocher',offline:'source hors ligne'})[f?.nas]||'état inconnu'}</p>
    <p>File · ${e(({current:'dernier état vérifié',expired:'commandes suspendues',changed:'modifiée',offline:'hors ligne'})[data.health?.state]||'état inconnu')}. Cette vue ne transmet aucune commande.</p>
    <details><summary>Comment lire les chiffres ?</summary><p>${data.projects.length} fiches sources regroupées en ${items.length} projets. Un projet peut être disponible et rester à essayer. Un studio associé ne compte pas comme un projet supplémentaire.</p>
    <p>${data.projects.filter(p=>p.status==='Prêt à tester').length} fiches portent « Prêt à tester », y compris les versions non installées. ${data.projects.filter(p=>p.status==='En attente de décision').length} portent « En attente de décision ». Seuls les choix documentés sont proposés sur l’accueil.</p>
    <p>La revue horaire est distincte de l’affichage. Au-delà de 90 minutes, l’activité doit être reconfirmée.</p></details></section>
    <h2>Demandes ouvertes ${model?'· '+m.filter(isOpen).length:''}</h2>${!model?'<p>Suivi indisponible.</p>':receipts(m.filter(isOpen))||'<p>Aucune demande ouverte.</p>'}
    <h2>Historique</h2>${receipts(m.filter(j=>!isOpen(j)))||(model?'<p>Aucun reçu antérieur.</p>':'')}
    ${items.some(x=>x.kind==='archives')?btn('stage','archives','Projets terminés '+arrow,'link'):'<p>Aucun projet terminé.</p>'}
    ${state.legacyAvailable?'<a class="arch" href="/?espace=classique">Ancien tableau</a>':''}`
  }
  function draw(){
   resetMedia();top()
   const d=get('sheet')
   d.onclose=()=>{resetMedia();d.replaceChildren();if(closeFocus?.isConnected)closeFocus.focus({preventScroll:true});if(current()&&Date.now()-last>=90000)void refresh(true)}
   get('surface').innerHTML=route==='quality'?'<div id="qaView" data-full="yes"></div>':route==='projects'?projects():route==='studio'?studios():route==='overview'?journal():home()
   qa.paint()
   if(route==='projects'){
    get('findC').oninput=ev=>{query=ev.target.value;results()}
    get('stageC').onchange=ev=>{stage=ev.target.value;results()}
    get('teamC').onchange=ev=>{origin=ev.target.value;results()}
    results()
   }
  }
  const reset=()=>{query=cat=stage=origin=''}
  function go(k,filter=''){
   reset();if(k==='quality')qa.reset();stage=filter;route=k
   history.pushState({tab:k},'');draw();get('main').focus();window.scrollTo(0,0)
  }
  const restore=()=>{route=history.state?.tab==='quality'||tabs.some(([k])=>k===history.state?.tab)?history.state.tab:'qg'}
  const back=()=>{if(!current()||!data)return;reset();restore();draw();window.scrollTo(0,0)}
  async function refresh(auto=false){
   if(!current()||loading)return
   const tick=++serial
   loading=true
   try{
    const [next,orders]=await Promise.all([api('/api/studios'),api('/api/queue').catch(()=>null)])
    if(!current()||tick!==serial)return
    last=Date.now()
    if(!Array.isArray(next?.projects)||!Array.isArray(next.studios)||!Number.isFinite(Date.parse(next.progress?.reviewedAt))||next.progress.unavailable)throw Error()
    if(data&&Date.parse(next.progress.reviewedAt)<Date.parse(data.progress.reviewedAt))throw Error()
    void qa.refresh()
    const journalNext=acceptJournal(orders)
    const changed=JSON.stringify([journalNext,next.health])!==JSON.stringify([model,data?.health])
    model=journalNext
    const initial=!data
    if(!initial&&auto&&(get('sheet')?.open||host.querySelector('details[open]')||host.contains(document.activeElement)&&document.activeElement.matches('input,textarea,select,button,a,summary'))){
     data.health=next.health
     deferred=JSON.stringify(next.progress)!==JSON.stringify(data.progress)
     if(changed)updateJournal()
     get('flashC').textContent=[deferred?'Nouveau relevé. Actualise après ta lecture.':'',!model?'Suivi indisponible.':changed?'Journal actualisé.':''].filter(Boolean).join(' ')
     beat();return
    }
    if(auto&&!initial&&!changed&&JSON.stringify(next.progress)===JSON.stringify(data.progress)){beat();return}
    data=next;items=group(data);deferred=false
    draw();if(!auto&&!initial)get('flashC').textContent='Relevé consulté à '+when(new Date().toISOString())+'.'
   }catch(error){
    if(!current()||tick!==serial)return
    if([401,403].includes(error?.status)){
     qa.clear();resetMedia();reset();items=[];data=model=closeFocus=null;observed.clear();top()
     get('surface').innerHTML='<p role="alert">Accès au relevé refusé.</p><button data-refresh>Réessayer</button>'
     return
    }
    if(!data)get('surface').innerHTML='<p role="alert">Relevé privé indisponible.</p><button data-refresh>Réessayer</button>'
    else {qa.invalidate();model=null;data.progress.late=true;updateJournal();get('flashC').textContent='Actualisation indisponible. Dernier relevé conservé.';beat()}
   }finally{loading=false}
  }
  host.onclick=async ev=>{
   const b=ev.target.closest('button')
   if(!b||!current())return
   const v=b.dataset
   if('signout'in v){void logout();return}
   if('refresh'in v){await refresh();return}
   if(!data)return
   if('qaRetry'in v){void qa.refresh();return}
   if('showfilters'in v){qa.toggle();return}
   if('qfilter'in v){qa.select(v.qfilter);return}
   if('tab'in v)go(v.tab)
   else if('stage'in v)go('projects',v.stage)
   else if('item'in v)detail(find(v.item))
   else if('unit'in v)unit(by(v.unit))
   else if('close'in v)get('sheet').close()
   else if('preview'in v)enlarge(b)
   else if('reset'in v){reset();draw();get('findC').focus()}
   else if('cat'in v){cat=v.cat;results()}
   else if('unsearch'in v){query=get('findC').value='';results('Texte effacé');get('findC').focus()}
   else if('clearFilters'in v||'relax'in v){
    const drop=(v.relax||'stage,origin,cat').split(',')
    const removed=[]
    if(stage&&drop.includes('stage')){removed.push('État · '+stages.get(stage));stage=''}
    if(origin&&drop.includes('origin')){removed.push('Studio · '+name(by(origin)));origin=''}
    if(cat&&drop.includes('cat')){removed.push('Catégorie · '+cat);cat=''}
    results('Filtres retirés · '+removed.join(' / '));get('findC').focus()
   }
   else if('copy'in v){
    const t=get('draft'),status=get('feedback'),value=t.value,n=++seq
    try{await navigator.clipboard.writeText(value);if(current()&&status.isConnected&&seq===n&&value===t.value){status.textContent='Texte copié — rien n’a été envoyé. Colle-le dans la conversation avec Moon Moon.';status.scrollIntoView({block:"nearest"})}}
    catch{if(current()&&t.isConnected){t.focus();t.select();status.textContent='Copie automatique indisponible. Copie le texte sélectionné puis colle-le dans la conversation.'}}
   }
  }
  const beat=()=>{if(!current()||!data)return
   if(!fresh()&&route==='qg'&&!get('surface').querySelector('.warnC')){const warning=document.createElement('p');warning.className='warnC';warning.textContent='Dernier relevé à revérifier. Les actions sont à confirmer.';get('surface').prepend(warning)}
   if(!fresh()&&route==='studio'&&!get('sheet')?.open&&!get('surface').hasAttribute('data-stale')){
    get('surface').dataset.stale='1';get('surface').innerHTML=studios();qa.paint()
   }
   updateReceipt()
   if(get('stamp'))get('stamp').textContent=stamp()
   if(get('jobText'))get('jobText').textContent=jobText()
  }
  const poll=()=>{if(!document.hidden&&Date.now()-last>=90000)void refresh(true)}
  const timer=setInterval(poll,300000),clock=setInterval(beat,30000)
  const resume=()=>{if(!document.hidden)void refresh(true)}
  window.addEventListener('popstate',back);document.addEventListener('visibilitychange',resume)
  dispose=()=>{qa.clear();alive=false;serial++;clearInterval(timer);clearInterval(clock);host.onclick=null;window.removeEventListener('popstate',back);document.removeEventListener('visibilitychange',resume);resetMedia();host.replaceChildren();items=[];observed.clear();data=model=closeFocus=null}
  restore();top();get('surface').textContent='Lecture du relevé…';await refresh()
 }
 return {mount,clear}
}
