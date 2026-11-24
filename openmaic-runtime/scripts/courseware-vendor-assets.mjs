import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const registry=JSON.parse(readFileSync(new URL('../../backend/content/courseware_vendor_assets.v1.json',import.meta.url),'utf8'));
const script=/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;

/** Only the dependency-discovery view omits exact registered vendor bytes.
 * Callers must archive and authenticate the unchanged original document.
 */
export function withoutRegisteredVendorBodies(text,known=registry){
  if(typeof text!=='string'||!text.includes('data-mira-vendor'))return text;
  const entries=new Map(known.items.map(item=>[item.id,item]));
  return text.replace(script,(whole,attributes,body)=>{
    if(!/\bdata-mira-vendor\s*=/i.test(attributes))return whole;
    const pattern=/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    const pairs=[...attributes.matchAll(pattern)].map(match=>[match[1].toLowerCase(),match[2]??match[3]]);
    const values=new Map(pairs);
    const entry=entries.get(values.get('data-mira-vendor'));
    if(attributes.replace(pattern,'').trim()||pairs.length!==2||values.size!==2
      ||!values.has('data-sha256')||!entry||values.get('data-sha256')!==entry.sha256
      ||Buffer.byteLength(body)!==entry.byteSize
      ||createHash('sha256').update(body).digest('hex')!==entry.sha256)throw Error('vendor_script_invalid');
    return whole.slice(0,whole.indexOf('>')+1)+whole.slice(whole.lastIndexOf('</'));
  });
}
