import test from 'node:test';
import assert from 'node:assert/strict';
import { calendar, filterRows, examples, dates, monthDays, monthRows, displayMonthCount, displayPeriod, channels, trackerLink, trackerScope, zones } from '../src/features/fieldCalendar.js';

test('Store Visibility sidebar links reopen the matching channel and zone', () => {
  for (const channel of channels) {
    for (const zone of zones) {
      const query = trackerLink('visibility',{channel,zone}).split('?')[1];
      assert.deepEqual(trackerScope('visibility',query),{channel,zone});
    }
  }
  assert.equal(trackerLink('visibility'),'#visibility');
  assert.deepEqual(trackerScope('visibility','channel=invalid&zone=invalid'),{channel:'',zone:''});
});

test('ASM Travel sidebar links open the matching zone', () => {
  for (const zone of zones) {
    const [route,query] = trackerLink('travel',{zone,channel:'MT'}).split('?');
    assert.equal(route,'#travel');
    assert.deepEqual(trackerScope('travel',query),{zone});
    assert.ok(!query.includes('channel'));
  }
  assert.equal(trackerLink('travel'),'#travel');
  assert.deepEqual(trackerScope('travel','zone=invalid'),{zone:''});
});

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
  assert.deepEqual(filterRows(rows,{store:'Nature’s Basket',city:'Mumbai',channel:'MT',zone:'WEST01'}),match);
  assert.deepEqual(filterRows(rows,{store:'Nature’s Basket',channel:'GT'}),[]);
  const legacyTrip={asmName:'Amit',city:'Delhi',zone:null};
  assert.deepEqual(filterRows([legacyTrip],{city:'Delhi',zone:'Unassigned'}),[legacyTrip]);
  assert.deepEqual(filterRows([legacyTrip],{zone:'NORTH04'}),[]);
});

test('visibility displays appear once in each covered month across years',()=>{
  const row={serial:1,start:'2025-12-20',end:'2026-03-15'};
  assert.deepEqual(monthRows([row],2025,12),[row]);
  assert.deepEqual(Array.from({length:12},(_,i)=>monthRows([row],2026,i+1)),[[row],[row],[row],[],[],[],[],[],[],[],[],[]]);
});

test('display duration covers complete calendar months, including leap years and year boundaries',()=>{
  assert.deepEqual(displayPeriod('2024-02',1),{start:'2024-02-01',end:'2024-02-29'});
  assert.deepEqual(displayPeriod('2026-12',2),{start:'2026-12-01',end:'2027-01-31'});
  assert.equal(displayMonthCount('2026-12-19','2027-02-01'),3);
  assert.deepEqual(displayPeriod('9999-12',2),{start:'9999-12-01',end:'9999-12-31'});
});
