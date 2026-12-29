import {escape as e} from '../dashboard-model.mjs'
const stamp=n=>new Date(n).toLocaleString('fr-FR',{timeZone:'Europe/Paris',dateStyle:'short',timeStyle:'medium'})
const uuid=s=>typeof s==='string'&&/^[0-9a-f-]{36}$/.test(s)
const valid=r=>r&&uuid(r.id)&&typeof r.label==='string'&&typeof r.note==='string'&&Number.isSafeInteger(r.received)&&r.received>0&&
 (r.taken===null||Number.isSafeInteger(r.taken)&&r.taken>=r.received)&&
 (r.done===null&&r.result===null||r.taken&&Number.isSafeInteger(r.done)&&r.done>=r.taken&&typeof r.result==='string'&&r.result)
const same=(r,t)=>valid(r)&&['id','item','revision','prior','choice','note'].every(k=>r[k]===t[k])
const receipt=(r,now)=>`<article class="replyReceipt">
 <strong>${r.done?'Suite donnée':r.taken?'Pris en compte par Moon Moon':'Enregistré · en attente de Moon Moon'}</strong>
 <small>${e(r.title)} · ${e(r.version)}${r.revision!==now?' · autre version':''} · ${stamp(r.received)} Paris</small>
 <b>${e(r.label)}</b>${r.note?'<p>'+e(r.note)+'</p>':''}
 ${r.taken?'<small>Pris en compte le '+stamp(r.taken)+'</small>':''}
 ${r.done?'<p>'+e(r.result)+'</p><small>Suite du '+stamp(r.done)+'</small>':''}
 <small>Réf. ${e(r.id)}</small></article>`
// Dans cet onglet, même session uniquement. Aucune clé sauvegardée par le module.
async function draftBox(token,item){
 const enc=new TextEncoder(),material=await crypto.subtle.importKey('raw',enc.encode(token),'HKDF',false,['deriveKey'])
 const key=await crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:enc.encode('qg-feedback-2'),info:enc.encode(item)},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
 const name='reply2:'+item
 return {
  async load(){
   const s=sessionStorage.getItem(name)
   if(!s)return null
   const [iv,data]=JSON.parse(s)
   return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(iv)},key,new Uint8Array(data))))
  },
  async store(obj,ok){
   const iv=crypto.getRandomValues(new Uint8Array(12)),data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(obj)))
   if(ok())sessionStorage.setItem(name,JSON.stringify([[...iv],[...new Uint8Array(data)]]))
  },
  clear(){sessionStorage.removeItem(name)}
 }
}
export async function replies(root,api,session,rows,active){
 const live=()=>active()&&root.isConnected
 const status=t=>{const s=root.querySelector('[role=status]');if(s)s.textContent=t}
 const buttons=(text,attr)=>'<button type="button" class="replyBtn" data-'+attr+'>'+e(text)+'</button>'
 let chosen=rows.find(p=>p.review&&!p.review.closed)||rows[0],run=0,writing=false
 async function show(p){
  if(!live()||writing)return
  chosen=p
  const epoch=++run,ok=()=>live()&&epoch===run
  root.innerHTML='<h3>Ma réponse</h3><p role="status">Lecture des réponses…</p>'
  let box,draft,local=true
  try{box=await draftBox(session.sessionToken,p.id);draft=await box.load()}
  catch{local=false}
  if(!ok())return
  const tab=rows.length>1?'<div class="replyTabs">'+rows.map((r,i)=>'<button type="button" data-part="'+i+'" aria-pressed="'+(p===r)+'">'+e(r.title)+'</button>').join('')+'</div>':''
  let report,card,history=[],readable=false
  try{
   const a=await api('/api/reponses')
   if(a?.schema!==2||!a.history.every(valid))throw Error()
   card=a.cards.find(c=>c.item===p.id)
   if(!card||!Array.isArray(card.choices))throw Error()
   history=a.history.filter(r=>r.item===p.id)
   report=a;readable=true
  }catch{}
  if(!ok())return
  const last=history[0],prior=last?.id||''
  const refresh=buttons('Vérifier le suivi','again')
  const log=history.length?receipt(last,p.responseRevision)+(history.length>1?'<details><summary>Retours précédents</summary>'+history.slice(1).map(r=>receipt(r,p.responseRevision)).join('')+'</details>':''):''
  const panel=(msg,extra='')=>{
   root.innerHTML='<h3>Ma réponse</h3>'+tab+log+'<p role="status"></p>'+extra+refresh
   status(msg)
   root.querySelector('[data-again]').onclick=()=>show(chosen)
   root.querySelectorAll('[data-part]').forEach(b=>b.onclick=()=>show(rows[b.dataset.part]))
  }
  if(!readable){panel('Suivi indisponible. Aucun nouvel envoi. '+(draft?'Brouillon conservé dans cet onglet.':''));return}
  if(draft&&history.some(r=>same(r,draft))){try{box.clear()}catch{};draft=null}
  if(!report.current||!p.responseRevision||p.responseRevision!==card.revision||!card.open){
   panel(!card.open?'Décision close.':'Version à revérifier. Ferme le détail et actualise le QG. Aucun envoi.')
   return
  }
  const mismatch=draft&&(draft.revision!==card.revision||draft.prior!==prior)
  if(mismatch){
   panel('Une autre réponse ou version existe. Ton brouillon n’a pas été réenvoyé.',
   '<details><summary>Ancien brouillon</summary><p>'+e(draft.caption)+' · '+e(draft.note)+'</p></details>'+buttons('Écarter ce brouillon et relire','discard'))
   root.querySelector('[data-discard]').onclick=()=>{box.clear();show(p)};return
  }
  if(last&&!draft){
   panel('Suivi vérifié à '+stamp(Date.now())+'.',buttons('Donner un autre retour','amend'))
   root.querySelector('[data-amend]').onclick=()=>edit()
  }else edit()
  function edit(){
   const base={item:p.id,revision:card.revision,prior}
   let choice=draft?.choice||'',id=draft?.id||crypto.randomUUID(),serial=0
   const caption=()=>card.choices.find(([k])=>k===choice)?.[1]||''
   panel(draft?'Brouillon retrouvé. Vérifie avant envoi.':'',`
    <small>${e(card.version)} · Moon Moon examinera ce retour. Aucune commande automatique.</small>
    <fieldset><legend>${last?'Nouveau retour':'Ta réponse'}</legend>
    ${card.choices.map(([k,v],i)=>`<button type="button" data-v="${e(k)}" aria-pressed="${k===choice}">${e(v)}${k.startsWith('option')?'<small>'+e(p.review?.options?.[i]?.[1]||'')+'</small>':''}</button>`).join('')}</fieldset>
    <label for="replyText">Commentaire <span>· facultatif avec un choix</span></label>
    <textarea id="replyText" maxlength="600" rows="3" placeholder="Une précision pour Moon Moon…" autocomplete="off" spellcheck="false"></textarea>
    <small>600 caractères maximum. Brouillon limité à cette session dans cet onglet.</small>
    <div class="replyActions"><button type="button" data-review>Vérifier ma réponse</button></div>
    <p role="status" class="replyHint"></p>`)
   const el=s=>root.querySelector(s),text=el('textarea'),act=el('.replyActions'),hint=t=>{el('.replyHint').textContent=t}
   text.value=draft?.note||''
   const packet=()=>({...base,id,choice,note:text.value.trim()})
   const save=async()=>{
    const i=++serial
    try{await box.store({...packet(),caption:caption()},()=>i===serial);if(i===serial&&ok()&&!writing)hint('Brouillon dans cet onglet · non envoyé.')}
    catch{if(ok())hint('Brouillon non sauvegardé. Garde la fiche ouverte.')}
   }
   function update(changed){
    if(changed){id=crypto.randomUUID();void save()}
    root.querySelectorAll('[data-v]').forEach(b=>b.setAttribute('aria-pressed',String(choice===b.dataset.v)))
    act.innerHTML='<button type="button" data-review>Vérifier ma réponse</button>'
    el('[data-review]').disabled=!choice||choice==='note'&&!text.value.trim()
    el('[data-review]').onclick=()=>{
     const t=packet()
     act.innerHTML='<strong>'+e(caption())+'</strong><p>'+e(t.note)+'</p>'+buttons('Envoyer · '+caption(),'send')+buttons('Modifier','edit')
     el('[data-edit]').onclick=()=>{update(false);text.focus()}
     const sendButton=el('[data-send]')
     const from=performance.now()
     sendButton.onclick=()=>{if(performance.now()-from>=380)void send(t);else hint('Vérifie ton choix puis confirme l’envoi.')}
     el('[data-send]').focus()
    }
   }
   text.oninput=()=>{if(!choice&&text.value.trim())choice='note';update(true)}
   root.querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>{choice=b.dataset.v;update(true)})
   update(false)
   if(p.review?.entries?.length){
    const pics=()=>[...root.closest('.sheetBody').querySelectorAll('.rq-img img')]
    const ready=()=>pics().length===p.review.entries.length&&pics().every(img=>img.complete&&img.naturalWidth>0)
    const guard=()=>{
     if(!ok())return
     const disabled=!ready()
     root.querySelectorAll('[data-v^=option]').forEach(b=>b.disabled=disabled)
     if(disabled&&choice.startsWith('option')){choice='';update(false)}
     el('.mediaCheck').textContent=disabled?'Vérifie les planches. Seul un commentaire est possible tant qu’une image manque.':''
    }
    el('fieldset').insertAdjacentHTML('beforebegin','<p class="mediaCheck" role="status"></p>')
    guard()
    const grid=root.closest('.sheetBody').querySelector('.rq-grid')
    if(grid){grid.addEventListener('load',guard,true);grid.addEventListener('error',guard,true)}
   }
   if(!local)hint('Ancien brouillon inaccessible. Vérifie le suivi.')
   async function send(t){
    if(writing||!ok())return
    writing=true
    const enabled=[...root.querySelectorAll('button:not(:disabled),textarea:not(:disabled)')]
    const disable=v=>enabled.forEach(b=>b.disabled=v)
    disable(true);hint('Vérification en cours…')
    let done=false
    try{
     await save()
     if(!ok())return
     const ack=await api('/api/reponses',{method:'POST',body:t})
     if(!ok())return
     if(ack?.schema!==2||!same(ack.stored,t)||ack.stored.label!==caption())throw Error()
     done=true;serial++
     try{box.clear()}catch{}
     root.innerHTML='<h3>Ma réponse</h3><div role="status">'+receipt(ack.stored,t.revision)+'</div>'+refresh
     el('[data-again]').onclick=()=>show(p)
     root.querySelector('strong').setAttribute('tabindex','-1');root.querySelector('strong').focus()
    }catch(err){
     if(!ok())return
     hint(err?.status===409?'Une réponse ou la version a changé. Vérifie le suivi.':'Réception non confirmée. Vérifie le suivi avant de réessayer.')
    }finally{
     writing=false
     if(ok()&&!done){disable(false);el('[data-send]').disabled=true;el('[data-again]').focus()}
    }
   }
  }
 }
 const resume=()=>{if(live()&&!writing&&!root.querySelector('textarea'))void show(chosen)}
 const stop=()=>window.removeEventListener('online',resume)
 window.addEventListener('online',resume)
 const observer=new MutationObserver(()=>{if(!live()){stop();observer.disconnect()}})
 observer.observe(document.body,{childList:true,subtree:true})
 await show(chosen)
}
