import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=new URL('../public/cinemep2/',import.meta.url);
const read=name=>readFile(new URL(name,dir),'utf8');

export async function makeCinemep2Html(){
 const [html,css,engine,app]=await Promise.all(['index.html','style.css','engine.mjs','app.mjs'].map(read));
 const plain=engine.replace(/^export /gm,'')+app.replace(/^import [^\n]*\n/,'');
 return html.replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+css+'</style>')
 .replace('<script type="module" src="app.mjs"></script>',()=>'<script id="cinemep2-app" type="module">'+plain.replace(/<\/script/gi,'<\\/script')+'</script>');
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const html=await makeCinemep2Html();
 if(process.argv[2])await writeFile(process.argv[2],html);else process.stdout.write(html);
}
