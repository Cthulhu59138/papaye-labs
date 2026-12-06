import {number,validateStudy,generateReadings,compareAssumptions,annualToShort,simulation,weightedLimit,monthlySurveillance,wholeCycleTicks,durationSensitivity} from './engine.mjs';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=6)=>n===null||!Number.isFinite(n)?'Non défini':n!==0&&Math.abs(n)<10**(-d)?n.toExponential(3).replace('.',','):n.toLocaleString('fr-FR',{maximumFractionDigits:d});
const palette={measured:'#70428e',truth:'#246a51',zero:'#2165a4',chosen:'#a84821'};
const studyDefs=[['annual','Cinétique vraie de dégradation (mm/an)','0,3'],['hours','Durée du cycle court (h)','8000'],['ratio','Ratio cycle long / cycle court','16/12'],['B','Bascule : dernier cycle court','5']];
const equipmentDefs=[['initial','Épaisseur initiale (mm)','10'],['min','Épaisseur de calcul (mm)','6'],['shortGap','Périodicité en cycles courts','4'],['longGap','Périodicité en cycles longs','3']];
const surveillanceDefs=[['horizon','Horizon de secours (cycles après N)','12'],['noise','Erreur des relevés fictifs','zero',{zero:'Aucune erreur simulée',alt:'±u : alternance par cycle pair/impair',high:'Toujours +u',low:'Toujours −u'}],['mode','Calendrier de simulation','auto',{auto:'Programmés + spéciaux simulés',fixed:'Programmés uniquement (mêmes dates)'}]];
const sims=[['ulo','u minimal (mm)','0'],['uhi','u maximal (mm)','0,25'],['xlo','X minimal','1'],['xhi','X maximal','12']];
const init=d=>Object.fromEntries(d.map(([k,,v])=>[k,v]));
const sim=init(sims),surv=init(surveillanceDefs);
const study=init([...studyDefs,...equipmentDefs]);
const baseVisits=()=>[{c:'0',u:'0,05',e:''},{c:'3',u:'0,05',e:''},{c:'6',u:'0,05',e:''}];
let visitRows=baseVisits();
let active='params', exportScope='planning';
const parameterHelp={
 horizon:'Utilisé seulement si la référence n’atteint pas le seuil dans une plage calculable.',
 annual:'Cette valeur pilote la génération et la courbe vraie simulée. Elle ne modifie pas les épaisseurs saisies et n’entre pas dans les quatre estimations calculées sur les mesures.'
};
function inputs(defs,s,target,kind){
 $(target).innerHTML=defs.map(([k,label,,opts])=>{
 const id=kind+'-'+k;
 const control=opts?'<select id="'+id+'">'+Object.entries(opts).map(([v,n])=>'<option value="'+esc(v)+'"'+(String(s[k])===v?' selected':'')+'>'+esc(n)+'</option>').join('')+'</select>':'<input id="'+id+'" inputmode="decimal" value="'+esc(s[k])+'">';

 const help=Object.hasOwn(parameterHelp,k)?'<small class="param-help" id="help-'+id+'">'+esc(parameterHelp[k])+'</small>':'';
 return '<label for="'+id+'">'+label+control+help+'<small class="error" id="err-'+id+'"></small></label>';
 }).join('');
 for(const [k] of defs){
 const e=$(kind+'-'+k);
 e.addEventListener('input',()=>{s[k]=e.value;update()});

 }
}
const table=(cols,values,cls='')=>'<div class="scroll" tabindex="0" role="region" aria-label="Tableau défilant"><table class="'+cls+'"><thead><tr>'+cols.map(c=>'<th scope="col">'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+values.map(r=>'<tr>'+r.map(x=>'<td>'+esc(typeof x==='number'?fmt(x):x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const info=(title,value)=>'<div>'+esc(title)+'<strong>'+esc(value)+'</strong></div>';
function graph(data,xLabel,yLabel,{threshold=null,mark=null,zones=false,visits=[],axes=null,transition=null,simulationStart=null,end=null,maxPoints=false,wholeCycles=false}={}){
 const D=data.filter(x=>x.pts.some(p=>Number.isFinite(p.y))).sort((a,b)=>Number(Boolean(a.measured))-Number(Boolean(b.measured)));
 if(!D.length)return '<p>Aucune valeur définie pour les séries affichées.</p>';
 const P=D.flatMap(x=>x.pts.filter(p=>Number.isFinite(p.y))), X=P.map(p=>p.x), Y=P.map(p=>p.y);
 let x0=axes?.x0??Math.min(...X), x1=axes?.x1??Math.max(...X), y0=axes?.y0??Math.min(...Y,threshold??Infinity), y1=axes?.y1??Math.max(...Y,threshold??-Infinity);
 if(wholeCycles)x1=Math.ceil(x1);
 if(x0===x1)x1=x0+1;
 const pad=(y1-y0)*.1||Math.max(Math.abs(y0)*.08,.025);y0-=pad;y1+=pad;
 const xx=v=>72+((v-x0)/(x1-x0))*641, yy=v=>265-((v-y0)/(y1-y0))*228;
 const path=x=>x.pts.reduce((a,p,i)=>a+(Number.isFinite(p.y)?((i&&Number.isFinite(x.pts[i-1].y)?' L':' M')+xx(p.x)+' '+yy(p.y)):''),'');
 const tr=(y,label,color)=>'<line x1="72" y1="'+yy(y)+'" x2="713" y2="'+yy(y)+'" stroke="'+color+'" stroke-dasharray="6 4"/><text x="78" y="'+(yy(y)-7)+'">'+esc(label)+'</text>';
 let inner='';
 if(end!==null&&end<x1)inner+='<rect x="'+xx(end)+'" y="37" width="'+(xx(x1)-xx(end))+'" height="228" fill="#f0f3f2"><title>Fin de la simulation pour ce scénario</title></rect>';
 if(zones){const split=Math.min(265,Math.max(37,yy(0)));inner+='<rect x="72" y="37" width="641" height="'+(split-37)+'" fill="#fae8d8"/><rect x="72" y="'+split+'" width="641" height="'+(265-split)+'" fill="#e1eff8"/>'}
 inner+=Array.from({length:5},(_,i)=>{const y=y0+(y1-y0)*i/4;return '<line x1="72" y1="'+yy(y)+'" x2="713" y2="'+yy(y)+'" stroke="#99b5ae" opacity=".34"/><text x="65" text-anchor="end" y="'+(yy(y)+4)+'">'+esc(fmt(y,3))+'</text>'}).join('');
 const ticks=wholeCycles?wholeCycleTicks(x0,x1):Array.from({length:5},(_,i)=>x0+(x1-x0)*i/4);
 inner+=ticks.map(x=>'<text class="x-tick" x="'+xx(x)+'" text-anchor="middle" y="286">'+esc(fmt(x,wholeCycles?0:2))+'</text>').join('');
 if(threshold!==null)inner+=tr(threshold,zones?'0':'Seuil','#754527');
 if(mark!==null&&mark>=x0&&mark<=x1)inner+='<line x1="'+xx(mark)+'" y1="37" x2="'+xx(mark)+'" y2="265" stroke="#602974" stroke-dasharray="4 4"/><text x="'+Math.min(626,Math.max(88,xx(mark)+5))+'" y="30">Dernier cycle : '+esc(fmt(mark,0))+'</text>';
 if(simulationStart!==null)inner+='<line class="simulation-start" data-start="'+simulationStart+'" x1="'+xx(simulationStart)+'" x2="'+xx(simulationStart)+'" y1="37" y2="265" stroke="#286763" stroke-width="1.5" stroke-dasharray="6 4"/><text x="'+Math.min(600,xx(simulationStart)+7)+'" y="35" class="phase-label">N · début de simulation</text>';
 if(transition!==null)inner+='<line class="month-transition" data-month="'+transition+'" x1="'+xx(transition)+'" x2="'+xx(transition)+'" y1="37" y2="265" stroke="#602974" stroke-width="2" stroke-dasharray="4 4"/><text x="'+Math.min(615,xx(transition)+7)+'" y="53" class="phase-label">Bascule · '+fmt(transition,0)+' mois</text>';
 inner+=visits.map(v=>'<line x1="'+xx(v.x??v.c)+'" x2="'+xx(v.x??v.c)+'" y1="37" y2="265" stroke="'+v.color+'" opacity=".65" stroke-dasharray="'+(v.type==='Spécial'?'2 3':'8 5')+'"><title>'+esc(v.type+' · cycle '+v.c+(v.x===undefined?'':' · mois '+v.x))+'</title></line>').join('');
 inner+=D.map(d=>'<path d="'+path(d)+'" fill="none" stroke="'+d.color+'" stroke-width="'+(d.measured?3.5:2)+'" '+(d.dash?'stroke-dasharray="7 5"':'')+' />'+d.pts.filter(p=>Number.isFinite(p.y)).filter((pt,i)=>!maxPoints||i===0||i===d.pts.length-1||pt.control).map(pt=>'<circle class="plot-point'+(d.measured?' measured-point':'')+(pt.threshold?' threshold-point':'')+'" tabindex="0" role="img" aria-label="'+esc(pt.label)+'" data-tip="'+esc(pt.label)+'" cx="'+xx(pt.x)+'" cy="'+yy(pt.y)+'" r="'+(pt.threshold?5.5:d.measured?4.8:3)+'" fill="'+d.color+'"><title>'+esc(pt.label)+'</title></circle>').join('')).join('');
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
const compareReady=errors=>!['B','min','order','c0','c1','c2','u0','u1','u2','e0','e1','e2'].some(k=>errors[k]);
function displayAssumptions({errors,q,m}){
 const out=$('hypotheses-out');
 if(!compareReady(errors)){out.innerHTML='<p>Renseigner les trois visites et l’épaisseur de calcul dans Paramètres.</p>';return}
 const scenarios=compareAssumptions(q,m), start=scenarios[0].e0;
 const columns=['Majoration de la pente','Cycle long','Historique','Récente','Retenue','Dimensionnante','Cycles calculés depuis N'];
 const values=scenarios.map(r=>[r.corrected?'Oui':'Non',r.months+' mois ('+r.months+'/12)',r.historical,r.recent,r.vc,r.governs,
 {below:'0 · sous le seuil',flat:'Pas de durée finie calculable',range:'Hors plage numérique',finite:r.result.last}[r.result.state]]);
 const render=(x)=>esc(typeof x==='number'?fmt(x):x);
 out.innerHTML='<p>Trois vitesses en <strong>mm par cycle court équivalent</strong>. Départ commun : e<sub>N</sub> − u<sub>N</sub> = <strong>'+fmt(start)+' mm</strong>. Marge au seuil : '+fmt(start-q.min)+' mm.</p>'+
 '<div class="scroll" tabindex="0" role="region" aria-label="Comparaison des quatre hypothèses"><table><thead><tr>'+columns.map(c=>'<th scope="col">'+c+'</th>').join('')+'</tr></thead><tbody>'+
 values.map((v,i)=>'<tr>'+v.map((x,j)=>'<td>'+((j===2&&scenarios[i].historical>=scenarios[i].recent)||(j===3&&scenarios[i].recent>=scenarios[i].historical)?'<strong class="governing">'+render(x)+'</strong>':render(x))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+
 '<p class="muted">La pente divise la perte mesurée par le nombre de cycles courts équivalents entre les visites (1 par cycle court, ratio par cycle long). Avec majoration, on ajoute les incertitudes des deux relevés à la perte. Un cycle long plus long augmente le dénominateur, sans changer les mesures. Les cycles calculés sont entiers, sans recalage intermédiaire. Une pente nulle ou négative ne permet pas de déduire une durée finie et doit être interprétée. Les périodicités n’interviennent que dans la surveillance simulée.</p>';
 buttons(out,[columns,...values],'hypotheses');
}
function finishSummary(result,x,unit,horizon){
 const at=unit==='mois'?fmt(x,2)+' mois après N (cycle '+fmt(result.end,2)+')':'cycle '+fmt(x,2);
 return result.state==='reached'?'Épaisseur de calcul atteinte : '+at+' pour la référence simulée.':
 result.state==='below'?'Référence déjà sous l’épaisseur de calcul à la visite N.':
 (result.state==='flat'?'Cinétique vraie nulle : le seuil n’est pas atteint.':'Échéance du seuil hors plage numérique.')+' Horizon de secours : '+horizon+' cycles.';
}
function rateSummary(runs,ratio){
 const units=['Hypothèse','mm / cycle court équivalent','mm / cycle long'];
 return '<p>À la visite N · ratio '+esc(ratio)+' :</p>'+table(units,runs.map(r=>[r.corrected?'Pente majorée':'Pente brute',r.startRate,r.longRate]));
}
const visitNames=['Visite initiale','Visite N−1','Visite N'];
const graphLegend='<div class="legend"><b style="--color:'+palette.measured+'">Relevés bruts saisis</b><b style="--color:'+palette.truth+'">Référence simulée</b><b style="--color:'+palette.zero+'">Projection · pente brute</b><b style="--color:'+palette.chosen+'">Projection · pente majorée</b></div>';
function measuredSeries(m,xAt,months=false){
 return {name:'Relevés bruts saisis',measured:true,color:palette.measured,pts:m.map((v,i)=>({
  x:xAt(v.c),y:v.e,control:true,label:visitNames[i]+' · relevé brut saisi · cycle '+v.c+(months?' · mois '+xAt(v.c):'')+' · '+fmt(v.e)+' mm (u = '+fmt(v.u)+' mm)'
 }))};
}
function anchorSummary(n){
 return '<p>À la visite N : <strong>'+fmt(n.e)+' mm</strong> mesurés (départ de la référence simulée) ; <strong>'+fmt(n.e-n.u)+' mm</strong> pour les projections, après retrait de l’incertitude.</p>';
}
function renderSurveillance(q,z,m){
 const out=$('compare-out'), result=simulation(q,m,z), [zero,chosen]=result.runs;
 const anchor=m.at(-1), lines=[measuredSeries(m,c=>c),{name:'Référence simulée',color:palette.truth,pts:result.truth.map(({c,e,threshold})=>({x:c,y:e,threshold,label:(threshold?'Épaisseur de calcul atteinte':'Référence simulée')+' · cycle '+fmt(c,3)+' · '+fmt(e)+' mm'}))}];
 const visits=[], events=[];
 for(const [rep,color,dash] of [[zero,palette.zero,true],[chosen,palette.chosen,false]]){
  if(!rep)continue;
  const name=rep.k?'Pente majorée':'Pente brute';
  // Deux points au même cycle matérialisent la différence avant/après contrôle.
  lines.push({name,color,dash,pts:rep.segments.flatMap((seg,i)=>seg.map((v,j)=>({x:v.c,y:v.e,label:name+' · cycle '+v.c+' · '+fmt(v.e)+' mm'+(j===0&&i!==0?' après contrôle':j===seg.length-1&&i<rep.segments.length-1?' avant contrôle':'')})))});
  rep.events.forEach(e=>{visits.push({...e,color});events.push([name,e.c,e.type,e.c<=q.B?'Court':'Long',e.trueE,e.e,e.beforeE,e.afterE,e.jump,e.before,e.after,e.last??'Non calculé'])});
 }
 const cols=['Scénario','Cycle','Contrôle','Type de cycle','Référence simulée (mm)','Relevé fictif mm','Avant mm','Après = relevé − u (mm)','Recalage mm','Pente avant (mm/cycle court équiv.)','Pente après (mm/cycle court équiv.)','Dernier cycle dans le seuil'];
 const stats=(r)=>r.events.filter(e=>e.type==='Programmé').length+' programmés, '+r.events.filter(e=>e.type==='Spécial').length+' spéciaux';
 out.innerHTML='<p><strong>'+fmt(z.v)+' mm/an</strong> de perte pour la référence simulée. Les trois visites alimentent l’estimation des pentes. Les relevés futurs utilisent l’incertitude de N et le ratio libre. La périodicité du prochain contrôle est celle des cycles courts si leur cadence place le contrôle au plus tard à la bascule ; sinon, celle des cycles longs, sans programmer avant le premier cycle long.</p>'+
 (z.mode==='auto'?'<p>Si le contrôle prévu est au-delà du dernier cycle dans le seuil, le modèle place un contrôle spécial à ce dernier cycle. Le cycle programmé suivant ne bouge pas. Si aucun cycle supplémentaire n’est calculé, le scénario s’arrête. Cette règle est fictive, pas une échéance recommandée.</p>':'<p>Cycles de contrôle identiques pour les deux scénarios : ce mode isole l’effet de la majoration sur la pente et le recalage. Un contrôle simulé peut se situer après le franchissement.</p>')+
 '<div class="summary">'+info('Pente brute',stats(zero))+info('Pente majorée',stats(chosen))+'</div>'+anchorSummary(anchor)+rateSummary(result.runs,fmt(q.ratio,6))+'<p><strong>'+esc(finishSummary(result,result.end,'cycle',z.horizon))+'</strong></p>'+graphLegend+
 graph(lines,'Numéro absolu de cycle','Épaisseur (mm)',{threshold:q.min,visits,simulationStart:anchor.c,wholeCycles:true})+
 [zero,chosen].filter(r=>r?.stop).map(r=>'<p class="error">'+(r.k?'Pente majorée':'Pente brute')+' · cycle '+r.end+' : '+esc(r.stop)+'</p>').join('')+
 (events.length?table(cols,events.sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0]))):'<p>Aucun contrôle simulé sur cet horizon.</p>');
 if(events.length)buttons(out,[cols,...events],'surveillance');footprint(out);
}
function renderMonthly(q,z,m){
 const out=$('months-out'), scenarios=monthlySurveillance(q,m,z);
 const trend=(scenario,points,withControl)=>points.map((p,i)=>{
  const x=scenario.month(p.c), control=p.stage!==undefined;
  return {x,y:p.e,control,threshold:p.threshold,label:(p.threshold?'Épaisseur de calcul atteinte':withControl)+' · mois '+fmt(x,3)+' · cycle '+fmt(p.c,3)+' · '+fmt(p.e)+' mm'+(control?' · '+p.stage:'')};
 });
 const views=scenarios.map(sc=>{
  const lines=[measuredSeries(m,sc.month,true),{name:'Référence simulée',color:palette.truth,pts:trend(sc,sc.truth,'Référence simulée')}];
  const visits=[],rows=[],stops=[];
  for(const [run,color,dash] of [[sc.runs[0],palette.zero,true],[sc.runs[1],palette.chosen,false]]){
   const name=run.corrected?'Pente majorée':'Pente brute';
   const byCycle=new Set(run.events.map(e=>e.c));
   const points=run.segments.flatMap((seg,i)=>seg.map((v,j)=>({...v,stage:byCycle.has(v.c)?(i>0&&j===0?'Après contrôle':'Avant contrôle'):undefined})));
   lines.push({name,color,dash,pts:trend(sc,points,name)});
   run.events.forEach(e=>{visits.push({...e,x:e.month,color});rows.push([sc.longMonths,name,e.type,e.c,e.month,e.trueE,e.beforeE,e.afterE,e.before,e.after,e.beforeLong,e.afterLong]);});
   if(run.stop)stops.push(name+' · mois '+fmt(sc.month(run.end),2)+' : '+run.stop);
  }
  return {...sc,lines,visits,rows,stops};
 });
 const points=views.flatMap(v=>v.lines.flatMap(l=>l.pts.map(p=>p.y))).filter(Number.isFinite);
 const axes={x0:Math.min(...views.map(v=>v.month(m[0].c))),x1:Math.max(...views.map(v=>v.endMonths)),y0:Math.min(q.min,...points),y1:Math.max(q.min,...points)};
 const transition=views[0].basculeMonths;
 const location=m.at(-1).c>q.B?(transition===null?'Bascule avant le premier relevé.':'Bascule déjà passée à la visite N : elle est visible dans l’historique, à la fin du cycle '+q.B+'.'):transition===null?'Aucun cycle long dans l’horizon affiché.':transition===0?'Bascule à la visite N : tous les cycles suivants sont longs.':'La bascule est au mois '+transition+', à la fin du cycle '+q.B+'.';
 const headers=['Cycle long (mois)','Estimation','Surveillance','Cycle','Mois après N','Référence simulée (mm)','Avant (mm)','Après (mm)','Pente avant (mm/cycle court équiv.)','Pente après (mm/cycle court équiv.)','Pente avant (mm/cycle long)','Pente après (mm/cycle long)'];
 const allRows=views.flatMap(v=>v.rows.sort((a,b)=>a[4]-b[4]||a[1].localeCompare(b[1])));
 out.innerHTML='<p><strong>'+esc(location)+'</strong> Les axes sont identiques sur les trois graphiques. Si les trois relevés sont en cycles courts, les pentes par cycle court équivalent sont identiques au départ ; les pertes par cycle long s’obtiennent en multipliant par le ratio de chaque scénario. À cinétique vraie annuelle fixe, le seuil peut être atteint au même mois mais à des numéros de cycle différents. Les traits verticaux de couleur repèrent les contrôles : tirets pour les programmés, pointillés pour les spéciaux.</p>'+anchorSummary(m.at(-1))+graphLegend+
 views.map(v=>'<article class="month-card" data-long-months="'+v.longMonths+'"><h3>Cycle long de '+v.longMonths+' mois</h3><p><strong>'+esc(finishSummary(v,v.endMonths,'mois',z.horizon))+'</strong></p>'+rateSummary(v.runs,v.longMonths+'/12')+
 graph(v.lines,'Mois par rapport à la visite N','Épaisseur (mm)',{threshold:q.min,visits:v.visits,axes,transition:v.basculeMonths,simulationStart:0,end:v.endMonths,maxPoints:true})+
 v.stops.map(x=>'<p class="muted">'+esc(x)+'</p>').join('')+'</article>').join('')+
 (allRows.length?'<details><summary>Voir les contrôles simulés et les recalages</summary><div id="month-events">'+table(headers,allRows)+'</div></details>':'<p>Aucun contrôle simulé sur cet horizon.</p>');
 out.querySelectorAll('.month-card').forEach(footprint);
 if(allRows.length)buttons($('month-events'),[headers,...allRows],'surveillance-mois');
}
const cycleCount=t=>({below:'0 · sous le seuil',flat:'Pas de durée finie',range:'Hors plage numérique',finite:t.last}[t.state]);
function renderDurationSensitivity(work){
 const out=$('duration-out'),{errors,q,m}=work;
 if(Object.keys(errors).some(k=>!['ratio','initial','shortGap','longGap'].includes(k))){
  out.innerHTML='<p>Renseigner les trois visites, le seuil et la cinétique vraie dans Paramètres.</p>';return;
 }
 const source=$('duration-history').value;
 const {deadline,rows}=durationSensitivity(q,m,{historicalMonths:source==='measured'?null:Number(source)});
 const signed=(n,d=2)=>n===null||!Number.isFinite(n)?'Non calculé':(n>0?'+':'')+fmt(n,d);
 const labels={'non-conservatif':'Sous le seuil','penalisant':'Pénalisant','dans-le-seuil':'Dans le seuil','indetermine':'Non calculé'};
 const summary=deadline===null?'Aucun franchissement fini avec la référence simulée.':
  deadline===0?'Seuil atteint ou déjà franchi à N dans la référence simulée.':'Seuil de la référence simulée : '+fmt(deadline,2)+' mois après N.';
 const legend='<p><strong>Sous le seuil</strong> : la référence est trop mince à la dernière fin de cycle retenue. <strong>Pénalisant</strong> : la référence aurait permis au moins un cycle entier de plus. <strong>Écart au plan</strong> et <strong>écart au seuil</strong> sont deux chiffres différents.</p>';
 const head=['Hypothèse de calcul','Cycles entiers retenus','16 mois réalisés','18 mois réalisés','20 mois réalisés'];
 const cell=c=>'<td class="duration-cell '+esc(c.status)+'"><strong>'+labels[c.status]+'</strong>'+(c.margin===null?'':'<br>Marge : '+esc(signed(c.margin,4))+' mm<br>Fin : '+fmt(c.actualMonths,2)+' mois<br>Écart au plan : '+esc(signed(c.delay))+' mois'+(c.vsThreshold===null?'':'<br>Écart au seuil : '+esc(signed(c.vsThreshold))+' mois')+(c.spare>0?'<br>Cycles entiers non retenus : '+fmt(c.spare,0):c.unbounded?'<br>La référence ne franchit pas le seuil':''))+'</td>';
 out.innerHTML='<p><strong>'+esc(summary)+'</strong> La référence part du relevé brut N et suit la cinétique vraie paramétrée ; le calcul part de N minoré. '+(source==='measured'?'Les trois relevés ne changent pas.':'L’historique fictif est reconstruit avec cette durée, à partir de N et de la pente vraie, sans modifier la saisie.')+'</p>'+legend+
 '<div class="scroll" tabindex="0" role="region" aria-label="Comparaison des durées supposées et réalisées"><table class="duration-cross"><thead><tr>'+head.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+
 rows.map(r=>'<tr><th scope="row">'+r.assumed+' mois · '+(r.corrected?'majorée':'brute')+'</th><td>'+esc(cycleCount(r.result))+(r.planned===null?'':'<br>Plan : '+fmt(r.planned,2)+' mois')+'</td>'+r.cells.map(cell).join('')+'</tr>').join('')+'</tbody></table></div>'+
 '<p class="muted">En l’absence de recalage, un mélange de cycles longs de 16 à 20 mois se lit à sa durée totale : par exemple, 16 + 20 = 36 mois, comme deux cycles de 18 mois.</p>';
 const csvHead=['Cycle long supposé (mois)','Majoration','Cycles entiers','Mois prévus','Cycle long réalisé (mois)','Mois réalisés','Écart au plan (mois)','Écart au seuil fictif (mois)','Épaisseur fictive (mm)','Marge au seuil (mm)','Cycles entiers non retenus','Résultat'];
 buttons(out,[csvHead,...rows.flatMap(r=>r.cells.map(c=>[r.assumed,r.corrected?'Oui':'Non',r.cycles,r.planned,c.actual,c.actualMonths,c.delay,c.vsThreshold,c.thickness,c.margin,c.unbounded?'Référence sans franchissement':c.spare,labels[c.status]]))],'sensibilite-durees');
}

function sensitivity(work){
 renderDurationSensitivity(work);
 const out=$('sensitivity-out'), pane=$('heat'), {errors,q,m}=work,n=m.at(-1);
 if(compareReady(errors)){
  const current=n.u, scale=current||.05;
  const vals=[0,.5,1,1.5,2].map(f=>f*scale).map(u=>[u,n.e-u,...compareAssumptions(q,[...m.slice(0,-1),{...n,u}]).map(x=>cycleCount(x.result))]);
  const cols=['Incertitude à N (mm)','Départ minoré (mm)','16 mois · brute','16 mois · majorée','20 mois · brute','20 mois · majorée'];
  out.innerHTML='<p>Seule l’incertitude de N varie. Les épaisseurs brutes et les deux autres incertitudes restent inchangées. Résultats en cycles réels depuis N.</p>'+table(cols,vals);buttons(out,[cols,...vals],'sensibilite');
 }else out.innerHTML='<p>Renseigner les trois visites dans Paramètres.</p>';
 if(['annual','hours','ratio','B','min','order'].some(k=>errors[k])||errors.e2){pane.innerHTML='<p>Renseigner la simulation et la visite N dans Paramètres.</p>';return}
 const z={c:n.c,e:n.e,v:annualToShort(q.annual,q.hours)};
 if(!Number.isFinite(z.e)||z.e<=0||!Number.isFinite(z.v)){pane.innerHTML='<p>Épaisseur vraie ou cinétique hors plage dans la simulation.</p>';return}
 const [ul,uh,xl,xh]=['ulo','uhi','xlo','xhi'].map(k=>number(sim[k]));
 if(![ul,uh,xl,xh].every(Number.isFinite)||ul<0||uh<ul||!Number.isSafeInteger(xl)||!Number.isSafeInteger(xh)||xl<1||xh<xl){pane.innerHTML='<p class="error">Vérifier les bornes : u est positif ou nul ; X est entier ≥ 1.</p>';return}
 const xx=[...new Set(Array.from({length:Math.min(14,xh-xl+1)},(_,i)=>Math.round(xl+(xh-xl)*i/Math.max(1,Math.min(14,xh-xl+1)-1))))], uu=ul===uh?[ul]:Array.from({length:9},(_,i)=>ul+(uh-ul)*i/8);
 const cell=(u,x)=>{
  const raw={...q,c0:z.c,e0:z.e-u,vc:z.v}, adjusted={...raw,vc:z.v+2*u/x};
  const l=weightedLimit(adjusted), r=weightedLimit(raw);
  const tip='u '+fmt(u)+' mm · X '+x+' cycles courts équivalents · pente vraie '+fmt(z.v)+' · pente majorée '+fmt(adjusted.vc)+' mm/cycle court équivalent · cycles : '+cycleCount(l)+' / '+cycleCount(r);
  return {code:cycleCount(l)+' / '+cycleCount(r),tip,level:l.state==='finite'?Math.min(1,Math.log1p(l.last)/Math.log(32)):null,style:l.state==='below'?'bad':l.state==='finite'?'good':'neutral'};
 };
 const h=['u en mm / X',...xx], values=uu.map(u=>[u,...xx.map(x=>cell(u,x).code)]);
 pane.innerHTML='<p>Deux relevés fictifs séparés par X cycles courts équivalents, avec la même incertitude u. Chaque case donne les cycles réels après N, pente majorée / pente brute, avec le ratio libre pour les cycles futurs.</p><div class="scroll" tabindex="0" role="region" aria-label="Carte de chaleur"><table class="heat"><thead><tr>'+h.map(j=>'<th scope="col">'+esc(j)+'</th>').join('')+'</tr></thead><tbody>'+uu.map(u=>'<tr><th scope="row">'+fmt(u)+'</th>'+xx.map(x=>{const c=cell(u,x);return '<td class="'+c.style+'"'+(c.level===null?'':' style="background:hsl(158 35% '+(94-26*c.level)+'%)"')+'><button data-tip="'+esc(c.tip)+'" title="'+esc(c.tip)+'">'+esc(c.code)+'</button></td>'}).join('')+'</tr>').join('')+'</tbody></table></div><p class="chart-caption">Sélectionner une case pour les taux et le nombre de cycles.</p>';
 buttons(pane,[h,...values],'simulation');footprint(pane);
}
function update(){
 const work=mainStudy(), h=number(surv.horizon), c=work.m.at(-1).c, errs=work.errors;
 const surveillanceReady=Number.isSafeInteger(h)&&h>=1&&h<=200&&Number.isSafeInteger(c+h);
 $('err-v-horizon').textContent=surveillanceReady?'':'Horizon entier compris entre 1 et 200 cycles.';
 $('v-horizon').setAttribute('aria-invalid',!surveillanceReady);
 $('v-horizon').setAttribute('aria-describedby','help-v-horizon err-v-horizon');
 visitRows.forEach((_,i)=>['c','u','e'].forEach(k=>{const key=k+i;$('visit-error-'+key).textContent=errs[key]||'';$('visit-'+key).setAttribute('aria-invalid',Boolean(errs[key]))}));
 $('study-error').textContent=errs.order||'';
 for(const [kind,defs] of [['study',studyDefs],['equip',equipmentDefs]])for(const [k] of defs){
  const node=$(kind+'-'+k),err=$('err-'+node.id);err.textContent=errs[k]||'';node.setAttribute('aria-invalid',Boolean(errs[k]));node.setAttribute('aria-describedby',err.id);
 }
 const slots={planning:['hypotheses-out'],compare:['compare-out'],months:['months-out'],sensitivity:['duration-out','sensitivity-out','heat']};
 try{
  if(active==='planning')displayAssumptions(work);
  if(active==='compare'){
   if(!Object.keys(errs).length&&surveillanceReady)renderSurveillance(work.q,{...surv,horizon:h,c,v:work.q.annual},work.m);
   else $('compare-out').innerHTML='<p>Vérifier les trois visites et les paramètres de simulation dans le premier onglet.</p>';
  }
  if(active==='months'){
   if(!Object.keys(errs).some(k=>k!=='ratio'&&k!=='initial')&&surveillanceReady)renderMonthly(work.q,{...surv,horizon:h},work.m);
   else $('months-out').innerHTML='<p>Renseigner les trois visites et vérifier les paramètres de surveillance, ou charger l’exemple fictif.</p>';
  }
  if(active==='sensitivity')sensitivity(work);
 }catch(e){(slots[active]||[]).forEach(id=>$(id).textContent=String(e.message));}
}
function selectTab(tab){
 active=tab;
 for(const b of document.querySelectorAll('[data-tab]')){const on=b.dataset.tab===tab;$(b.dataset.tab).hidden=!on;b.setAttribute('aria-current',on?'true':'false')}
 update();
}
inputs(studyDefs,study,'study-parameters','study');inputs(equipmentDefs,study,'equipment-fields','equip');visitInputs();inputs(surveillanceDefs,surv,'survfields','v');inputs(sims,sim,'simfields','s');selectTab('params');
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>selectTab(b.dataset.tab);
function loadSample(withTransition=false){
 Object.assign(study,init([...studyDefs,...equipmentDefs]),withTransition?{B:'8'}:{});visitRows=baseVisits();
 if(withTransition){Object.assign(surv,init(surveillanceDefs),{mode:'fixed'});inputs(surveillanceDefs,surv,'survfields','v')}
 inputs(studyDefs,study,'study-parameters','study');inputs(equipmentDefs,study,'equipment-fields','equip');visitInputs();
 autoFill();
}
$('sample').onclick=()=>loadSample();
$('sample-months').onclick=()=>loadSample(true);
$('generate').onclick=autoFill;
$('show-hypotheses').onclick=()=>{selectTab('planning');document.querySelector('[data-tab="planning"]').focus()};

$('duration-history').onchange=update;
