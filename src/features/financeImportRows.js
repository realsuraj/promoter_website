import { BlobReader, ZipReader } from '@zip.js/zip.js';
import { SaxesParser } from 'saxes';

export const FINANCE_HEADERS = [
  'Source.Name', 'DATE', 'PARTY NAME', 'PARTY CODE', 'ITEM NAME', 'ITEM CODE',
  'QUANTITY', 'ALT. QUANTITY', 'RATE', 'VALUE', 'VOUCHER TYPE', 'VOUCHER NO.',
  'LEDGER', 'SKU', 'Brand', 'City', 'Region', 'State',
];
export const MAX_FILE_BYTES = 512 * 1024 * 1024;
export const MAX_BATCH_BYTES = 512 * 1024;
export const MAX_BATCH_ROWS = 1000;
const MAX_CELL = 32767;
const MAX_ARCHIVE_BYTES = 8 * 1024 ** 3;
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const headerKey = value => (value ?? '').replaceAll('\u00a0', ' ').trim().replace(/\s+/g, ' ').toUpperCase();
const headersByKey = new Map(FINANCE_HEADERS.map((header, index) => [headerKey(header), index]));
const isoDate = date => date.toISOString().slice(0, 10);

function financeDate(value, numeric, date1904) {
  if (numeric) {
    const days = Math.trunc(Number(value));
    if (!Number.isFinite(days) || days < 0 ||
        days > (date1904 ? 2957003 : 2958465) || (!date1904 && days === 60)) return null;
    const base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 31);
    return isoDate(new Date(base + (days - (!date1904 && days > 60 ? 1 : 0)) * 86400000));
  }
  let year, month, day;
  const yearFirst = /^(\d{4})([-/])(\d{1,2})\2(\d{1,2})(?:[Tt]([0-2]\d):([0-5]\d)(?::([0-5]\d)(?:\.\d{1,9})?)?)?$/.exec(value);
  if (yearFirst) {
    const [, y, separator, m, d, hour] = yearFirst;
    if ((separator === '-' && (m.length !== 2 || d.length !== 2)) ||
        (hour && (separator !== '-' || Number(hour) > 23))) return null;
    [year, month, day] = [Number(y), Number(m), Number(d)];
  } else {
    const dayFirst = /^(\d{1,2})([-/])(\d{1,2}|[a-z]{3})\2(\d{4})$/i.exec(value);
    if (!dayFirst) return null;
    const [, d, separator, m, y] = dayFirst;
    if (separator === '/' && !/^\d+$/.test(m)) return null;
    [year, month, day] = [Number(y), Number(m) || MONTHS.indexOf(m.toLowerCase()) + 1, Number(d)];
  }
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCMonth() === month - 1 ? isoDate(date) : null;
}

function decimalIsValid(value) {
  const number = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/.exec(value);
  if (!number) return false;
  const [, , whole = '', fraction = number[4] ?? '', , exponent = '0'] = number;
  const precision = Math.max(1, (whole + fraction).replace(/^0+/, '').length);
  const scale = fraction.length - Number(exponent);
  return Number.isSafeInteger(scale) && precision <= 38 && scale <= 18 && precision - scale <= 38;
}

function sheetRows(sheet, date1904, sink) {
  let positions;
  return {
    async accept(fields, line, numeric = new Set()) {
      if (!fields.some(value => value?.trim())) return;
      const invalid = detail => new Error(`${sheet} row ${line}: ${detail}.`);
      if (!positions) {
        positions = Array(FINANCE_HEADERS.length).fill(-1);
        fields.forEach((value, col) => {
          const index = headersByKey.get(headerKey(value));
          if (index === undefined) return;
          if (positions[index] !== -1) throw invalid('duplicate column ' + FINANCE_HEADERS[index]);
          positions[index] = col;
        });
        const missing = FINANCE_HEADERS.filter((_, index) => positions[index] < 0);
        if (missing.length) throw invalid('missing columns ' + missing.join(', '));
        return;
      }
      const row = positions.map((col, index) => {
        const raw = fields[col] ?? '';
        const header = FINANCE_HEADERS[index];
        if (raw.includes('\0') || raw.length > MAX_CELL) throw invalid('invalid text in ' + header);
        if (index === 1) {
          const value = financeDate(raw.trim(), numeric.has(col), date1904);
          if (!value) throw invalid('invalid DATE. Use an Excel date, yyyy-mm-dd, or day/month/year');
          return value;
        }
        if (index >= 6 && index <= 9) {
          const value = raw.trim();
          if (!value) return null;
          if (!decimalIsValid(value)) throw invalid('invalid number in ' + header);
          return value;
        }
        if (index >= 14) {
          const value = raw.trim();
          if (value.length > 128) throw invalid(header + ' is longer than 128 characters');
          return value;
        }
        return raw || null;
      });
      await sink(row, `${sheet} row ${line}`);
    },
    requireHeader() {
      if (!positions) throw new Error(sheet + ' has no finance header.');
    },
  };
}

async function readCsv(file, sink) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const sheet = sheetRows('CSV', false, sink);
  let fields = [], value = '', line = 1, state = 'plain', skipLf = false;
  const invalid = detail => new Error(`CSV row ${line}: ${detail}.`);
  const flush = async () => {
    await sheet.accept([...fields, value], line++);
    fields = [];
    value = '';
    state = 'plain';
  };
  const read = async text => {
    for (const char of text) {
      if (skipLf) {
        skipLf = false;
        if (char === '\n') continue;
      }
      if (state === 'quoted') {
        if (char === '"') state = 'closed';
        else value += char;
      } else if (state === 'closed' && char === '"') {
        value += char;
        state = 'quoted';
      } else if (char === ',') {
        fields.push(value);
        if (fields.length >= 256) throw invalid('too many columns');
        value = '';
        state = 'plain';
      } else if (char === '\n' || char === '\r') {
        await flush();
        skipLf = char === '\r';
      } else if (state === 'closed' || (char === '"' && value)) {
        throw invalid('invalid quoting');
      } else if (char === '"') {
        state = 'quoted';
      } else {
        value += char;
      }
      if (value.length > MAX_CELL) throw invalid('cell exceeds 32,767 characters');
    }
  };
  function decode(bytes) {
    try { return decoder.decode(bytes, { stream: Boolean(bytes) }); }
    catch { throw new Error('CSV must be encoded as UTF-8.'); }
  }
  for await (const bytes of file.stream()) await read(decode(bytes));
  await read(decode());
  if (state === 'quoted') throw invalid('unclosed quoted cell');
  if (fields.length || value || state === 'closed') await flush();
  sheet.requireHeader();
}

function attribute(tag, name) {
  return tag.attributes[name]?.value;
}

async function readXml(entry, name, setup, flush = async () => {}) {
  if (!entry || entry.directory) throw new Error('Missing workbook part ' + name + '.');
  const parser = new SaxesParser({ xmlns: true });
  parser.on('doctype', () => { throw new Error('Workbook XML cannot contain a DTD.'); });
  parser.on('error', () => { throw new Error('Invalid workbook XML in ' + name + '.'); });
  setup(parser);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  await entry.getData(new WritableStream({
    async write(bytes) {
      size += bytes.byteLength;
      if (size > entry.uncompressedSize) throw new Error('Incorrect ZIP size for workbook part ' + name + '.');
      parser.write(decoder.decode(bytes, { stream: true }));
      await flush();
    },
    async close() {
      parser.write(decoder.decode()).close();
      await flush();
    },
  }), { useWebWorkers: false, checkSignature: true });
}

// A part captures cell values, including rich text and saved formula results.
function collectText(parser, open, close) {
  let field = null, phonetic = false, reading = false;
  const append = text => {
    if (!field || !reading || phonetic) return;
    field.value += text;
    if (field.value.length > MAX_CELL) throw new Error('An Excel cell exceeds 32,767 characters.');
  };
  parser.on('text', append);
  parser.on('cdata', append);
  parser.on('opentag', tag => {
    if (!field) {
      field = open(tag);
    } else if (tag.local === 'rPh') {
      phonetic = true;
    } else if (tag.local === 'v' || tag.local === 't') {
      reading = true;
    } else if (tag.local === 'f') {
      field.formula = true;
    }
  });
  parser.on('closetag', tag => {
    if (tag.local === 'rPh') phonetic = false;
    if (tag.local === 'v' || tag.local === 't') reading = false;
    close(tag, field);
    if (tag.local === field?.element) field = null;
  });
}

function worksheetColumn(reference) {
  const letters = /^[A-Z]+(?=[1-9]\d*$)/.exec(reference)?.[0] ?? '';
  let col = 0;
  for (const letter of letters) col = col * 26 + letter.charCodeAt(0) - 64;
  return col - 1;
}

async function readSheet(entry, sheet, date1904, shared, sink) {
  const input = sheetRows(sheet, date1904, sink);
  const pending = [];
  let row, line = 0, nextColumn, rowLength;
  await readXml(entry, sheet, parser => collectText(parser, tag => {
    if (tag.local === 'row') {
      line = Number(attribute(tag, 'r') ?? line + 1);
      row = { values: [], numeric: new Set(), line };
      nextColumn = rowLength = 0;
    }
    if (tag.local !== 'c' || !row) return null;
    const reference = attribute(tag, 'r');
    const col = reference ? worksheetColumn(reference) : nextColumn;
    if (col < nextColumn || col >= 16384) throw new Error(`Invalid cell reference in ${sheet} row ${line}.`);
    nextColumn = col + 1;
    return { element: 'c', col, reference, type: attribute(tag, 't') ?? 'n', value: '' };
  }, (tag, field) => {
    if (tag.local === 'c' && field) {
      let { value } = field;
      if (field.formula && !value) throw new Error(`Excel cell ${field.reference ?? line} has no saved formula result. Recalculate and save the workbook.`);
      if (field.type === 'e' && value) throw new Error(`Excel cell ${field.reference ?? line} contains an error.`);
      if (field.type === 's' && value) {
        value = /^\d+$/.test(value) ? shared[Number(value)] : undefined;
        if (value === undefined) throw new Error('Invalid workbook shared string reference.');
      }
      if (field.type === 'n' && value) row.numeric.add(field.col);
      rowLength += value.length;
      if (rowLength > 1048576) throw new Error(`Worksheet row ${line} is too large.`);
      row.values[field.col] = value;
    } else if (tag.local === 'row' && row) {
      pending.push(row);
      row = null;
    }
  }), async () => {
    for (const row of pending) await input.accept(row.values, row.line, row.numeric);
    pending.length = 0;
  });
  input.requireHeader();
}

async function readWorkbook(file, sink) {
  const zip = new ZipReader(new BlobReader(file), { useWebWorkers: false, chunkSize: 64 * 1024 });
  try {
    const files = new Map();
    let expanded = 0;
    for await (const entry of zip.getEntriesGenerator()) {
      expanded += entry.uncompressedSize;
      if (files.size >= 10000 || expanded > MAX_ARCHIVE_BYTES)
        throw new Error('This workbook expands beyond the import limit. Split it into smaller files.');
      if (files.has(entry.filename)) throw new Error('This workbook contains duplicate ZIP entries.');
      files.set(entry.filename, entry);
    }
    const workbook = 'xl/workbook.xml';
    const relationships = 'xl/_rels/workbook.xml.rels';
    const sheets = [];
    const targets = new Map();
    let date1904 = false, stringsPath;
    await readXml(files.get(workbook), workbook, parser => parser.on('opentag', tag => {
      if (tag.local === 'workbookPr') date1904 = ['1', 'true'].includes(attribute(tag, 'date1904'));
      if (tag.local !== 'sheet') return;
      const id = Object.values(tag.attributes).find(attr => attr.local === 'id' && attr.prefix)?.value;
      sheets.push({ name: attribute(tag, 'name'), id });
    }));
    await readXml(files.get(relationships), relationships, parser => parser.on('opentag', tag => {
      if (tag.local !== 'Relationship') return;
      const type = attribute(tag, 'Type')?.split('/').at(-1);
      if (!['worksheet', 'sharedStrings'].includes(type)) return;
      const target = attribute(tag, 'Target');
      const base = new URL('https://workbook.invalid/xl/workbook.xml');
      if (!target || attribute(tag, 'TargetMode') === 'External')
        throw new Error('External or missing workbook data is unsupported.');
      const path = new URL(target, base);
      if (path.origin !== base.origin || path.search || path.hash) throw new Error('Invalid workbook part.');
      const filename = decodeURIComponent(path.pathname.slice(1));
      if (type === 'worksheet') targets.set(attribute(tag, 'Id'), filename);
      else stringsPath = filename;
    }));
    const shared = [];
    if (stringsPath) {
      let characters = 0;
      await readXml(files.get(stringsPath), stringsPath, parser => collectText(parser,
        tag => tag.local === 'si' ? { element: 'si', value: '' } : null,
        (tag, field) => {
          if (tag.local !== 'si' || !field) return;
          characters += field.value.length;
          if (characters > 128 * 1024 ** 2 || shared.length >= 5_000_000)
            throw new Error('This workbook has too much text for one browser import. Split it or save it as UTF-8 CSV.');
          shared.push(field.value);
        }));
    }
    const worksheets = sheets.filter(sheet => targets.has(sheet.id));
    if (!worksheets.length) throw new Error('The workbook has no worksheets.');
    for (const sheet of worksheets) await readSheet(files.get(targets.get(sheet.id)), sheet.name, date1904, shared, sink);
  } finally {
    await zip.close();
  }
}

export async function readFinanceRows(file, sink) {
  if (file.size > MAX_FILE_BYTES) throw new Error('Each source file must be 512 MiB or smaller.');
  if (!file.size) throw new Error('The file is empty.');
  let count = 0;
  const accept = async (row, location) => {
    if (++count > 10_000_000) throw new Error('Split the data into files of at most 1 crore rows.');
    await sink(row, location, count);
  };
  if (/\.csv$/i.test(file.name)) await readCsv(file, accept);
  else if (/\.xlsx$/i.test(file.name)) await readWorkbook(file, accept);
  else throw new Error('Choose an XLSX or UTF-8 CSV file.');
  if (!count) throw new Error('The file contains no finance rows.');
  return count;
}
