import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {failurePanel,verifyRow} from '../dist/evidence.js';
const runner=Function(readFileSync('android-bridge/app/src/main/assets/scenario-skill.js','utf8')+';return run')();
async function exercise(nodes,label='25,1 km'){
 const taps=[];
 const plan=[{step:'When Pokaż wariant',actions:[{op:'tap',label:'Pokaż wariant'}]},{step:'Then '+label,actions:[{op:'visible',label}]}];
 const [row]=await runner(['Scenario: Test\n'+plan.map(p=>p.step).join('\n')],async(op,arg)=>{
  if(op==='tap')taps.push(arg);
  return op==='inspect'?nodes:true;
 },[plan]);
 return {row,taps};
}
const control={text:'Pokaż wariant · 27,1 km',clickable:true};
test('unique variant and complete value within a metric line',async()=>{
 const {row,taps}=await exercise([control,{text:'25,1 km  ·  6 godz. 17 min'}]);
 assert.deepEqual(taps,[control.text]);assert.equal(row.result,'Pass');
});
test('a different number and an alternate route button cannot satisfy the expected distance',async()=>{
 const {row}=await exercise([control,{text:'127,1 km · 2 h'}],'27,1 km');
 assert.equal(row.result,'Fail');
 const html=failurePanel([verifyRow(row,null,false,{},false)]);
 assert.match(html,/Then 27,1 km/);assert.match(html,/Missing: 27,1 km/);assert.match(html,/127,1 km/);
});
test('ambiguous controls result in no tap',async()=>{
 const {row,taps}=await exercise([control,control]);
 assert.equal(taps.length,0);assert.match(row.note,/Ambiguous control/);
});
test('escape diagnostic fields and do not invent failed steps',()=>{
 const html=failurePanel([{result:'Fail',note:'<script>bad()</script>'}]);
 assert.ok(html.includes('Step not recorded'));assert.ok(!html.includes('<script>'));
 assert.equal(failurePanel([{result:'Pass'}]),'');
});
