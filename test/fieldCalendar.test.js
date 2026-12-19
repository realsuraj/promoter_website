import test from 'node:test';
import assert from 'node:assert/strict';
import { calendar, filterRows, examples, dates, monthDays, monthRows } from '../src/features/fieldCalendar.js';

test('month grid starts on Monday and monthly results include overlapping records once',()=>{
  const feb=monthDays(2024,2);
  assert.equal(feb[3],'2024-02-01');
  assert.equal(feb.filter(Boolean).length,29);
  assert.equal(monthDays(2026,2).filter(Boolean).length,28);
  const row={start:'2025-12-30',end:'2026-02-01'};
  assert.deepEqual(monthRows([row],2026,1),[row]);
  assert.deepEqual(monthRows([row],2026,2),[row]);
  assert.deepEqual(monthRows([row],2026,3),[]);
});

test('48 blocks include leap day, week boundaries and adjacent years without copying entries',()=>{
  const row={serial:13,start:'2024-02-29',end:'2024-03-08'};
  const cells=calendar(2024,[row]);
  assert.equal(cells.flat().length,48);
  assert.equal(cells[3][1].last,'2024-02-29');
  assert.deepEqual(cells.flat().filter(c=>c.entries.length).map(c=>c.entries[0].serial),[13,13,13]);
  assert.equal(cells[1][2].entries[0],row);
  assert.equal(cells[2][2].entries.length,0);
  row.start='2023-12-22';row.end='2024-01-07';
  assert.equal(calendar(2023,[row])[3][11].entries[0],row);
  assert.equal(calendar(2024,[row]).flat().flatMap(c=>c.entries).length,1);
  assert.equal(dates(row),'22 Dec 2023 – 7 Jan 2024');
});
test('master rows and calendar use the same filters',()=>{
  const rows=examples('visibility',2026);
  const match=filterRows(rows,{brand:'Barilla',city:'Mumbai',asm:'name:Rajesh'});
  assert.equal(match.length,1);
  assert.equal(calendar(2026,match)[0][0].entries[0].store,'Nature’s Basket');
  assert.equal(filterRows(rows,{}).length,rows.length);
  assert.ok(filterRows(examples('travel',2026),{asm:'name:Amit'}).every(r=>r.asmName==='Amit'));
  assert.equal(filterRows([{asmName:'Amit',asmId:'a'},{asmName:'Amit',asmId:'b'}],{asm:'id:a'}).length,1);
});
