import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(new URL('../../../../student-web/package.json',import.meta.url));
const sharp=require('sharp');
const assets=fileURLToPath(new URL('../assets/',import.meta.url));
const icons={};
for(const key of ['one-potted-plant','one-scissors']) icons[key]='data:image/png;base64,'+(await sharp(assets+key+'.png').png().toBuffer()).toString('base64');
const object=(kind,x,y,w,h)=>`<image data-kind="${kind}" x="${x}" y="${y}" width="${w}" height="${h}" href="${icons[kind]}"/>`;
const text=(s,x,y)=>`<text x="${x}" y="${y}" text-anchor="middle" font-family="sans-serif" font-size="40" font-weight="700" fill="#284c3c">${s}</text>`;
const plants=(count,x,columns)=>Array.from({length:count},(_,i)=>object('one-potted-plant',x+i%columns*60,75+Math.floor(i/columns)*83,53,82)).join('');
// Every required object is present. Neither a missing-object outline nor a
// capacity-matched row encodes the answer: the two beds contain actual plants.
export const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="700" height="340"><rect width="700" height="340" fill="#fff2d5"/>
<path d="M22 65V48H676V65" fill="none" stroke="#284c3c" stroke-width="3"/>
${text('17',350,37)}<rect x="20" y="70" width="262" height="177" rx="14" fill="#dce2ba"/>
<rect x="339" y="70" width="337" height="177" rx="14" fill="#e9d7b5"/>
${plants(8,31,4)}${plants(9,354,5)}${text('8',151,289)}
${Array.from({length:4},(_,i)=>object('one-scissors',351+i*66,254,52,78)).join('')}</svg>`;
if(process.argv.includes('--svg')) process.stdout.write(svg);
else await sharp(Buffer.from(svg)).png().toFile(assets+'q-plants-stem.png');
