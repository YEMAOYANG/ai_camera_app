import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const require=createRequire(new URL('../../../../student-web/package.json',import.meta.url));
const sharp=require('sharp');
const original=fileURLToPath(new URL('./tangram-diagrams.mjs',import.meta.url));
const geometry=JSON.parse(execFileSync(process.execPath,[original,'--describe'],{encoding:'utf8'}));
const colors={a:'#dba760',b:'#84a491',m:'#8fbac6'};
const stages={
  'house-wall-step':geometry.house.filter(p=>['a','b'].includes(p.id)),
  'house-roof-step':geometry.house.filter(p=>['a','b','m'].includes(p.id)),
};
if(process.argv.includes('--describe'))console.log(JSON.stringify(stages));
else for(const [name,parts] of Object.entries(stages)){
  const xs=parts.flatMap(p=>p.poly.map(v=>v[0])),ys=parts.flatMap(p=>p.poly.map(v=>v[1]));
  const scale=Math.min(570/(Math.max(...xs)-Math.min(...xs)),300/(Math.max(...ys)-Math.min(...ys)));
  const dx=335-(Math.min(...xs)+Math.max(...xs))*scale/2;
  const dy=180-(Math.min(...ys)+Math.max(...ys))*scale/2;
  const polys=parts.map(p=>`<polygon points="${p.poly.map(([x,y])=>`${dx+x*scale},${dy+y*scale}`).join(' ')}" fill="${colors[p.id]}" stroke="#3c5140" stroke-width="4" stroke-linejoin="round"/>`).join('');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="670" height="360"><rect width="670" height="360" fill="#fcf1d6"/>${polys}</svg>`;
  await sharp(Buffer.from(svg)).png().toFile(fileURLToPath(new URL('../assets/'+name+'.png',import.meta.url)));
}
