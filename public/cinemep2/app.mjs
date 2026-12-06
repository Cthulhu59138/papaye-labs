import {methods,number,validate,model,project,limit,simulateCell,validateStudy,generateReadings,compareAssumptions,annualToShort,recalage,truthAt} from './engine.mjs';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=6)=>n===null||!Number.isFinite(n)?'Non défini':n!==0&&Math.abs(n)<10**(-d)?n.toExponential(3).replace('.',','):n.toLocaleString('fr-FR',{maximumFractionDigits:d});
const palette={truth:'#246a51',zero:'#2165a4',chosen:'#a84821'};
const defs=[['B','Dernier cycle court B','5'],['u','Incertitude u (mm)','0,05'],['k','Correction d’incertitude k','2',{0:'0',1:'1',2:'2'}],['min','Seuil minimal (mm)','8,41'],['method','Estimation','span',methods]];
const studyDefs=[['annual','Cinétique vraie de dégradation (mm/an)','0,3'],['hours','Durée du cycle court (h)','8000'],['ratio','Ratio cycle long / cycle court','16/12'],['B','Bascule : dernier cycle court','5']];
const equipmentDefs=[['initial','Épaisseur initiale (mm)','10'],['min','Épaisseur de calcul (mm)','8,41'],['shortGap','Périodicité en cycles courts','4'],['longGap','Périodicité en cycles longs','3']];
const surveillanceDefs=[['horizon','Nombre de cycles à simuler après N','12'],['noise','Erreur des relevés fictifs','zero',{zero:'Aucune erreur simulée',alt:'±u : alternance par cycle pair/impair',high:'Toujours +u',low:'Toujours −u'}],['mode','Calendrier de simulation','auto',{auto:'Programmés + spéciaux simulés',fixed:'Programmés uniquement (mêmes dates)'}]];
const sims=[['ulo','u minimal (mm)','0'],['uhi','u maximal (mm)','0,25'],['xlo','X minimal','1'],['xhi','X maximal','12']];
const init=d=>Object.fromEntries(d.map(([k,,v])=>[k,v]));
const p=init(defs),sim=init(sims),surv=init(surveillanceDefs);
const study=init([...studyDefs,...equipmentDefs]);
const baseVisits=()=>[{c:'0',u:'0,05',e:''},{c:'3',u:'0,05',e:''},{c:'6',u:'0,05',e:''}];
let visitRows=baseVisits();
let rows=[{c:'',e:'',note:''},{c:'',e:'',note:''}], active='params', bSet=false, dashed=true, tabRows=[], planColumns=[], exportScope='planning', planHorizon='', tablePage=0, parseError='';
const parameterHelp={
 k:'Ajuste la vitesse de perte estimée à partir des relevés. Pour le bilan premier–dernier : 0 = aucune correction, 1 = +u sur la perte mesurée, 2 = +2u. Par exemple, si u = 0,05 mm, k = 2 ajoute 0,10 mm à la perte utilisée pour estimer la vitesse. Le départ reste le dernier relevé moins u, même avec k = 0.',
 annual:'Cette valeur pilote la génération et la courbe vraie simulée. Elle ne modifie pas les épaisseurs saisies et n’entre pas dans les quatre estimations calculées sur les mesures.'
};
const descriptions={span:'Correction appliquée une seule fois aux deux extrémités ; peut masquer une accélération récente.',recent:'La pente dépend du dernier intervalle observé, qui peut être court.',both:'Compare le bilan complet à la dernière pente observée, puis retient la plus élevée.',max:'Affiche l’intervalle dominant ; sensible aux visites rapprochées.',mean:'Chaque intervalle pèse autant, quelle que soit sa longueur.',median:'Atténue les valeurs isolées ; peut masquer un régime récent.',fit:'Pente sur tous les relevés ; correction selon les bornes par point.'};
function inputs(defs,s,target,kind){
 $(target).innerHTML=defs.map(([k,label,,opts])=>{
 const id=kind+'-'+k;
 const control=opts?'<select id="'+id+'">'+Object.entries(opts).map(([v,n])=>'<option value="'+esc(v)+'"'+(String(s[k])===v?' selected':'')+'>'+esc(n)+'</option>').join('')+'</select>':'<input id="'+id+'" inputmode="decimal" value="'+esc(s[k])+'">';

 const help=Object.hasOwn(parameterHelp,k)?'<small class="param-help" id="help-'+id+'">'+esc(parameterHelp[k])+'</small>':'';
 return '<label for="'+id+'">'+label+control+help+'<small class="error" id="err-'+id+'"></small></label>';
 }).join('');
 for(const [k] of defs){
 const e=$(kind+'-'+k);
 e.addEventListener('input',()=>{s[k]=e.value;if(k==='B'&&kind==='p')bSet=Boolean(String(e.value).trim());update()});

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
function graph(data,xLabel,yLabel,{threshold=null,mark=null,zones=false,visits=[]}={}){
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
 inner+=visits.map(v=>'<line x1="'+xx(v.c)+'" x2="'+xx(v.c)+'" y1="37" y2="265" stroke="'+v.color+'" opacity=".42" stroke-dasharray="'+(v.type==='Spécial'?'2 3':'8 5')+'"><title>'+esc(v.type+' · cycle '+v.c)+'</title></line>').join('');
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
 const cols=['De','À','Cycles','Courts','Longs','Perte brute mm','Perte corrigée mm','mm/cycle','Observation'];
 const v=m.intervals.map(r=>[r.from,r.to,r.x,r.s,r.g,r.raw,r.loss,r.vc,[r.s&&r.g?'Traverse la bascule':null,r.rise].filter(Boolean).join(' · ')]);
 const out=$('intervals');out.innerHTML='<h3>Intervalles historiques</h3>'+table(cols,v);buttons(out,[cols,...v],'historique');
}
function planning(m,rowsValid){
 const l=limit(m), baseline=model(rowsValid,{...m,k:0}), last=l.last===null?null:project(m,l.last);
 const auto=l.last===null?12:Math.max(12,l.last+1), supplied=number(planHorizon);
 const horizon=Math.min(Number.isSafeInteger(supplied)&&supplied>=1?supplied:auto,Number.MAX_SAFE_INTEGER-m.c0);
 const extra=(l.last!==null?[l.last,l.first]:[]).filter(n=>n<=horizon);
 const ns=[...new Set(horizon<=120?Array.from({length:horizon+1},(_,i)=>i):[...Array.from({length:119},(_,i)=>Math.round(i*horizon/118)),...extra])].sort((a,b)=>a-b);
 const out=$('planning-out');
 const governing=m.c.governs===undefined?'':' · intervalle '+m.intervals[m.c.governs].from+' à '+m.intervals[m.c.governs].to;
 let s='<div class="summary">'+info('Dernier cycle dans le seuil · k='+m.k,summary(m,l))+info('Premier cycle sous le seuil',l.first===null?'Aucun calculé':fmt(m.c0+l.first,0))+info('Dernier cycle · k=0',summary(baseline,limit(baseline)))+info('Épaisseur résiduelle',last?fmt(last.e)+' mm':'Non applicable')+info('Marge au seuil',last?fmt(last.margin)+' mm':'Non applicable')+'</div>';
 s+='<p>Épaisseur de départ : <strong>'+fmt(m.e0)+' mm</strong>. Taux signé → retenu : '+fmt(m.c.value)+' → '+fmt(m.vc)+' mm/cycle'+esc(governing)+'.</p>';
 if(horizon>119)s+='<p class="muted">Le graphique échantillonne les horizons étendus. Le tableau est paginé, un cycle par ligne ; la copie et le CSV portent sur la page affichée.</p>';
 s+='<div class="legend"><b style="--color:'+palette.chosen+'">Estimation k='+m.k+'</b><label><input type="checkbox" id="dashed" '+(dashed?'checked':'')+'> k = 0 en pointillés</label></div><div class="bar"><label>Horizon <input type="number" step="1" min="1" id="horizon" value="'+horizon+'"></label><button id="apply-horizon">Appliquer</button></div>';
 const mk=(d,color,dash)=>({name:'k='+d.k,color,dash,pts:ns.map(n=>{const z=project(d,n);return{x:z.c,y:z.e,label:'k='+d.k+' · cycle '+z.c+' ; rang '+n+' ; '+fmt(z.e)+' mm ; marge '+fmt(z.margin)+' mm'}})});
 s+=graph([mk(m,palette.chosen,false),...(dashed&&m.k?[mk(baseline,palette.zero,true)]:[])],'Numéro absolu de cycle','Épaisseur (mm)',{threshold:m.min,mark:last?.c??null});
 planColumns=['Cycle','Rang','Type','Perte (mm)','Épaisseur (mm)','Marge (mm)','Épaisseur k=0 (mm)'];
 const start=Math.min(tablePage*120,Math.floor(horizon/120)*120), end=Math.min(horizon,start+119);tablePage=Math.floor(start/120);
 tabRows=Array.from({length:end-start+1},(_,i)=>project(m,start+i)).map(r=>[r.c,r.n,r.type,r.loss,r.e,r.margin,project(baseline,r.n).e]);
 out.innerHTML=s+table(planColumns,tabRows)+(horizon>119?'<div class="bar"><button id="prev-page" '+(start===0?'disabled':'')+'>Page précédente</button><span>Rangs '+start+' à '+end+' sur '+horizon+'</span><button id="next-page" '+(end>=horizon?'disabled':'')+'>Page suivante</button>'+(l.last!==null&&l.last<=horizon?'<button id="threshold-page">Voir le dernier cycle admissible</button>':'')+'</div>':'');
 for(const [id,dest] of [['prev-page',tablePage-1],['next-page',tablePage+1],['threshold-page',Math.floor((l.last??0)/120)]]){
 const b=$(id);if(b)b.onclick=()=>{tablePage=dest;update();const target=$(id);if(target&&!target.disabled)target.focus();else out.querySelector('.scroll:last-of-type')?.focus()};
 }buttons(out,[planColumns,...tabRows],'planning');footprint(out);
 $('dashed').onchange=e=>{dashed=e.target.checked;update();$('dashed').focus()};
 $('apply-horizon').onclick=()=>{const v=number($('horizon').value);if(!Number.isSafeInteger(v)||v<1){$('notice').textContent='Entrer un horizon entier d’au moins un cycle.';$('horizon').focus();return}planHorizon=String(v);tablePage=0;update();$('apply-horizon').focus()};
}
function mainStudy(){
 const parts=String(study.ratio).split('/');
 const ratio=parts.length===2?number(parts[0])/number(parts[1]):number(study.ratio);
 return validateStudy({...study,ratio:parts.length===2&&(number(parts[0])<=0||number(parts[1])<=0)?NaN:ratio},visitRows);
}
function visitInputs(){
 const names=['Visite initiale','Visite N−1','Visite N'],labels={c:'Numéro de cycle',u:'Incertitude',e:'Épaisseur brute'};
 $('visits').innerHTML=visitRows.map((r,i)=>'<tr><th scope="row">'+names[i]+'</th>'+['c','u','e'].map(k=>'<td><input id="visit-'+k+i+'" aria-label="'+labels[k]+' · '+names[i]+'" inputmode="'+(k==='c'?'numeric':'decimal')+'" value="'+esc(r[k])+'" aria-describedby="visit-error-'+k+i+'"><small class="error" id="visit-error-'+k+i+'"></small></td>').join('')+'</tr>').join('');
 visitRows.forEach((r,i)=>['c','u','e'].forEach(k=>{$('visit-'+k+i).oninput=e=>{r[k]=e.target.value;update()}}));
}
function autoFill(){
 const {errors,q,m}=mainStudy();
 const blocking=['annual','hours','ratio','B','initial','order'];
 if(blocking.some(k=>errors[k])){$('macro-note').textContent='Corriger les cycles, l’épaisseur initiale ou les paramètres de génération.';return}
 try{
 const generated=generateReadings(q,m);
 visitRows.forEach((r,i)=>{r.e=generated[i].e;$('visit-e'+i).value=r.e});
 $('macro-note').textContent='Trois épaisseurs brutes générées ; cycles et incertitudes inchangés.';update();
 }catch(e){$('macro-note').textContent=e.message}
}
function displayAssumptions({errors,q,m}){
 const out=$('hypotheses-out');
 if(['B','min','order','c0','c1','c2','u0','u1','u2','e0','e1','e2'].some(k=>errors[k])){out.innerHTML='<p>Renseigner les trois visites et l’épaisseur de calcul dans Paramètres.</p>';return}
 const scenarios=compareAssumptions(q,m), start=scenarios[0].e0;
 const columns=['Majoration de la pente','Cycle long','Historique','Récente','Retenue','Dimensionnante','Cycles calculés depuis N'];
 const values=scenarios.map(r=>[r.corrected?'Oui':'Non',r.months+' mois ('+r.months+'/12)',r.historical,r.recent,r.vc,r.governs,
 {below:'0 · sous le seuil',flat:'Pas de durée finie calculable',range:'Hors plage numérique',finite:r.result.last}[r.result.state]]);
 const render=(x)=>esc(typeof x==='number'?fmt(x):x);
 out.innerHTML='<p>Trois vitesses en <strong>mm par cycle court équivalent</strong>. Départ commun : e<sub>N</sub> − u<sub>N</sub> = <strong>'+fmt(start)+' mm</strong>. Marge au seuil : '+fmt(start-q.min)+' mm.</p>'+
 '<div class="scroll" tabindex="0" role="region" aria-label="Comparaison des quatre hypothèses"><table><thead><tr>'+columns.map(c=>'<th scope="col">'+c+'</th>').join('')+'</tr></thead><tbody>'+
 values.map((v,i)=>'<tr>'+v.map((x,j)=>'<td>'+((j===2&&scenarios[i].historical>=scenarios[i].recent)||(j===3&&scenarios[i].recent>=scenarios[i].historical)?'<strong class="governing">'+render(x)+'</strong>':render(x))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+
 '<p class="muted">Les cycles affichés sont réels et entiers, sans recalage intermédiaire. Une pente nulle ou négative ne permet pas de déduire une durée finie et doit être interprétée. Les périodicités n’interviennent que dans la surveillance simulée.</p>';
 buttons(out,[columns,...values],'hypotheses');
}
function renderSurveillance(q,z,m){
 const out=$('compare-out'), zero=recalage(q,m,z,false), chosen=recalage(q,m,z,true);
 const lines=[{name:'Cinétique vraie',color:palette.truth,pts:Array.from({length:z.horizon+1},(_,n)=>{const c=z.c+n,y=truthAt(q,m[0],c);return{x:c,y,label:'Vraie : cycle '+c+' · '+fmt(y)+' mm'}})}];
 const visits=[], events=[];
 for(const [rep,color,dash] of [[zero,palette.zero,true],[chosen,palette.chosen,false]]){
  if(!rep)continue;
  const name=rep.k?'Pente majorée':'Pente brute';
  // Deux points au même cycle matérialisent la différence avant/après contrôle.
  lines.push({name,color,dash,pts:rep.segments.flatMap((seg,i)=>seg.map((v,j)=>({x:v.c,y:v.e,label:name+' · cycle '+v.c+' · '+fmt(v.e)+' mm'+(j===0&&i!==0?' après contrôle':j===seg.length-1&&i<rep.segments.length-1?' avant contrôle':'')})))});
  rep.events.forEach(e=>{visits.push({...e,color});events.push([name,e.c,e.type,e.c<=q.B?'Court':'Long',e.trueE,e.e,e.beforeE,e.afterE,e.jump,e.before,e.after,e.last??'Non calculé'])});
 }
 const cols=['Scénario','Cycle','Contrôle','Type de cycle','Vraie mm','Relevé fictif mm','Avant mm','Après = relevé − u (mm)','Recalage mm','Pente avant (mm/cycle court équiv.)','Pente après (mm/cycle court équiv.)','Dernier cycle dans le seuil'];
 const stats=(r)=>r.events.filter(e=>e.type==='Programmé').length+' programmés, '+r.events.filter(e=>e.type==='Spécial').length+' spéciaux';
 const legend='<div class="legend"><b style="--color:'+palette.truth+'">Valeur vraie</b><b style="--color:'+palette.zero+'">Pente brute (pointillés)</b><b style="--color:'+palette.chosen+'">Pente majorée</b></div>';
 out.innerHTML='<p><strong>'+fmt(z.v)+' mm/an</strong> de perte vraie. La simulation repart de N avec les trois visites saisies. Les relevés futurs utilisent l’incertitude de N et le ratio libre. La périodicité du prochain contrôle est celle des cycles courts si leur cadence place le contrôle au plus tard à la bascule ; sinon, celle des cycles longs, sans programmer avant le premier cycle long.</p>'+
 (z.mode==='auto'?'<p>Si le contrôle prévu est au-delà du dernier cycle dans le seuil, le modèle place un contrôle spécial à ce dernier cycle. Le cycle programmé suivant ne bouge pas. Si aucun cycle supplémentaire n’est calculé, le scénario s’arrête. Cette règle est fictive, pas une échéance recommandée.</p>':'<p>Cycles de contrôle identiques pour les deux scénarios : ce mode isole l’effet de la majoration sur la pente et le recalage. Un contrôle simulé peut se situer après le franchissement.</p>')+
 '<div class="summary">'+info('Pente brute',stats(zero))+info('Pente majorée',stats(chosen))+'</div>'+legend+
 graph(lines,'Numéro absolu de cycle','Épaisseur (mm)',{threshold:q.min,visits})+
 [zero,chosen].filter(r=>r?.stop).map(r=>'<p class="error">'+(r.k?'Pente majorée':'Pente brute')+' · cycle '+r.end+' : '+esc(r.stop)+'</p>').join('')+
 (events.length?table(cols,events.sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0]))):'<p>Aucun contrôle simulé sur cet horizon.</p>');
 if(events.length)buttons(out,[cols,...events],'surveillance');footprint(out);
}
function sensitivity(m,mrows,simulation){
 const out=$('sensitivity-out'), pane=$('heat');
 if(m){const key=$('sparam').value, vs={u:[0,.25,.5,.75,1,1.25,1.5,2].map(x=>x*(m.u||.05)),k:[0,1,2]}[key];
 if(!vs.includes(m[key]))vs.push(m[key]);vs.sort((a,b)=>a-b);
 const vals=vs.map(v=>{const q=model(mrows,{...m,[key]:v});return [v,q.e0,q.vc,summary(q,limit(q))]});
 const cols=[key==='u'?'u (mm)':'k','E₀ (mm)','Vitesse retenue (mm/cycle)','Dernier cycle'];
 out.innerHTML=table(cols,vals);buttons(out,[cols,...vals],'sensibilite');
 }else out.innerHTML='<p>Ajouter deux relevés valides pour analyser les données mesurées.</p>';
 if(Object.keys(simulation.errors).length){pane.innerHTML='<p>Vérifier les paramètres de simulation.</p>';return}
 const {q,z}=simulation, [ul,uh,xl,xh]=['ulo','uhi','xlo','xhi'].map(k=>number(sim[k]));
 if(![ul,uh,xl,xh].every(Number.isFinite)||ul<0||uh<ul||!Number.isSafeInteger(xl)||!Number.isSafeInteger(xh)||xl<1||xh<xl){pane.innerHTML='<p class="error">Vérifier les bornes : u est positif ou nul ; X est entier ≥ 1.</p>';return}
 const xx=[...new Set(Array.from({length:Math.min(14,xh-xl+1)},(_,i)=>Math.round(xl+(xh-xl)*i/Math.max(1,Math.min(14,xh-xl+1)-1))))], uu=ul===uh?[ul]:Array.from({length:9},(_,i)=>ul+(uh-ul)*i/8);
 const cell=(u,x)=>{const a=simulateCell(q,z,u,x,q.k),b=simulateCell(q,z,u,x,0),l=limit(a),r=limit(b);
 const code=t=>t.state==='finite'?String(z.c+t.last):{below:'Sous le seuil',flat:'Non franchi',range:'Hors précision'}[t.state];
 const margin=l.last===null?null:project(a,l.last).margin;
 const tip='u '+fmt(u)+' mm · X '+x+' · vraie '+fmt(z.v)+' · ku/X '+fmt(q.k*u/x)+' mm/cycle · estimée '+fmt(a.vc)+' mm/cycle · dernier k='+q.k+' : '+code(l)+' ; k=0 : '+code(r)+' · marge '+fmt(margin)+' mm';
 return {code:code(l)+' / '+code(r),tip,level:l.last===null?null:Math.min(1,Math.log1p(l.last)/Math.log(32)),style:l.state==='below'?'bad':l.state==='finite'?'good':'neutral'};};
 const h=['u en mm / X',...xx], values=uu.map(u=>[u,...xx.map(x=>cell(u,x).code)]);
 pane.innerHTML='<p>Deux relevés fictifs sans erreur injectée. Chaque case indique le dernier cycle estimé avec k='+q.k+' / avec k=0.</p><div class="scroll" tabindex="0" role="region" aria-label="Carte de chaleur"><table class="heat"><thead><tr>'+h.map(j=>'<th scope="col">'+esc(j)+'</th>').join('')+'</tr></thead><tbody>'+uu.map(u=>'<tr><th scope="row">'+fmt(u)+'</th>'+xx.map(x=>{const c=cell(u,x);return '<td class="'+c.style+'"'+(c.level===null?'':' style="background:hsl(158 35% '+(94-26*c.level)+'%)"')+'><button data-tip="'+esc(c.tip)+'" title="'+esc(c.tip)+'">'+esc(c.code)+'</button></td>'}).join('')+'</tr>').join('')+'</tbody></table></div><p class="chart-caption">Sélectionner une case pour les taux et la marge.</p>';
 buttons(pane,[h,...values],'simulation');footprint(pane);
}
function update(){
 const {errors,m,q}=validate(rows,p), work=mainStudy();
 const h=number(surv.horizon), c=work.m.at(-1).c, errs=work.errors;
 const checkErrors={...errs};
 if(!Number.isSafeInteger(h)||h<1||h>200||!Number.isSafeInteger(c+h))checkErrors.horizon='Horizon entier compris entre 1 et 200 cycles.';
 const simulation={errors:checkErrors,q,z:{...surv,horizon:h,c,e:truthAt(work.q,work.m[0],c),v:annualToShort(work.q.annual,work.q.hours)}};
 for(const [k,msg] of Object.entries(errs)){const node=$('visit-error-'+k);if(node)node.textContent=msg}
 visitRows.forEach((_,i)=>['c','u','e'].forEach(k=>{const key=k+i;$('visit-error-'+key).textContent=errs[key]||'';$('visit-'+key).setAttribute('aria-invalid',Boolean(errs[key]))}));
 $('study-error').textContent=errs.order||'';
 for(const [kind,defs] of [['study',studyDefs],['equip',equipmentDefs]])for(const [k] of defs){
  const node=$(kind+'-'+k),err=$('err-'+node.id);err.textContent=errs[k]||'';node.setAttribute('aria-invalid',Boolean(errs[k]));node.setAttribute('aria-describedby',err.id);
 }
 for(const [data,kind,errs] of [[p,'p',errors],[surv,'v',simulation.errors]])for(const k of Object.keys(data)){const el=$('err-'+kind+'-'+k);if(el){el.textContent=errs[k]||'';const input=$(kind+'-'+k),help=$('help-'+kind+'-'+k);input.setAttribute('aria-invalid',Boolean(errs[k]));input.setAttribute('aria-describedby',[help?.id,el.id].filter(Boolean).join(' '))}}
 rows.forEach((_,i)=>['c','e','note'].forEach(k=>{const el=$('err-'+k+i),input=$('row-'+k+i);if(el){el.textContent=errors[k+i]||'';input.setAttribute('aria-invalid',Boolean(errors[k+i]));input.setAttribute('aria-describedby',el.id)}}));
 $('rows-error').textContent=parseError||errors.rows||'';
 $('method-note').textContent=descriptions[p.method]||'';
 $('param-summary').textContent=Object.keys(errors).length?'Le planning nécessite des relevés valides. La simulation peut se lancer sans relevé réel.':'Dernier relevé au cycle '+m.at(-1).c+' ; '+Math.max(0,q.B-m.at(-1).c)+' cycle(s) court(s) encore à venir.';
 const slots=['intervals','planning-out','compare-out','sensitivity-out','heat'];
 try{
  const M=Object.keys(errors).length?null:model(m,q);
  if(active==='history'){if(M)history(M);else $('intervals').innerHTML='<p>Résultat indisponible : corriger les paramètres ou les relevés.</p>'}
  if(active==='planning'){displayAssumptions(work);if(M)planning(M,m);else $('planning-out').innerHTML='<p>Résultat indisponible : corriger les paramètres ou les relevés.</p>'}
  if(active==='compare'){if(!Object.keys(simulation.errors).length)renderSurveillance(work.q,{...simulation.z,v:work.q.annual},work.m);else $('compare-out').innerHTML='<p>Vérifier les paramètres de simulation dans le premier onglet.</p>'}
  if(active==='sensitivity')sensitivity(M,m,simulation);
 }catch(e){slots.forEach(id=>$(id).textContent=String(e.message));}
}
function selectTab(tab){
 active=tab;
 for(const b of document.querySelectorAll('[data-tab]')){const on=b.dataset.tab===tab;$(b.dataset.tab).hidden=!on;b.setAttribute('aria-current',on?'true':'false')}
 update();
}
inputs(studyDefs,study,'study-parameters','study');inputs(equipmentDefs,study,'equipment-fields','equip');visitInputs();inputs(defs,p,'fields','p');inputs(surveillanceDefs,surv,'survfields','v');inputs(sims,sim,'simfields','s');editRows();selectTab('params');
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>selectTab(b.dataset.tab);
$('sparam').oninput=update;
$('sample').onclick=()=>{
 Object.assign(study,init([...studyDefs,...equipmentDefs]));visitRows=baseVisits();
 inputs(studyDefs,study,'study-parameters','study');inputs(equipmentDefs,study,'equipment-fields','equip');visitInputs();
 sample();autoFill();
};
$('generate').onclick=autoFill;
$('show-hypotheses').onclick=()=>{selectTab('planning');document.querySelector('[data-tab="planning"]').focus()};
$('add').onclick=()=>{rows.push({c:'',e:'',note:''});editRows();update();$('row-c'+(rows.length-1)).focus()};
$('propose').onclick=()=>{propose(true);update()};
$('paste-open').onclick=()=>{$('paste-area').hidden=false;$('paste-text').focus()};
$('cancel-paste').onclick=()=>{$('paste-area').hidden=true;$('paste-open').focus()};
$('import').onclick=()=>paste($('paste-text').value);
$('rows').addEventListener('paste',e=>{const text=e.clipboardData?.getData('text/plain');if(text&&/[\n\t;]/.test(text)){e.preventDefault();$('paste-text').value=text;$('paste-area').hidden=false;$('paste-text').focus()}});
