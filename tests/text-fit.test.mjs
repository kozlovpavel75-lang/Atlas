import test from 'node:test';
import assert from 'node:assert/strict';
import {wrapText,fitTextBox,boundedText,fontMeasure} from '../src/core/text-fit.mjs';
const measure=s=>[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(s)].length*10;
test('wrap preserves paragraphs and Unicode grapheme clusters',()=>{assert.deepEqual(wrapText('Київ\n\n👩‍💻а́б',20,measure),['Ки','їв','','👩‍💻а́','б']);});
test('wrap uses measured width rather than character count',()=>{const metric=s=>[...s].reduce((n,c)=>n+(c==='W'?12:4),0);assert.deepEqual(wrapText('WW ii',24,metric),['WW','ii']);});
test('autofit grows width and height and respects cap',()=>{const result=fitTextBox('abcdef ghijkl',{w:40,h:20},'rect',measure,{maxWidth:80});assert.equal(result.w,80);assert.equal(result.h,56);assert.deepEqual(result.lines,['abcdef','ghijkl']);assert.equal(result.overflow,false);});
test('diamond reserves more vertical and horizontal text space',()=>{const a=fitTextBox('abcd',{w:40,h:20},'rect',measure),b=fitTextBox('abcd',{w:40,h:20},'diamond',measure);assert.ok(b.w>a.w&&b.h>a.h);});
test('overflow is explicit and invalid width rejected',()=>{const r=fitTextBox('abcdefghijklmnop',{w:40,h:20},'rect',measure,{maxWidth:40,maxHeight:40});assert.equal(r.overflow,true);assert.throws(()=>wrapText('x',0,measure),/Invalid/);});


test('bounded text respects measured font size and uses a grapheme-safe ellipsis',()=>{
 const metric=fontMeasure(measure,28,600);
 assert.deepEqual(boundedText('abcdef',60,metric,1),{lines:['ab…'],overflow:true});
 assert.deepEqual(boundedText('👩‍💻áb',20,measure,1),{lines:['👩‍💻…'],overflow:true});
 assert.deepEqual(boundedText('abc',5,measure,1),{lines:[''],overflow:true});
});
