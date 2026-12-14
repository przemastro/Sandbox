import test from 'node:test';
import assert from 'node:assert/strict';
import {resultView} from '../dist/result-view.js';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
test('first screen shows failed step and reason before collapsed evidence',()=>{
 const html=resultView({result:'Fail',scenario:'Scenario: Via\nGiven X\nWhen Skrzyczne',note:'Bridge reported failure\nGiven X ✓\nWhen Skrzyczne — Missing: Skrzyczne\nVisible: <img>'},1);
 assert.match(html,/Scenario 2 · Failed.*Failed step 2.*<b>When<\/b> Skrzyczne.*Missing: Skrzyczne.*Visible on device.*Gherkin.*Execution log/s);
 assert.doesNotMatch(html,/<img>|<details open/);
 assert.equal(html.match(/Missing: Skrzyczne/g).length,1);
});
test('Android keeps disconnect without manual preview dependencies',()=>{
 execFileSync(process.execPath,['--check','dist/orchestrator.js']);
 const html=readFileSync('dist/index.html','utf8');
 assert.match(html,/id="android-disconnect"/);
 assert.doesNotMatch(html,/Manual controls|Screen preview/);
});
