import {mkdir,cp,readFile,writeFile,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {makeCinemep2Html} from './cinemep2-offline.mjs';
const config=JSON.parse(await readFile('portal.config.json','utf8'));
const endpoint=new URL(config.apiBase);
if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.pathname!=='/'||endpoint.search||endpoint.hash)throw Error('L’API de production doit être une origine HTTPS.');
// A clean build cannot retain an old catalogue or deployment artefact.
await rm('dist',{recursive:true,force:true});
await mkdir('dist',{recursive:true});
await cp('public','dist',{recursive:true,filter:source=>!['catalog-ui.mjs','catalog.mjs'].includes(source.split('/').at(-1))});
// NFC trailer. Only the assembled MP4 is served, so byte-range playback works.
{
  const parts = await Promise.all(Array.from({length: 20}, (_, i) =>
    readFile('media/journee-cyber/papaye-v3.part' + String(i).padStart(2, '0'))
  ));
  const film = Buffer.concat(parts);
  if (createHash('sha256').update(film).digest('hex') !== '1e7e4dc0feb8e20135ad2cf2a226ba1a8826f3335fe49ce375345e486d10edbd') {
    throw Error('La bande-annonce NFC est incomplète.');
  }
  await writeFile('dist/journee-cyber/papaye-v3.mp4', film);
}
// Serve one atomic snapshot: cached modules from an earlier release cannot mix with new HTML.
await writeFile('dist/cinemep2/index.html',await makeCinemep2Html());
// Keep previously shared downloads and assets available at their original addresses.
await cp('public/pap','dist/dmp',{recursive:true,filter:source=>source!=='public/pap/index.html'});
await writeFile('dist/portal.config.json',JSON.stringify({apiBase:endpoint.origin})+'\n');
await writeFile('dist/.nojekyll','');
console.log('Papaye Labs : tableau de bord authentifié et applications autonomes.');
