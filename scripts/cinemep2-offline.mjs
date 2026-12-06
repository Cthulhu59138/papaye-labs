import {readFile,writeFile} from 'node:fs/promises';
const dir=new URL('../public/cinemep2/',import.meta.url);
const read=name=>readFile(new URL(name,dir),'utf8');
const [html,css,engine,app]=await Promise.all(['index.html','style.css','engine.mjs','app.mjs'].map(read));
const safe=s=>s.replace(/<\/script/gi,'<\\/script');
const plain=engine.replace(/^export /gm,'')+app.replace(/^import [^\n]*\n/,'');
const offline=html.replace('<link rel="stylesheet" href="style.css">','<style>'+css+'</style>').replace('<script type="module" src="app.mjs"></script>','<script type="module">'+safe(plain)+'</script>');
if(process.argv[2])await writeFile(process.argv[2],offline);else process.stdout.write(offline);
