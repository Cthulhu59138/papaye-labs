import {HC,methods,series,number,validate,model,project,limit,comparison,simulate} from './engine.mjs';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=6)=>n===null||!Number.isFinite(n)?'Non défini':n!==0&&Math.abs(n)<10**(-d)?n.toExponential(3).replace('.',','):n.toLocaleString('fr-FR',{maximumFractionDigits:d});
const palette={temps:'#a84821',cycles:'#2165a4',mixte:'#246a51',env:'#602974'};
const keys=Object.keys(series), selected=new Set(keys);
const defs=[['B','Dernier cycle court B',''],['Lh','Cycle long historique (mois équiv.)','16'],['L','Cycle long projeté (mois équiv.)','16'],['u','Incertitude u (mm)','0,05'],['k','Correction d’incertitude k','2',{0:'0',1:'1',2:'2'}],['a','Poids du temps α (alpha)','0,50'],['min','Seuil minimal (mm)',''],['method','Estimation','span',methods]];
const sims=[['v','Taux vrai (mm par 8 000 h)','0,20'],['ulo','u minimal (mm)','0'],['uhi','u maximal (mm)','0,25'],['xlo','X minimal','1'],['xhi','X maximal','12'],['scenario','Scénario','env',{env:'Enveloppe',mixte:'Mixte'}]];
const p=Object.fromEntries(defs.map(([k,,v])=>[k,v])), sim=Object.fromEntries(sims.map(([k,,v])=>[k,v]));
let rows=[{c:'',e:'',note:''},{c:'',e:'',note:''}], active='params', bSet=false, dashed=false, tabRows=[], planColumns=[], exportScope='planning', planHorizon='', tablePage=0, parseError='';
const parameterHelp={
 k:'Ajuste la vitesse de perte estimée à partir des relevés. Pour le bilan premier–dernier : 0 = aucune correction, 1 = +u sur la perte mesurée, 2 = +2u. Par exemple, si u = 0,05 mm, k = 2 ajoute 0,10 mm à la perte utilisée pour estimer la vitesse. Le départ reste le dernier relevé moins u, même avec k = 0.',
 a:'Règle uniquement le scénario mixte : α = 0 donne 100 % Cycles, α = 0,5 moitié Temps / moitié Cycles, α = 1 donne 100 % Temps. Les taux historiques et l’enveloppe ne changent pas. α est une hypothèse, pas une valeur déduite des relevés.'
};
const descriptions={span:'Correction appliquée une seule fois aux deux extrémités ; peut masquer une accélération récente.',max:'Affiche l’intervalle dominant sur chaque axe ; sensible aux visites rapprochées.',mean:'Chaque intervalle pèse autant, quelle que soit sa longueur.',median:'Atténue les valeurs isolées ; peut masquer un régime récent.',fit:'Pente sur tous les relevés ; correction selon les bornes par point.'};
function inputs(defs,s,target,kind){
 $(target).innerHTML=defs.map(([k,label,,opts])=>{
 const id=kind+'-'+k;
 const control=opts?'<select id="'+id+'">'+Object.entries(opts).map(([v,n])=>'<option value="'+esc(v)+'"'+(String(s[k])===v?' selected':'')+'>'+esc(n)+'</option>').join('')+'</select>':'<input id="'+id+'" inputmode="decimal" value="'+esc(s[k])+'">';
 const range=kind==='p'&&['L','a'].includes(k)?'<input id="r-'+k+'" aria-label="'+esc(label)+' (curseur)" type="range" min="'+(k==='L'?16:0)+'" max="'+(k==='L'?20:1)+'" step="'+(k==='L'?.1:.01)+'" value="'+esc(number(s[k]))+'">':'';
 const help=kind==='p'&&Object.hasOwn(parameterHelp,k)?'<small class="param-help" id="help-'+id+'">'+esc(parameterHelp[k])+'</small>':'';
 return '<label for="'+id+'">'+label+control+range+help+'<small class="error" id="err-'+id+'"></small></label>';
 }).join('');
 for(const [k] of defs){
 const e=$(kind+'-'+k),r=$('r-'+k);
 e.addEventListener('input',()=>{s[k]=e.value;if(k==='B')bSet=Boolean(String(e.value).trim());if(r&&Number.isFinite(number(e.value)))r.value=number(e.value);update()});
 if(r){const help=$('help-'+kind+'-'+k);if(help)r.setAttribute('aria-describedby',help.id);r.addEventListener('input',()=>{s[k]=r.value;e.value=r.value;update()})}
 }
}
function propose(force=false){
 if(bSet&&!force)return;
 const xs=rows.filter(r=>Number.isSafeInteger(number(r.c))&&number(r.c)>=0&&number(r.e)>0).map(r=>number(r.c));
 if(xs.length){const val=Math.max(...xs)+2;if(Number.isSafeInteger(val)){p.B=String(val);$('p-B').value=p.B;bSet=xs.length>=2}}
}
function editRows(){
 $('rows').innerHTML=rows.map((r,i)=>'<tr>'+['c','e','note'].map((k,j)=>'<td><input class="'+k+'" aria-label="'+['Cycle','Épaisseur','Date ou note'][j]+' du relevé '+(i+1)+'" id="row-'+k+i+'" '+(k==='note'?'':'inputmode="decimal" ')+'value="'+esc(r[k])+'"><small class="error" id="err-'+k+i+'"></small></td>').join('')+'<td><button id="del'+i+'" aria-label="Supprimer le relevé '+(i+1)+'">Retirer</button></td></tr>').join('');
 rows.forEach((r,i)=>{
 for(const k of ['c','e','note'])$('row-'+k+i).addEventListener('input',e=>{r[k]=e.target.value;parseError='';propose();update()});
 $('del'+i).onclick=()=>{rows.splice(i,1);if(!rows.length)rows.push({c:'',e:'',note:''});editRows();update()};
 });
}
const sample=()=>{Object.assign(p,Object.fromEntries(defs.map(([k,,v])=>[k,v])),{B:'5',min:'8,41'});bSet=true;planHorizon='';parseError='';rows=[{c:'0',e:'10',note:'Fictif'},{c:'1',e:'9,85',note:''},{c:'3',e:'9,40',note:''}];inputs(defs,p,'fields','p');editRows();update();$('notice').textContent='Jeu fictif chargé.'};
function paste(s){
 const lines=s.trimEnd().split(/\r?\n/);const delimiter=s.includes('\t')?'\t':';';
 if(lines.length>500){parseError='Collage limité à 500 relevés.';update();return}
 rows=lines.map(l=>{const [c='',e='',...n]=l.split(delimiter);return {c,e,note:n.join(delimiter)}});
 if(rows.length>1&&/^(fin de )?cycle(?:\s|$)/i.test(rows[0].c.trim())&&/^(épaisseur|epaisseur)/i.test(rows[0].e.trim()))rows.shift();
 parseError='';propose();editRows();update();$('paste-area').hidden=true;$('notice').textContent='Tableau collé.';
}
const table=(cols,values,cls='')=>'<div class="scroll" tabindex="0" role="region" aria-label="Tableau défilant"><table class="'+cls+'"><thead><tr>'+cols.map(c=>'<th scope="col">'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+values.map(r=>'<tr>'+r.map(x=>'<td>'+esc(typeof x==='number'?fmt(x):x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const info=(title,value)=>'<div>'+esc(title)+'<strong>'+esc(value)+'</strong></div>';
const summary=(m,l)=>l.state==='finite'?fmt(m.c0+l.last,0)+' ('+fmt(l.last,0)+' cycle'+(l.last===1?'':'s')+' supplémentaire'+(l.last===1?'':'s')+')':{below:'Seuil déjà franchi au dernier relevé minoré',flat:'Aucun franchissement calculé avec ce scénario',range:'Horizon au-delà de la précision numérique'}[l.state];
function graph(data,xLabel,yLabel,{threshold=null,mark=null,zones=false}={}){
 const D=data.filter(x=>x.pts.some(p=>Number.isFinite(p.y)));
 if(!D.length)return '<p>Aucune valeur définie pour les séries affichées.</p>';
 const P=D.flatMap(x=>x.pts.filter(p=>Number.isFinite(p.y))), X=P.map(p=>p.x), Y=P.map(p=>p.y);
 let x0=Math.min(...X), x1=Math.max(...X), y0=Math.min(...Y,threshold??Infinity), y1=Math.max(...Y,threshold??-Infinity);
 if(x0===x1)x1=x0+1;
 const pad=(y1-y0)*.1||Math.max(Math.abs(y0)*.08,.025);y0-=pad;y1+=pad;
 const xx=v=>72+((v-x0)/(x1-x0))*641, yy=v=>265-((v-y0)/(y1-y0))*228;
 const path=x=>x.pts.reduce((a,p,i)=>a+(Number.isFinite(p.y)?((i&&Number.isFinite(x.pts[i-1].y)?' L':' M')+xx(p.x)+' '+yy(p.y)):''),'');
 const tr=(y,label,color)=>'<line x1="72" y1="'+yy(y)+'" x2="713" y2="'+yy(y)+'" stroke="'+color+'" stroke-dasharray="6 4"/><text x="78" y="'+(yy(y)-7)+'">'+esc(label)+'</text>';
 let inner='';
 if(zones){const split=Math.min(265,Math.max(37,yy(0)));inner+='<rect x="72" y="37" width="641" height="'+(split-37)+'" fill="#fae8d8"/><rect x="72" y="'+split+'" width="641" height="'+(265-split)+'" fill="#e1eff8"/>'}
 inner+=Array.from({length:5},(_,i)=>{const y=y0+(y1-y0)*i/4,x=x0+(x1-x0)*i/4;return '<line x1="72" y1="'+yy(y)+'" x2="713" y2="'+yy(y)+'" stroke="#99b5ae" opacity=".34"/><text x="65" text-anchor="end" y="'+(yy(y)+4)+'">'+esc(fmt(y,3))+'</text><text x="'+xx(x)+'" text-anchor="middle" y="286">'+esc(fmt(x,2))+'</text>'}).join('');
 if(threshold!==null)inner+=tr(threshold,zones?'0':'Seuil','#754527');
 if(mark!==null&&mark>=x0&&mark<=x1)inner+='<line x1="'+xx(mark)+'" y1="37" x2="'+xx(mark)+'" y2="265" stroke="#602974" stroke-dasharray="4 4"/><text x="'+Math.min(626,Math.max(88,xx(mark)+5))+'" y="30">Dernier cycle : '+esc(fmt(mark,0))+'</text>';
 inner+=D.map(d=>'<path d="'+path(d)+'" fill="none" stroke="'+d.color+'" stroke-width="'+(d.name.startsWith('Enveloppe')?3.5:2)+'" '+(d.dash?'stroke-dasharray="7 5"':'')+' />'+d.pts.filter(p=>Number.isFinite(p.y)).map(pt=>'<circle class="plot-point" tabindex="0" role="img" aria-label="'+esc(pt.label)+'" data-tip="'+esc(pt.label)+'" cx="'+xx(pt.x)+'" cy="'+yy(pt.y)+'" r="3" fill="'+d.color+'"><title>'+esc(pt.label)+'</title></circle>').join('')).join('');
 return '<div class="scroll" tabindex="0" role="region" aria-label="Graphique défilant"><svg class="chart" viewBox="0 0 740 320" aria-label="'+esc(yLabel+' selon '+xLabel)+'"><text x="72" y="20">'+esc(yLabel)+'</text>'+inner+'<text x="395" y="311" text-anchor="middle">'+esc(xLabel)+'</text></svg></div><p class="chart-caption">Survoler ou sélectionner un point pour le détail.</p>';
}
function footprint(container){
 container.querySelectorAll('[data-tip]').forEach(x=>{const f=()=>{const out=container.querySelector('.chart-caption');if(out)out.textContent=x.dataset.tip};x.onmouseenter=x.onfocus=x.onclick=f;});
}
function csv(values){return values.map(r=>r.map(v=>{
 const s=typeof v==='number'?String(v).replace('.',','):String(v??'');return '"'+s.replace(/"/g,'""')+'"';
 }).join(';')).join('\r\n')}
function deliver(values,type){
 const content=csv(values);
 if(type==='copy'){const t=values.map(r=>r.map(v=>(typeof v==='number'?String(v).replace('.',','):String(v??'')).replace(/[\r\n\t]/g,' ')).join('\t')).join('\n');
 (async()=>{try{await navigator.clipboard.writeText(t)}catch{const e=document.createElement('textarea');e.value=t;e.style.position='fixed';e.style.top='0';document.body.append(e);e.select();const ok=document.execCommand('copy');e.remove();if(!ok)throw Error()}$('notice').textContent='Tableau copié.'})().catch(()=>$('notice').textContent='Copie indisponible : utiliser le CSV.');return}
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff',content],{type:'text/csv;charset=utf-8'}));a.download='CINEMep2-'+exportScope+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function buttons(container,values,scope){
 const bar=document.createElement('div');bar.className='bar';
 for(const [type,label] of [['copy','Copier pour Excel'],['csv','Exporter CSV']]){
 const b=document.createElement('button');b.textContent=label;b.onclick=()=>{exportScope=scope;deliver(values,type)};bar.append(b);
 }container.append(bar);
}
function history(m){
 const cols=['De','À','Cycles','Courts','Longs','Heures','Mois équiv.','Perte brute mm','Perte corrigée mm','mm/h','mm/cycle','Observation'];
 const v=m.intervals.map(r=>[r.from,r.to,r.x,r.s,r.g,r.h,r.h*12/HC,r.raw,r.loss,r.vt,r.vc,[r.s&&r.g?'Traverse la bascule':'',r.rise].filter(Boolean).join(' · ')]);
 const out=$('intervals');out.innerHTML='<h3>Intervalles historiques</h3>'+table(cols,v);buttons(out,[cols,...v],'historique');
}
function planning(m,rowsValid){
 const l=limit(m),mix=limit(m,'mixte'), last=l.last===null?null:project(m,l.last);
 const auto=l.last===null?12:Math.max(1,Math.min(l.last+1,l.last<12?12:l.last+1));
 const supplied=number(planHorizon);
 const horizon=Number.isSafeInteger(supplied)&&supplied>=1?Math.min(supplied,Number.MAX_SAFE_INTEGER-m.c0):Math.min(auto,Number.MAX_SAFE_INTEGER-m.c0);
 const extra=(l.last!==null?[l.last,l.first]:[]).filter(n=>n<=horizon);
 const ns=[...new Set(horizon<=120?Array.from({length:horizon+1},(_,i)=>i):[...Array.from({length:119},(_,i)=>Math.round(i*horizon/118)),...extra])].sort((a,b)=>a-b);
 const out=$('planning-out');
 const sign=(r,k)=>fmt(r.value,11)+' → '+fmt(k,11);
 const governing=r=>r.governs===undefined?'':' · intervalle '+m.intervals[r.governs].from+' à '+m.intervals[r.governs].to;
 const historic=m.intervals.every(r=>!r.g)?'<p>Historique entièrement court : les deux estimations ne sont pas indépendantes.</p>':'';
 let s='<div class="summary">'+info('Dernier cycle · enveloppe',summary(m,l))+info('Premier cycle sous le seuil',l.first===null?'Aucun calculé':fmt(m.c0+l.first,0))+info('Dernier cycle · mixte',summary(m,mix))+info('Exposition depuis le relevé',last?fmt(last.H,2)+' h ('+fmt(last.H*12/HC,2)+' mois équiv.)':'Non applicable')+info('Épaisseur résiduelle',last?fmt(last.e.env)+' mm':'Non applicable')+info('Marge au seuil',last?fmt(last.margin)+' mm':'Non applicable')+'</div>';
 s+='<p>Épaisseur de départ : <strong>'+fmt(m.e0)+' mm</strong>. Taux signé → retenu : Temps '+esc(sign(m.t,m.vt)+governing(m.t))+' mm/h ; Cycles '+esc(sign(m.c,m.vc)+governing(m.c))+' mm/cycle.</p>'+historic;
 if(horizon>120)s+='<p class="muted">Le graphique échantillonne les horizons étendus. Le tableau est paginé, un cycle par ligne ; la copie et le CSV portent sur la page affichée.</p>';
 s+='<div class="legend">'+keys.map(k=>'<label><input type="checkbox" data-series="'+k+'" '+(selected.has(k)?'checked':'')+'> <b style="--color:'+palette[k]+'">'+series[k]+'</b></label>').join('')+'<label><input type="checkbox" id="dashed" '+(dashed?'checked':'')+'> k = 0 en pointillés</label></div><div class="bar"><label>Horizon du tableau et du graphique <input type="number" step="1" min="1" id="horizon" value="'+horizon+'"></label><button id="apply-horizon">Appliquer</button></div>';
 const mk=(d,name,dash)=>keys.filter(k=>selected.has(k)).map(k=>({name:series[k]+name,color:palette[k],dash,pts:ns.map(n=>{const z=project(d,n);return{x:z.c,y:z.e[k],label:series[k]+name+' · cycle '+z.c+' ; rang '+n+' ; '+fmt(z.H,2)+' h ; '+fmt(z.e[k])+' mm ; marge '+fmt(z.e[k]-d.min)+' mm'}})}));
 const lines=mk(m,'',false);if(dashed)lines.push(...mk(model(rowsValid,{...m,k:0}),' (k = 0)',true));
 s+=graph(lines,'Numéro absolu de cycle','Épaisseur (mm)',{threshold:m.min,mark:last?.c??null});
 planColumns=['Cycle','Rang','Type','Heures cycle','Heures cumulées',...keys.map(k=>'Perte '+series[k]+' (mm)'),...keys.map(k=>'Épaisseur '+series[k]+' (mm)'),'Marge env. (mm)'];
 const start=Math.min(tablePage*120,Math.floor(horizon/120)*120), end=Math.min(horizon,start+119);tablePage=Math.floor(start/120);
 tabRows=Array.from({length:end-start+1},(_,i)=>project(m,start+i)).map(r=>[r.c,r.n,r.type,r.h,r.H,...keys.map(k=>r.loss[k]),...keys.map(k=>r.e[k]),r.margin]);
 out.innerHTML=s+table(planColumns,tabRows)+(horizon>119?'<div class="bar"><button id="prev-page" '+(start===0?'disabled':'')+'>Page précédente</button><span>Rangs '+start+' à '+end+' sur '+horizon+'</span><button id="next-page" '+(end>=horizon?'disabled':'')+'>Page suivante</button>'+(l.last!==null&&l.last<=horizon?'<button id="threshold-page">Voir le dernier cycle admissible</button>':'')+'</div>':'');
 for(const [id,dest] of [['prev-page',tablePage-1],['next-page',tablePage+1],['threshold-page',Math.floor((l.last??0)/120)]]){
 const b=$(id);if(b)b.onclick=()=>{tablePage=dest;update();const target=$(id);if(target&&!target.disabled)target.focus();else out.querySelector('.scroll:last-of-type')?.focus()};
 }buttons(out,[planColumns,...tabRows],'planning');footprint(out);
 out.querySelectorAll('[data-series]').forEach(x=>x.onchange=()=>{x.checked?selected.add(x.dataset.series):selected.delete(x.dataset.series);update();out.querySelector('[data-series="'+x.dataset.series+'"]')?.focus()});
 $('dashed').onchange=e=>{dashed=e.target.checked;update();$('dashed').focus()};
 $('apply-horizon').onclick=()=>{const v=number($('horizon').value);if(!Number.isSafeInteger(v)||v<1){$('notice').textContent='Entrer un horizon entier d’au moins un cycle.';$('horizon').focus();return}planHorizon=String(v);tablePage=0;update();$('apply-horizon').focus()};
}
function compare(m){
 const n=$('cmode').value==='cum'?number($('cn').value):null, unit=$('unit').value;
 $('cn').disabled=n===null;
 const out=$('compare-out');if(n!==null&&(!Number.isSafeInteger(n)||n<0||m.c0+n>Number.MAX_SAFE_INTEGER)){out.innerHTML='<p class="error">Saisir un rang entier positif ou nul.</p>';return}
 const lens=Array.from({length:41},(_,i)=>16+i/10), list=lens.map(L=>comparison(m,L,n));
 const graphData=keys.map(k=>({name:series[k],color:palette[k],pts:lens.map((L,i)=>{const a=list[i][k];return {x:L,y:a[unit],label:series[k]+' · L = '+fmt(L,1)+' ; perte '+fmt(a.loss)+' mm ; réf. '+fmt(a.ref)+' mm ; écart '+fmt(a.delta)+' mm / '+fmt(a.pct,3)+' %'}})}));
 const cols=['L (mois équiv.)','Scénario','Perte (mm)','Référence (mm)','Écart (mm)','Écart (%)'], vals=lens.flatMap((L,i)=>keys.map(k=>{const a=list[i][k];return [L,series[k],a.loss,a.ref,a.delta,a.pct??'Non défini']}));
 out.innerHTML='<p>Orange : le « mm/cycle inchangé » sous-estime la perte. Bleu : il la surestime. Une référence nulle ne permet pas de calculer un pourcentage.</p>'+graph(graphData,'Cycle long projeté : mois équivalents',unit==='pct'?'Écart (%)':'Écart (mm)',{threshold:0,zones:true})+'<details><summary>Valeurs de comparaison</summary>'+table(cols,vals)+'</details>';
 buttons(out,[cols,...vals],'comparaison');footprint(out);
}
function sensitivity(m,mrows){
 const key=$('sparam').value, vs={u:[0,.25,.5,.75,1,1.25,1.5,2].map(x=>x*(m.u||.05)),k:[0,1,2],L:[12,16,17,18,19,20],a:[0,.25,.5,.75,1]}[key];
 if(!vs.includes(m[key]))vs.push(m[key]);vs.sort((a,b)=>a-b);
 const vals=vs.map(v=>{const q=model(mrows,{...m,[key]:v});return [v,q.e0,q.vt,q.vc,summary(q,limit(q)),summary(q,limit(q,'mixte'))]});
 const cols=[{u:'u (mm)',k:'k',L:'L (mois équiv.)',a:'α'}[key],'E₀ (mm)','Temps (mm/h)','Cycles (mm/cycle)','Dernier · enveloppe','Dernier · mixte'];
 const out=$('sensitivity-out');out.innerHTML=table(cols,vals);buttons(out,[cols,...vals],'sensibilite');
 const [v,ul,uh,xl,xh]=['v','ulo','uhi','xlo','xhi'].map(k=>number(sim[k]));
 const pane=$('heat');
 if(![v,ul,uh,xl,xh].every(Number.isFinite)||v<0||ul<0||uh<ul||!Number.isSafeInteger(xl)||!Number.isSafeInteger(xh)||xl<1||xh<xl){pane.innerHTML='<p class="error">Vérifier les bornes : u et le taux sont positifs ou nuls ; X est entier ≥ 1.</p>';return}
 const xx=[...new Set(Array.from({length:Math.min(14,xh-xl+1)},(_,i)=>Math.round(xl+(xh-xl)*i/Math.max(1,Math.min(14,xh-xl+1)-1))))], uu=ul===uh?[ul]:Array.from({length:9},(_,i)=>ul+(uh-ul)*i/8);
 const cell=(u,x)=>{const q=simulate(m,u,x,v),l=limit(q,sim.scenario),z=l.last===null?null:project(q,l.last),margin=z?z.e[sim.scenario]-q.min:(l.state==='below'?q.e0-q.min:null);
 const code=l.state==='finite'?String(q.c0+l.last):{below:'Déjà sous le seuil',flat:'Aucun franchissement',range:'Hors précision'}[l.state];
 const tip='u '+fmt(u)+' mm · X '+x+' · ku/X '+fmt(q.k*u/x)+' mm/cycle · temps '+fmt(q.vt,10)+' mm/h · cycles '+fmt(q.vc)+' mm/cycle · '+code+' · marge '+fmt(margin)+' mm';
 return {code,tip,level:l.last===null?null:Math.min(1,Math.log1p(l.last)/Math.log(32)),style:l.state==='below'?'bad':l.state==='finite'?'good':'neutral'};};
 const h=['u en mm / X',...xx], values=uu.map(u=>[u,...xx.map(x=>cell(u,x).code)]);
 pane.innerHTML='<div class="scroll" tabindex="0" role="region" aria-label="Carte de chaleur"><table class="heat"><thead><tr>'+h.map(j=>'<th scope="col">'+esc(j)+'</th>').join('')+'</tr></thead><tbody>'+uu.map(u=>'<tr><th scope="row">'+fmt(u)+'</th>'+xx.map(x=>{const c=cell(u,x);return '<td class="'+c.style+'"'+(c.level===null?'':' style="background:hsl(158 35% '+(94-26*c.level)+'%)"')+'><button data-tip="'+esc(c.tip)+'" title="'+esc(c.tip)+'">'+esc(c.code)+'</button></td>'}).join('')+'</tr>').join('')+'</tbody></table></div><p class="chart-caption">Numéros absolus du dernier cycle. Sélectionner une case pour les taux et la marge.</p>';
 buttons(pane,[h,...values],'simulation');footprint(pane);
}
function update(){
 const {errors,m,q}=validate(rows,p);
 for(const k of Object.keys(p)){const el=$('err-p-'+k);if(el){el.textContent=errors[k]||'';const input=$('p-'+k);input.setAttribute('aria-invalid',Boolean(errors[k]));const help=$('help-p-'+k);input.setAttribute('aria-describedby',[help?.id,el.id].filter(Boolean).join(' '))}}
 rows.forEach((_,i)=>['c','e','note'].forEach(k=>{const el=$('err-'+k+i),input=$('row-'+k+i);if(el){el.textContent=errors[k+i]||'';input.setAttribute('aria-invalid',Boolean(errors[k+i]));input.setAttribute('aria-describedby',el.id)}}));
 $('rows-error').textContent=parseError||errors.rows||'';
 $('method-note').textContent=descriptions[p.method]||'';
 const invalid=Object.keys(errors).length;
 $('param-summary').textContent=invalid?'Entrer ou corriger les paramètres et les relevés pour lancer la projection.':'Durée future longue : '+fmt(HC*q.L/12,2)+' h. Cycles courts restants : '+Math.max(0,q.B-m.at(-1).c)+'.';
 const slots=['intervals','planning-out','compare-out','sensitivity-out','heat'];
 if(invalid){slots.forEach(id=>$(id).innerHTML='<p>Résultat indisponible : corriger les paramètres ou les relevés.</p>');return}
 try{
 const M=model(m,q);if(active==='history')history(M);if(active==='planning')planning(M,m);if(active==='compare')compare(M);if(active==='sensitivity')sensitivity(M,m);
 }catch(e){slots.forEach(id=>$(id).textContent=String(e.message));}
}
function selectTab(tab){
 active=tab;
 for(const b of document.querySelectorAll('[data-tab]')){const on=b.dataset.tab===tab;$(b.dataset.tab).hidden=!on;b.setAttribute('aria-current',on?'true':'false')}
 update();
}
inputs(defs,p,'fields','p');inputs(sims,sim,'simfields','s');editRows();selectTab('params');
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>selectTab(b.dataset.tab);
for(const id of ['cmode','cn','unit','sparam'])$(id).oninput=update;
$('sample').onclick=sample;
$('add').onclick=()=>{rows.push({c:'',e:'',note:''});editRows();update();$('row-c'+(rows.length-1)).focus()};
$('propose').onclick=()=>{propose(true);update()};
$('paste-open').onclick=()=>{$('paste-area').hidden=false;$('paste-text').focus()};
$('cancel-paste').onclick=()=>{$('paste-area').hidden=true;$('paste-open').focus()};
$('import').onclick=()=>paste($('paste-text').value);
$('rows').addEventListener('paste',e=>{const text=e.clipboardData?.getData('text/plain');if(text&&/[\n\t;]/.test(text)){e.preventDefault();$('paste-text').value=text;$('paste-area').hidden=false;$('paste-text').focus()}});
