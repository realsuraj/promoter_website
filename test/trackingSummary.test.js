import test from 'node:test';
import assert from 'node:assert/strict';
import {trackingSummary} from '../src/features/trackingSummary.js';

const time = minutes => new Date(Date.UTC(2026,11,22,9,minutes)).toISOString();
const punch = {checkedInAt:time(0)};
const day = {presenceReports:[punch],generatedAt:time(18),lastSampleAt:time(5),presenceIntervalMinutes:5};
const issue = {...punch,trackingIssue:'BACKGROUND_PERMISSION_REQUIRED',trackingIssueAt:time(8)};

test('a silent phone does not prove that permission is missing', () => {
  assert.equal(trackingSummary(day).warning,true);
  assert.match(trackingSummary(day).action,/not confirmed/);
  assert.equal(trackingSummary({...day,generatedAt:time(15)}).warning,false);
});
test('permission warning clears after a newer GPS fix', () => {
  const report = {...day,presenceReports:[issue]};
  assert.match(trackingSummary(report).action,/Allow all the time/);
  assert.equal(trackingSummary({...report,lastSampleAt:time(17)}).warning,false);
});
test('closed, expired and previous punches do not trigger live warnings', () => {
  assert.equal(trackingSummary({...day,presenceReports:[{...issue,checkedOutAt:time(12)}]}).warning,false);
  assert.equal(trackingSummary({...day,generatedAt:time(1441)}).warning,false);
  assert.equal(trackingSummary({...day,presenceReports:[issue,{checkedInAt:time(16)}]}).warning,false);
});
