import test from 'node:test';
import assert from 'node:assert/strict';
import {reading} from '../dist/reading.js';
test('Gherkin keeps step order and highlights labels and Polish decimals',()=>{
 const s=reading('Scenario: Trasa\n When wybieram „Żywiec”\n Then dystans 25,1 km');
 assert.match(s,/<b>When<\/b>.*literal">„Żywiec”.*<b>Then<\/b>.*qty">25,1</);
});
test('untrusted story markup stays text, headings and lists are styled',()=>{
 const s=reading('# Test\n- **Start** <img onerror=x>','story');
 assert.match(s,/read-title.*read-point.*<b>Start<\/b>.*&lt;img/);
 assert.doesNotMatch(s,/<img/);
});
