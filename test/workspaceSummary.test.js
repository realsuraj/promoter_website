import test from 'node:test';
import assert from 'node:assert/strict';
import { financeMonths, fieldSummary } from '../src/features/workspaceSummary.js';

test('calendar coverage counts each record once per overlapping month and once per year',()=>{
  const trip={serial:1,asmId:'a',city:'Pune',start:'2025-12-28',end:'2026-02-01',status:'Completed'};
  const display={...trip,asmId:'b',city:'pune',status:'Live',start:'2026-02-01'};
  const data={travel:{rows:[trip]},visibility:{rows:[display]}};
  const stats=fieldSummary(data,2026,'');
  assert.equal(stats.travel.length,1);
  assert.equal(stats.cities,1);
  assert.equal(stats.live,1);
  assert.deepEqual(stats.activity.slice(0,3).map(r=>[r.travel,r.visibility]),[[1,0],[1,1],[0,0]]);
  assert.equal(fieldSummary(data,2026,'id:a').visibility.length,0);
  assert.equal(fieldSummary(data,2026,'id:b').travel.length,0);
});
test('finance calendar keeps negative values and leaves unreported months empty',()=>{
  const rows=financeMonths([{month:'2026-03',value:'-4.95'},{month:'2025-01',value:'100'}],2026);
  assert.equal(rows.length,12);
  assert.equal(rows[2].value,'-4.95');
  assert.equal(rows[0].value,undefined);
});
