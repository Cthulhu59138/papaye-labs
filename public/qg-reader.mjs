import {escape as e, safeHref, dateLabel} from './dashboard-model.mjs';
import {glyph} from './qg.mjs';
import {queueMarkup,labels,isOpen,orderMarkup} from './qg-queue.mjs';

const fold=s=>String(s??'').toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu,'').trim();
const name=s=>s?.id==='studio'?'Studio jeux':s?.name||'Studio inconnu';
const links=(url,label)=>{
  const href=safeHref(url);
  if(!href)return '';
  const host=new URL(href).hostname;
  if(host!=='chatgpt.com'&&!host.endsWith('.chatgpt.site'))return '';
  return `<a target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" href="${e(href)}">${e(label)} ${glyph('external')}</a>`;
};
const threadLink=value=>{
  if(typeof value!=='string'||!/^https:\/\/chatgpt\.com\/c\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value))return '';
  return `<a class="rq-thread" href="${e(value)}" rel="noreferrer noopener" referrerpolicy="no-referrer">Fil Codex · Web ${glyph('external')}</a>`;
};
const when=v=>v?new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit',day:'numeric',month:'short'}).format(new Date(v)):'non vérifié';
const tabs=[['qg','Mon QG'],['projects','Projets'],['tasks','À tester'],['overview','Journal']];
const healthText={expired:'Relevé à renouveler · commandes suspendues',current:'Relevé vérifié',changed:'Notes modifiées · validation requise',offline:'NAS indisponible · dernier relevé conservé',unknown:'Source non vérifiable · dernier relevé conservé'};
const summary=(n,a,b=a+'s')=>n+' '+(n===1?a:b);
const mark=s=>`<span class="q-mark q-${e(s.id)}">${glyph(s.id)}</span>`;
const badge=t=>`<span class="q-chip" data-stage="${e(t)}">${e(t)}</span>`;

export function createReader(){
  let rev=0,activeHost,back,dispose;
  function clear(){dispose?.();dispose=null;if(back)window.removeEventListener('popstate',back);rev++;if(activeHost)activeHost.onclick=null;activeHost=null;}
  async function mount(host,api,state,brand,logout){
    clear();activeHost=host;const life=++rev;
    const current=()=>life===rev&&state.authenticated&&state.reader;
    let tab='qg',studio='',query='',selected='',filter='',data,model,busy=false,notice='',generation=0;
    const get=id=>host.querySelector('#'+id);
    const lane=id=>model?.studios.find(l=>l.id===id);
    const studioFor=id=>data.studios.find(s=>s.id===id);
    const owner=p=>name(studioFor(p.studio));
    const flag=p=>lane(p.studio)?.items.find(i=>i.id===p.id)?.wanted;
    const updated=()=>!!data?.progress?.reviewedAt;
    const stage=p=>updated()?p.status:lane(p.studio)?.items.find(i=>i.id===p.id)?.actual??p.status;
    const focus=()=>{get('main')?.focus({preventScroll:true});window.scrollTo(0,0);};
    const demo=()=>data?.demo===true;
    const writable=()=>demo()||data?.health?.state==='current';
    // Only the owner API supplies a review. Never persist the private payload.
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
        <dl>${r.options.map(([a,b])=>`<dt>${e(a)}</dt><dd>${e(b)}</dd>`).join('')}</dl>
        <p class="rq-route">${e(r.instruction)}</p><small>${e(r.source)}</small></section>`;
    }
    const media=new Map();
    function resetMedia(){
      for(const item of media.values())if(item.url)URL.revokeObjectURL(item.url);
      media.clear();
      host.querySelector('.rq-view')?.remove();
    }
    let lastCheck=0,checking=false;
    const poll=async()=>{
      if(!current()||!data||demo()||busy||checking||document.hidden||Date.now()-lastCheck<90000||host.querySelector('dialog'))return;
      const stamp=generation;
      checking=true;
      try{
        const next=await api('/api/studios');
        if(!current()||!data||stamp!==generation||busy||host.querySelector('dialog'))return;
        lastCheck=Date.now();
        if(JSON.stringify([next.progress,next.health])===JSON.stringify([data.progress,data.health]))return;
        if(host.querySelector('details[open]')||host.contains(document.activeElement)&&document.activeElement.matches('input,select,[data-order]')){
          get('q-flash').innerHTML='<button data-refresh class="button subtle">Nouveau relevé · Actualiser</button>';return;
        }
        data=next;paint();
      }catch{if(current()&&get('q-flash'))get('q-flash').textContent='Actualisation indisponible. Dernier relevé conservé.';}
      finally{checking=false;}
    };
    const timer=setInterval(poll,300000);
    document.addEventListener('visibilitychange',poll);
    dispose=()=>{clearInterval(timer);document.removeEventListener('visibilitychange',poll);resetMedia();};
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
    function nav(){
      return tabs.map(([key,title])=>`<button class="nav-item ${key===tab?'active':''}" data-tab="${key}" ${key===tab?'aria-current="page"':''}>${glyph(key)}<span>${title}</span></button>`).join('')+(data&&!demo()&&state.legacyAvailable===true?
        `<a class="nav-item q-legacy" aria-label="Ancien tableau classique" href="/?espace=classique">${glyph('projects')}<span>Classique</span></a>`:'');
    }
    function frame(){
      resetMedia();
      host.innerHTML=`<div class="workspace q-reader"><aside class="sidebar">${demo()?`<button type="button" class="sidebar-brand q-demo-brand" data-tab="qg">${brand}</button>`:`<a class="sidebar-brand" href="/" data-tab="qg">${brand}</a>`}<p class="sidebar-caption">PILOTAGE PRIVÉ</p><nav class="main-nav" aria-label="Navigation principale">${nav()}</nav>
        <div class="sidebar-bottom"><span class="private-label">${demo()?'Démonstration':'Espace privé'}</span><button class="button text logout" data-signout>Me déconnecter</button></div></aside>
        <div class="workspace-body"><header class="topbar"><span class="breadcrumb">Papaye Labs / <strong>${tabs.find(t=>t[0]===tab)[1]}</strong></span><div class="topbar-actions"><button class="button subtle" data-refresh aria-label="Revérifier le relevé">↻ <span class="desktop-only">Actualiser</span></button><button class="button subtle mobile-only" data-signout>Sortir</button></div></header>
        <main id="main" tabindex="-1"><div id="content" class="q-home"></div></main></div></div>`;
    }
    function source(h){
      const f=data.progress;
      if(!f)return '';
      if(f.unavailable)return '<p class="notice" role="alert">Avancement indisponible · ancien catalogue affiché. Les demandes restent séparées.</p>';
      const label={current:'Notes contrôlées',changed:'Notes modifiées · à rapprocher',offline:'Notes indisponibles · dernier état conservé'};
      return `<div class="r-source ${f.late||f.nas!=='current'?'warning':'ok'}" role="status">
        <strong>${f.late?'Avancement à revérifier':'Avancement synchronisé'} · ${e(when(f.reviewedAt))}</strong>
        <span>Journaux des studios · heure de Paris</span>
        <span>NAS · ${e(label[f.nas])} · ${e(when(f.checkedAt))}</span>
        <span>File · ${e(healthText[h.state]||healthText.unknown)}</span></div>`;
    }
    function paint(){
      frame();
      const pending=model?.journal.filter(isOpen).length||0;
      const tests=data.projects.filter(p=>stage(p)==='Prêt à tester').length;
      const h=data.health||{};
      get('content').innerHTML=`<section class="q-hero"><div><h1>${tabs.find(t=>t[0]===tab)[1]}<span>.</span></h1><div class="q-metrics">
        <button data-tab="qg">${summary(data.studios.length,'studio')}</button>
        <button data-tab="projects">${summary(data.projects.length,'fiche')}</button>
        <button data-tab="tasks">${tests} à tester</button>
        ${updated()?`<button data-decisions>${data.projects.filter(p=>p.status==='En attente de décision').length} à décider</button>`:''}
        <button data-tab="overview">${pending} à suivre</button></div></div></section>
        ${demo()?'<div class="q-demo" role="status"><strong>Démonstration · Données fictives</strong> Les actions restent dans la démo. Aucun projet réel n’est modifié.</div>':source(h)||`<div class="r-source ${h.state==='current'?'ok':'warning'}" role="status">
          <strong>${e(h.snapshot&&h.state==='current'?'Relevé validé · sans synchronisation directe':healthText[h.state]||healthText.unknown)}</strong>
          <span>Index v${e(data.version)} · ${e(dateLabel(data.date))}</span>
          <span>Contrôle du ${e(when(h.checkedAt))}</span>
          <span>Compléments de Moon Moon · sources par fiche</span>
        </div>`}
        ${!model?'<p class="notice" role="alert">Files indisponibles. Seul le relevé privé est affiché.</p>':''}
        <div class="q-controls"><label class="q-input">${glyph('search')}<input id="r-search" aria-label="Chercher un projet, une version ou une décision" type="search" autocomplete="off" placeholder="Projet, version, décision…" value="${e(query)}"></label>
        <select id="r-studio" aria-label="Filtrer par studio"><option value="">Tous les studios</option>${data.studios.map(s=>`<option value="${e(s.id)}" ${s.id===studio?'selected':''}>${e(name(s))}</option>`).join('')}</select>
        <button data-clear class="button primary">Effacer les filtres</button></div>
        <div id="q-flash" role="status"></div><div id="r-body"></div>
        <p class="q-info">Catalogue en lecture seule. Les demandes sont inscrites au journal. Aucune transmission externe automatique.</p>`;
      get('r-search').oninput=ev=>{query=ev.target.value;draw();};
      get('r-search').onkeydown=ev=>{if(ev.key==='Escape'){query=ev.target.value='';draw();}};
      get('r-studio').onchange=ev=>{selected=studio=ev.target.value;draw();};
      draw();
    }
    const expired=t=>data.progress?.late||Date.now()-Date.parse(t)>90*60000;
    const involves=(p,id)=>p.studio===id||!!p.assignment?.partners?.includes(id);
    const jobs=s=>data.projects.filter(p=>involves(p,s.id)&&p.assignment?.active&&
      (!p.assignment.activeStudios||p.assignment.activeStudios.includes(s.id)));
    const loadLabel=s=>{
      const n=jobs(s).length;
      return expired(s.capacity.at)?'Activité à revérifier':n?summary(n,'tâche active','tâches actives'):'Aucune tâche active signalée';
    };
    function staffing(p){
      const a=p.assignment,s=studioFor(p.studio);
      if(!a||!s?.capacity)return '';
      const other=jobs(s).filter(r=>r.id!==p.id);
      return `<section class="r-crew" aria-label="Équipe et activité">
        ${a.priority?`<strong class="r-priority">${e(a.priority)}</strong>`:''}
        <dl><dt>Responsable</dt><dd>${e(name(s))} · ${e(a.unit)}</dd>
        <dt>Soutien</dt><dd>${e(a.support)}</dd>
        <dt>${expired(a.at)?'Dernier état':a.active?'En cours':'Sur ce chantier'}</dt><dd>${e(a.task)}</dd>
        <dt>Autre activité</dt><dd>${e(other.length?other.map(r=>r.title+' · '+r.assignment.unit).join(' / '):'Aucune autre tâche signalée')}</dd>
        <dt>Disponibilité</dt><dd>${e(expired(s.capacity.at)?'À revérifier':s.capacity.note)}</dd></dl>
        <small>Activité relevée le ${e(when(a.at))}${expired(a.at)?' · à revérifier':''}</small>
      </section>`;
    }
    function workload(s){
      if(!s?.capacity)return '';
      const running=jobs(s);
      const priorities=[...new Set(data.projects.map(p=>p.assignment?.priority).filter(Boolean))];
      return `<section class="r-activity"><h3>${e(loadLabel(s))}</h3>
        ${running.map(p=>`<p><b>${e(p.assignment.unit)}</b> · ${e(p.assignment.task)}</p>`).join('')}
        <p>${e(s.capacity.note)}</p>
        ${priorities.map(t=>`<strong class="r-priority">${e(t)}</strong>`).join('')}
        <small>Relevé du ${e(when(s.capacity.at))} · indépendant de la file</small></section>`;
    }
    const display=p=>[p.title,p.assignment?.unit,p.assignment?.task,p.assignment?.priority,p.assignment?.support,p.version,p.status,p.checkpoint,p.next,p.source,p.physical,owner(p),stage(p),flag(p)].join(' ');
    function project(p){
      return `<details class="r-project" ${p.review&&!p.review.closed&&filter==='En attente de décision'?'open':''} data-project="${e(p.id)}"><summary>
        <span><b>${e(p.title)}</b><small>${e(owner(p))} · ${e(p.version)}</small></span>
        <span>${badge(stage(p))}<small>${e(p.physical)}</small></span>${glyph('next')}</summary>
        <div class="r-details">${staffing(p)}<p><b>Constat</b> ${e(p.checkpoint)}</p><p><b>Suite</b> ${e(p.next)}</p>
        <p><b>Priorité demandée</b> ${e(flag(p)||'Hors file')}</p>
        ${demo()?'':`<p class="q-info">${e(dateLabel(p.date))} · ${e(p.source)}</p>
        ${board(p.review)}<div class="q-links">${(p.links||[]).map(([k,url])=>links(url,k)).join('')}${threadLink(studioFor(p.studio)?.thread)}</div>`}</div></details>`;
    }
    function card(s){
      const items=data.projects.filter(p=>involves(p,s.id));
      const active=lane(s.id)?.items.find(i=>i.actual==='En cours');
      const requested=lane(s.id)?.items.find(i=>i.wanted==='En cours');
      const tests=items.filter(p=>stage(p)==='Prêt à tester').length;
      const done=items.filter(p=>stage(p)==='Terminé').length;
      const text=s.headline||active?.title||(requested?'Demandé · '+requested.title:tests?tests+' à tester'+(done?' · '+done+' livré':''):done?summary(done,'livraison','livraisons'):items.length?'Aucun travail actif':'Aucun projet assigné');
      return `<button class="q-studio" data-select="${e(s.id)}" aria-controls="r-focus" aria-pressed="${selected===s.id}">${mark(s)}${glyph('next')}<strong>${e(name(s))}</strong><span class="q-short">${s.capacity?`<span class="r-load">${e(loadLabel(s))}</span>`:''}${e(text)}${!s.headline&&active&&tests?' · '+tests+' à tester':''}${query&&tests?' au total':''}</span></button>`;
    }
    function journal(){
      if(!model)return '<p class="notice">Journal indisponible.</p>';
      const title=j=>lane(j.studio)?.items.find(i=>i.id===j.item)?.title||data.projects.find(p=>p.id===j.item)?.title||j.item;
      const entries=model.journal.filter(j=>(!studio||studio===j.studio)&&fold([name(studioFor(j.studio)),j.id,j.status,labels[j.action],title(j),
        ...(j.events||[]).flatMap(event=>[event.status,event.note])].join(' ')).includes(fold(query)));
      const section=(heading,rows)=>rows.length?`<div class="q-section"><h2>${heading} · ${rows.length}</h2></div>
        <section class="q-table">${rows.map(j=>orderMarkup(j,title(j),name(studioFor(j.studio)))).join('')}</section>`:'';
      return `<p class="q-info">Pour transmettre une demande, ouvrez « Progression » et indiquez à Moon Moon sa référence, le studio et l’action souhaitée. Le QG ne transmet rien automatiquement. Un compte rendu est nécessaire pour confirmer le résultat. Heures de Paris.</p>
        ${section('Demandes ouvertes',entries.filter(isOpen))}
        ${section('Historique',entries.filter(j=>!isOpen(j)))}
        ${entries.length?'':'<p class="q-empty">Aucune demande pour cette sélection.</p>'}`;
    }
    function draw(){
      resetMedia();
      const body=get('r-body');
      if(tab==='overview'){body.innerHTML=journal();return;}
      const needle=fold(query);
      const all=data.projects.filter(p=>(!studio||involves(p,studio))&&(tab!=='tasks'||stage(p)==='Prêt à tester'));
      const found=all.filter(p=>fold(display(p)).includes(needle)&&(!filter||stage(p)===filter));
      const studios=data.studios.filter(s=>(!studio||s.id===studio)&&(fold([name(s),s.decision,s.milestone].join(' ')).includes(needle)||found.some(p=>involves(p,s.id))));
      const selectedStudio=studios.find(s=>s.id===selected)||studios.find(s=>s.id==='web')||studios[0];
      selected=selectedStudio?.id||'';
      const s=selectedStudio;
      const selection=found.filter(p=>involves(p,selected));
      const portfolio=tab==='qg'?selection:found;
      const head=`<div class="q-section"><h2>${tab==='qg'?'Fiches du studio':tab==='tasks'?'Essais attendus':'Portefeuille'} · ${portfolio.length}</h2>
      ${tab==='projects'?`<select aria-label="Filtrer par état constaté" id="r-stage"><option value="">Tous les états</option>${[...new Set(data.projects.map(stage))].map(t=>`<option ${t===filter?'selected':''}>${e(t)}</option>`).join('')}</select>`:''}</div>`;
      const cards=`<div class="q-table">${portfolio.map(project).join('')||'<p class="q-empty">Aucune fiche pour cette sélection.</p>'}</div>`;
      if(tab==='qg'){
        const laneData=lane(selected);
        const work=laneData?.items.length;
        const action=laneData?.items.find(i=>i.wanted==='En cours');
        const latest=data.projects.filter(p=>involves(p,selected));
        const done=latest.find(p=>p.status==='Terminé');
        const actual=laneData?.items.find(i=>i.actual==='En cours');
        const decision=s?.headline?s.decision:actual?.next||action?.next||s?.decision||done?.next;

        const milestone=s?.headline?s.milestone:actual?.checkpoint||action?.checkpoint||s?.milestone||done?.checkpoint;
        const featured=latest.find(p=>p.id===s?.focus);
        const queue=laneData?queueMarkup(laneData,model.journal,name(s),needle,fold,busy||!writable(),[]):'';
        const detail=!s?'':`<div class="q-columns" id="r-focus" tabindex="-1"><div>
          ${updated()?`${head}${cards}${queue?`<details class="r-orders" ${busy||notice?'open':''}><summary>Ordres et priorités · ${work} en file</summary><p class="q-info">État du journal de commandes au dernier accusé. Pour l’avancement des versions, consultez les fiches ci-dessus. ${e(healthText[data.health?.state]||healthText.unknown)}</p>${queue}</details>`:''}`:queue+head+cards}</div>
          <section id="q-decision" class="${s.review||updated()?'rq-first':''}"><div class="q-section"><h2>${s.review?.closed?'Décision validée':updated()&&featured?.status!=='En attente de décision'?'Prochaine étape':'À décider'}</h2></div><div class="q-decision-card">
          <div class="q-tag">${mark(s)} ${e(name(s))}</div>
          ${workload(s)}<h3>${e(s.review?.title||decision)}</h3><p class="q-doc">${e(s.review?s.milestone:milestone)}</p>
          ${featured?`<div class="r-action"><b>${e(featured.title)}</b><p>${e(featured.next)}</p><div class="q-links">${featured.links.map(([l,u])=>links(u,l)).join('')}</div></div>`:''}
          ${board(s.review)}
          ${demo()?'':`<div class="q-links">${threadLink(s.thread)}${links(s.charter,'Charte')}</div>`}</div>
          <p class="q-info" role="status">${s.review?.closed?'Historique du studio':
            !model?'<strong>File indisponible.</strong> Impossible de vérifier les ordres pour le moment.':
            !laneData?'<strong>Lecture seule.</strong> Ce studio n’a pas de file de commandes.':
            !work?'<strong>File vide.</strong> Aucun ordre attribué. Les livrables et pistes restent hors file.':
            '<strong>File occupée · relais manuel.</strong> Transmettez votre demande à Moon Moon depuis la conversation habituelle.'}</p></section></div>`;
        body.innerHTML=`<div class="q-section"><h2>Studios</h2><span class="q-source">${summary(studios.length,'studio')} · ${summary(found.length,'fiche')}</span></div>
          <div class="q-cards">${studios.map(card).join('')||'<p>Aucun résultat.</p>'}</div>${detail}`;
      }else body.innerHTML=head+cards;
      thumbnails(body);
      for(const row of body.querySelectorAll('.r-project'))row.ontoggle=()=>{if(row.open)thumbnails(row);};
      if(get('r-stage'))get('r-stage').onchange=ev=>{filter=ev.target.value;draw();get('r-stage')?.focus({preventScroll:true});};
    }
    async function refresh(){
      const stamp=++generation;
      frame();get('content').innerHTML='<p role="status">Vérification du dernier relevé…</p>';
      try{
        const result=await Promise.all([api('/api/studios'),api('/api/queue').catch(()=>null)]);
        if(!current()||stamp!==generation)return;
        lastCheck=Date.now();const initial=!data;[data,model]=result;if(initial)restore(history.state);paint();
      }catch{
        if(!current()||stamp!==generation)return;
        data=model=null;
        get('content').innerHTML='<p role="alert">Le catalogue privé est indisponible. Vérifiez le journal après reconnexion avant toute nouvelle demande.</p><button class="button primary" data-refresh>Réessayer</button>';
      }
    }
    async function send(button){
      const source=lane(selected),action=button.dataset.order,item=button.dataset.item;
      if(busy||!source||!labels[action]||!writable())return;
      const target=source.items.find(i=>i.id===item)?.title||name(studioFor(selected));
      if(!window.confirm(`${labels[action]} · ${target} ?\n\n${demo()?'Simuler cette demande dans la démo ?':'Inscrire cette demande au journal ? Il faudra la signaler à Moon Moon.'} Aucun agent ne sera lancé automatiquement.`))return;
      busy=true;button.disabled=true;
      const command={action,item,studio:source.id,revision:source.revision,requestId:crypto.randomUUID(),confirmed:true};
      try{
        model=await api('/api/queue',{method:'POST',body:command});
        notice=demo()?'Demande fictive enregistrée.':'Demande enregistrée. Dans le journal, ouvrez « Progression » pour la référence à transmettre à Moon Moon.';
      }catch(error){
        if(!current())return;
        notice=error.status===409?error.message:'Demande non confirmée. Consulte le journal avant tout nouvel essai.';
        await refresh();
      }finally{busy=false;}
      if(!current()||!data)return;
      paint();
      get('q-flash').textContent=notice;
      const flash=get('q-flash');setTimeout(()=>flash.textContent='',4400);
      const inverse={enable:'disable',disable:'enable',up:'down',down:'up',first:'down',pause:'resume',resume:'pause',block:'resume',next:'pause'};
      const buttons=Array.from(host.querySelectorAll('button[data-order]:not(:disabled)'));
      const replacement=buttons.find(b=>b.dataset.item===item&&b.dataset.order===inverse[action])||buttons.find(b=>b.dataset.item===item)||get('r-search');
      replacement?.focus({preventScroll:true});
      if(replacement&&(replacement.getBoundingClientRect().top<0||replacement.getBoundingClientRect().bottom>innerHeight-76))replacement.scrollIntoView({block:'center'});
    }
    // Keep only navigation keys, never queries, projects, receipts or session data.
    const remember=()=>history.pushState({tab,position:data.studios.findIndex(s=>s.id===selected)},'');
    const restore=state=>{
      tab=tabs.some(([id])=>id===state?.tab)?state.tab:'qg';
      studio=query=filter='';selected=data?.studios?.[state?.position]?.id||'';
    };
    back=event=>{
      if(!current()||!data)return;
      restore(event.state);paint();focus();
    };
    if(tabs.some(([id])=>id===history.state?.tab))tab=history.state.tab;
    window.addEventListener('popstate',back);
    host.onclick=event=>{
      if(!current())return;
      const b=event.target.closest('button,a');if(!b)return;
      if(b.hasAttribute('data-signout')){host.onclick=null;void logout();return;}
      if(b.hasAttribute('data-refresh')){if(!busy)void refresh();return;}
      if(!data)return;
      if(b.hasAttribute('data-preview')){enlarge(b);return;}
      if(b.hasAttribute('data-decisions')){tab='projects';studio=query='';filter='En attente de décision';remember();paint();focus();return;}
      if(b.dataset.tab){event.preventDefault();if(tab!==b.dataset.tab){tab=b.dataset.tab;remember();}studio=query=filter='';paint();focus();}
      else if(b.hasAttribute('data-clear')){studio=query=filter=selected='';paint();get('r-search').focus();}
      else if(b.dataset.select){
        if(selected!==b.dataset.select){selected=b.dataset.select;remember();}draw();
        if(matchMedia('(max-width:900px)').matches){get('r-focus')?.focus({preventScroll:true});get('r-focus')?.scrollIntoView({block:'start'});}
        else host.querySelector('[aria-pressed=true][data-select]')?.focus({preventScroll:true});
      }else if(b.dataset.order)void send(b);
    };
    await refresh();
  }
  return {clear,mount};
}
