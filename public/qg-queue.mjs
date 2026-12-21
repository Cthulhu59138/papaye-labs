import {escape as e} from './dashboard-model.mjs';

export const labels={milestone:'Jalon confirmé',add:'Ajouter à la file',remove:'Retirer de la file',enable:'Activer la file',disable:'Suspendre la file',up:'Monter',down:'Descendre',first:'Prioriser',pause:'Mettre en pause',resume:'Reprendre',next:'Programmer ensuite',block:'Signaler un blocage'};
const badge=v=>`<span class="q-chip" data-stage="${e(v)}">${e(v)}</span>`;
const clock=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'medium',timeZone:'Europe/Paris'});
const timestamp=d=>Number.isFinite(Date.parse(d))?`<time datetime="${e(d)}">${clock.format(new Date(d))}</time>`:'Date inconnue';
export const isOpen=j=>j.open??['En attente','Reçue','Prise en compte','En exécution'].includes(j.status);
export function orderMarkup(j,title,studio=''){
  const events=j.events?.length?[...j.events].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)):[j];
  const reason=events.at(-1).note;
  const help=j.status.startsWith('Échec')?'Contactez Moon Moon avec la référence et le motif avant toute reprise.':
    isOpen(j)&&j.status==='En exécution'?'En attente du prochain jalon confirmé.':'';
  return `<article class="q-receipt">
    <header><strong>${studio?e(studio)+' · ':''}${e(labels[j.action]||j.action)}${title?' · '+e(title):''}</strong>${badge(j.status)}</header>
    <p>${timestamp(j.at)} · Paris${reason?' · '+e(reason):''}</p>
    ${help?`<p class="q-advice">${help}</p>`:''}
    <details class="q-trace"><summary>Progression · ${events.length} étape${events.length>1?'s':''}</summary>
      <ol>${events.map(event=>`<li><b>${e(event.status)}</b> · ${timestamp(event.at)}${event.note?`<p>${e(event.note)}</p>`:''}</li>`).join('')}</ol>
      <small>Référence · ${e(j.id)}</small>
    </details></article>`;
}
export function currentItem(lane){return lane?.items.find(i=>i.wanted==='En cours');}
export function shortLane(lane){
  if(!lane)return 'File indisponible';
  const active=lane.items.find(i=>i.actual==='En cours');
  const testing=lane.items.filter(i=>i.actual==='Prêt à tester').length;
  const next=lane.items.find(i=>i.wanted==='Prêt à lancer');
  const paused=lane.items.filter(i=>i.wanted==='En pause').length;
  return `<span class="q-short">${active?e(active.title):lane.enabled?'Aucun projet actif':lane.items.some(i=>i.approved)?'File suspendue':lane.items.length?'En attente de mandat':'Aucun projet assigné'}${!lane.enabled&&active?' · file suspendue':''}${next?' · Ensuite '+e(next.title):''}${testing?' · essais à confirmer':''}${paused?' · '+paused+' en pause':''}</span>`;
}
export function queueMarkup(lane,journal,name,needle,fold,busy,free=[]){
  if(!lane)return '<p class="notice">File non configurée. Aucun ordre envoyé.</p>';
  const {items,id,enabled}=lane,active=currentItem(lane);
  const canEnable=items.some(i=>i.approved&&i.actual!=='Terminé');
  const action=(a,i=null,label=labels[a],disabled=false)=>`<button type="button" data-order="${a}" data-item="${e(i?.id)}" aria-label="${e(['up','down'].includes(a)?labels[a]:label)} · ${e(i?.title||name)}" ${disabled||busy?'disabled':''}>${label}</button>`;
  const row=(item,n)=>{
    const live=item===active;
    const operable=item.approved&&item.actual!=='Terminé';
    const pending=history.filter(j=>j.item===item.id&&isOpen(j));
    const closed=item.wanted==='Terminé'||item.actual==='Terminé';
    const allowsMatch=needle&&fold([item.title,item.next,item.checkpoint,item.wanted,item.actual].join(' ')).includes(needle);
    return `<li class="q-item ${allowsMatch?'q-found':''}">
      <div class="q-rank"><b>${n+1}</b><strong>${e(item.title)}</strong>${pending.map(j=>`<small>${e(labels[j.action]||j.action)} · ${e(j.status)}</small>`).join('')}
      <div>${action('up',item,'↑',!n||closed)}${action('down',item,'↓',closed||n===ordered.length-1)}</div></div>
      <div class="q-states"><span>Demandé ${badge(item.wanted)}</span><span>Constaté ${badge(item.actual)}</span><span>Test physique <b>${item.physical?'Confirmé':'Non confirmé'}</b></span></div>
      <p><b>Prochaine étape</b> ${e(item.next||'À préciser')}</p>
      <p class="q-checkpoint"><b>Dernier jalon</b> ${e(item.checkpoint||'Non renseigné')}</p>
      <div class="q-commands">
        ${n&&!closed?action('first',item):''}
        ${!operable?(item.actual==='Terminé'?'Terminé':item.checkpoint==='Ajout au portefeuille'?action('remove',item):'Mandat requis'):live?
          action('pause',item)+action('block',item):
          (enabled?action('resume',item,['En pause','Bloqué'].includes(item.wanted)?'Reprendre':'Demander le lancement'):'')+
          (item.wanted!=='Prêt à lancer'?action('next',item):'Programmé')+
          (item.wanted==='Prêt à lancer'?action('pause',item):'')}
      </div></li>`;
  };
  const follow=items.filter(i=>i.actual==='Prêt à tester'&&!i.approved);
  const ordered=items.filter(i=>!follow.includes(i));
  const history=journal.filter(j=>j.studio===id);
  const running=items.find(i=>i.actual==='En cours');
  const scheduled=items.find(i=>i.wanted==='Prêt à lancer');
  const open=history.filter(isOpen);
  return `<section class="q-lane" aria-labelledby="q-lane-title">
    <div class="q-section"><h2 id="q-lane-title">File · ${e(name)}</h2>
    ${canEnable?action(enabled?'disable':'enable'):badge('Mandat requis')}</div>
    <div class="q-lane-inner">
      <div class="q-rule">${enabled?'File active':canEnable?'File suspendue':'En attente de mandat'} · ${active?'Priorité demandée <strong>'+e(active.title)+'</strong>':'Aucun développement demandé'}</div>
      <div class="q-guidance">
        <p>${running?`<b>En cours · ${e(running.title)}</b> · En attente du prochain jalon`:'Aucun travail en cours confirmé.'}</p>
        ${scheduled?`<p>Programmé ensuite · <b>${e(scheduled.title)}</b></p>`:''}
        <details><summary>Comment changer la priorité ?</summary>
          <p>Monter, descendre ou prioriser change le rang souhaité sans interrompre le travail actif. Le rang départage les projets prêts au prochain jalon.</p>
          <p><b>Programmer ensuite</b> rend le projet prêt dans la file sans reprise immédiate. Le passage dépend du jalon validé, du mandat et des ressources disponibles.</p>
          <p><b>Reprendre</b> demande une reprise au prochain point d’arrêt sûr. Si un autre projet est actif, sa pause doit être confirmée avant la reprise. Aucun agent ne démarre automatiquement.</p>
        </details>
      </div>
      <ol>${ordered.map(row).join('')||'<li class="q-empty">Aucun projet prioritaire. Les fiches hors file ne déclenchent aucun travail.</li>'}</ol>
      ${follow.map(i=>`<div class="q-item"><strong>${e(i.title)}</strong><p>${e(i.next)}</p><p>Logiciel · ${e(i.actual)} · Test physique · ${i.physical?'Confirmé':'Non confirmé'}</p></div>`).join('')}
      ${free.length?`<div class="q-add"><select aria-label="Projet à ajouter à la file" id="q-add">${free.map(p=>`<option value="${e(p.id)}">${e(p.name)}</option>`).join('')}</select>${action('add')}</div>`:''}
      <details class="q-log" id="q-journal"><summary>Journal de la file · ${history.length} · ${open.length} en cours de traitement</summary>
      <p>Le journal distingue la demande du résultat confirmé. Signalez la demande à Moon Moon avec sa référence. Aucun envoi automatique.</p>
      ${history.map(j=>orderMarkup(j,items.find(i=>i.id===j.item)?.title||j.item)).join('')||'<p>Aucune demande enregistrée.</p>'}</details>
    </div></section>`;
}
