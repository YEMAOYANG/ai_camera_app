import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { sameNumericResetVisual, type NumericResetCapture } from '@/lib/server/mira-formal-reset-visual';

async function capture(changes: Array<[number, number, number]> = [], width=712): Promise<NumericResetCapture> {
  const height=150, bytes=Buffer.alloc(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const color=y===37?[129,177,239,255]:y>37&&y<100?[26,115,232,255]:[250,252,255,255];
    color.forEach((v,c)=>{bytes[(y*width+x)*4+c]=v;});
  }
  for(const [pixel,channel,delta] of changes) bytes[pixel*4+channel]+=delta;
  return {png:await sharp(bytes,{raw:{width,height,channels:4}}).png().toBuffer(),
    svg:'<svg viewBox="0 0 4 120"><rect width="1" height="50"/></svg>',
    rect:{x:461,y:190,width,height},feedback:'1÷4=0.25，也就是25%。',
    numeric:{numerator:1,denominator:4,decimal:0.25,percent:25,diagramRatio:0.25}};
}
describe('independent numeric reset raster comparison',()=>{
  it('accepts the observed twenty top-edge pixels with one RGB level difference',async()=>{
    const baseline=await capture(), reset=await capture(Array.from({length:20},(_,i)=>[37*712+i+3,0,1]));
    expect(baseline.png.equals(reset.png)).toBe(false);
    expect(await sameNumericResetVisual(baseline,reset)).toBe(true);
  });
  it.each(['svg','feedback','numeric','rect'] as const)('rejects changed %s even with only edge noise',async key=>{
    const a=await capture(),b=await capture([[37*712+3,0,1]]);
    if(key==='svg')b.svg='<svg viewBox="0 0 5 120"/>';
    if(key==='feedback')b.feedback='40%';
    if(key==='numeric')b.numeric={numerator:2,denominator:5};
    if(key==='rect')b.rect={...b.rect,x:462};
    expect(await sameNumericResetVisual(a,b)).toBe(false);
  });
  it('rejects one large pixel change, alpha changes and flat-area noise',async()=>{
    for(const change of [[37*712+3,0,2],[37*712+3,3,-1],[10*712+20,0,1]] as Array<[number,number,number]>)
      expect(await sameNumericResetVisual(await capture(),await capture([change]))).toBe(false);
  });
  it('rejects the relative and absolute pixel budgets independently',async()=>{
    expect(await sameNumericResetVisual(await capture(),await capture(Array.from({length:54},(_,i)=>[37*712+i,0,1])))).toBe(false);
    expect(await sameNumericResetVisual(await capture([],2000),await capture(Array.from({length:65},(_,i)=>[37*2000+i,0,1]),2000))).toBe(false);
  });
  it('rejects a changed image size and invalid image bytes',async()=>{
    const a=await capture(),b=await capture([],711);b.rect=a.rect;
    expect(await sameNumericResetVisual(a,b)).toBe(false);
    expect(await sameNumericResetVisual(a,{...a,png:Buffer.from('not a png')})).toBe(false);
  });
});
