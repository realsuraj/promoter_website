import test from 'node:test';
import assert from 'node:assert/strict';
import { TextReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';
import { FINANCE_HEADERS, readFinanceRows } from '../src/features/financeImportRows.js';

async function rowsOf(file) {
  const rows = [];
  const count = await readFinanceRows(file, row => rows.push(row));
  assert.equal(count, rows.length);
  return rows;
}

test('reads finance CSV locally with quoted cells, reordered headers and precise numbers', async () => {
  const headers = [...FINANCE_HEADERS];
  [headers[0], headers[1]] = [headers[1], headers[0]];
  const input = '\uFEFF' + headers.join(',') + '\r\n' +
    '17/12/2026,sales,"Party ""A"", Inc\r\nPune",0001,Item,003,7,1.5,1,99999999999999999999.123456789012345678,Sale,V1,Ledger,S1,Brand A,Pune,West,MH\r\n';
  const [row] = await rowsOf(new File([input], 'finance.csv'));
  assert.deepEqual(row.slice(0, 4), ['sales', '2026-12-17', 'Party "A", Inc\r\nPune', '0001']);
  assert.equal(row[9], '99999999999999999999.123456789012345678');
});

test('reads all finance sheets, including an Excel date and saved formula value', async () => {
  const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
  const header = '<row>' + FINANCE_HEADERS.map(header => '<c t="inlineStr"><is><t>' + header + '</t></is></c>').join('') + '</row>';
  const part = async (name, xml) => zip.add(name, new TextReader(xml));
  await part('xl/workbook.xml', `<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
    <workbookPr date1904="1"/><sheets><sheet name="First" r:id="rId1"/><sheet name="Second" r:id="rId2"/></sheets></workbook>`);
  await part('xl/_rels/workbook.xml.rels', `<Relationships>
    <Relationship Id="rId1" Type="test/worksheet" Target="worksheets/sheet1.xml"/>
    <Relationship Id="rId2" Type="test/worksheet" Target="/xl/worksheets/sheet2.xml"/>
    <Relationship Id="rId3" Type="test/sharedStrings" Target="sharedStrings.xml"/>
    </Relationships>`);
  await part('xl/sharedStrings.xml', '<sst><si><r><t>Brand</t></r><r><t> One</t></r></si></sst>');
  await part('xl/worksheets/sheet1.xml', '<worksheet><sheetData>' + header +
    '<row r="3"><c r="B3"><v>1</v></c><c r="O3" t="s"><v>0</v></c></row></sheetData></worksheet>');
  await part('xl/worksheets/sheet2.xml', '<worksheet><sheetData>' + header +
    '<row r="2"><c r="B2" t="d"><v>2026-02-03T12:00:00</v></c><c r="J2"><f>-37/4</f><v>-9.25</v></c></row></sheetData></worksheet>');
  const rows = await rowsOf(new File([await zip.close()], 'finance.xlsx'));
  assert.equal(rows.length, 2);
  assert.equal(rows[0][1], '1904-01-02');
  assert.equal(rows[0][14], 'Brand One');
  assert.equal(rows[1][1], '2026-02-03');
  assert.equal(rows[1][9], '-9.25');
});

test('invalid dates and numbers are rejected before submission', async () => {
  const header = FINANCE_HEADERS.join(',') + '\n';
  const row = ['sales', '2026-02-30', 'Party', '0001', 'Item', '003', '1', '', '', '10', '', '', '', '', 'Brand', '', '', ''];
  await assert.rejects(() => rowsOf(new File([header + row.join(',')], 'finance.csv')), /CSV row 2: invalid DATE/);
  row[1] = '2026-02-28';
  row[9] = '1E+3000';
  await assert.rejects(() => rowsOf(new File([header + row.join(',')], 'finance.csv')), /CSV row 2: invalid number in VALUE/);
});
