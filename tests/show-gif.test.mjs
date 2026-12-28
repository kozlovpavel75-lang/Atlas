import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gifStream} from '../src/core/show.mjs';
test('GIF89a, two timed frames, repeat extension and terminator',()=>{
 const g=gifStream(80,40);
 for(const level of [0,255])g.add(new Uint8Array(80*40*4).fill(level),2);
 const buf=Buffer.from(g.finish());
 assert.equal(buf.toString('ascii',0,6),'GIF89a');assert.ok(buf.includes('NETSCAPE2.0'));
 assert.equal(buf.at(-1),59);assert.equal(buf.readUInt16LE(6),80);assert.equal(buf.readUInt16LE(8),40);
});
