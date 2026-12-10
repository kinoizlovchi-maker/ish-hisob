import { ledgerSummary, type Ledger } from '@/core/payroll/ledger';
import { currencies, type Currency } from '../../../functions/src/payroll';
import { zipSync, strToU8 } from 'fflate';
import { workDate } from '@/core/datetime';
import { containsDate, summarizePayroll, type DateRange } from '@/core/payroll';
import type { Shift } from '@/types/shift';
import type { Advance } from '@/types/advance';

export interface ReportLabels {
  title: string; date: string; start: string; end: string; rate: string; earned: string;
  advances: string; balance: string; worked: string; shifts: string; amount: string; note: string; subject?: string;
}

type Cell = string | number | bigint;
export type Table = readonly (readonly Cell[])[];

export function payrollTable(
  shifts: readonly Shift[], advances: readonly Advance[], period: DateRange, label: ReportLabels, locale: string, currency: Currency = 'UZS',
  tracking?: { ledger: Ledger; paymentLabel: string; creditLabel: string; previousLabel: string },
): Table {
  const result = summarizePayroll(shifts, advances, period, currency);
  const tracked = tracking ? ledgerSummary(tracking.ledger, shifts, advances, period, currency) : undefined;
  const major = (amount: bigint | number) => {
    const digits = currencies[currency];
    if (!digits) return amount;
    const minor = BigInt(amount);
    const absolute = (minor < 0n ? -minor : minor).toString().padStart(digits + 1, '0');
    return (minor < 0n ? '-' : '') + absolute.slice(0, -digits) + '.' + absolute.slice(-digits);
  };
  const time = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Tashkent' });
  const subject = (record: (Shift | Advance) & { subjectUid?: unknown }): string[] =>
    label.subject ? [typeof record.subjectUid === 'string' ? record.subjectUid : ''] : [];
  const headings = label.subject ? [label.subject] : [];
  const output: Cell[][] = [
    [label.title + ' · ' + currency], [period.start + ' — ' + period.end],
    [label.worked, (result.workedMs / 3600000).toFixed(2)],
    [label.earned, major(tracked?.earned ?? result.earnings)], [label.advances, major(result.advancesTotal)], [label.balance, major(tracked?.currentOutstanding ?? result.remaining)], [],
    [label.shifts], [...headings, label.date, label.start, label.end, label.worked, label.rate, label.earned],
  ];
  for (const shift of shifts) {
    const start = Date.parse(shift.startedAt);
    if (!shift.endedAt || (shift.payroll?.currency ?? 'UZS') !== currency || !containsDate(period, workDate(start))) continue;
    const end = Date.parse(shift.endedAt);
    output.push([...subject(shift), workDate(start), time.format(start), time.format(end), ((end - start) / 3600000).toFixed(2),
      major(shift.payroll?.amount ?? shift.hourlyRate), major(result.earningsByShift.get(shift.id) ?? 0n)]);
  }
  output.push([], [label.advances], [...headings, label.date, label.amount, label.note]);
  for (const advance of advances) {
    if ((advance.currency ?? 'UZS') === currency && containsDate(period, advance.date)) output.push([...subject(advance), advance.date, major(advance.amount), advance.note]);
  }
  if (tracking && tracked) {
    output.push([], [tracking.paymentLabel, major(tracked.received)], [tracking.previousLabel, major(tracked.previous)], [],
      [tracking.creditLabel, label.date, label.earned]);
    for (const row of tracking.ledger.credits) {
      if (!row.voided && row.currency === currency && containsDate(period, row.date)) output.push([row.method, row.date, major(row.amount)]);
    }
    output.push([], [tracking.paymentLabel, label.date, label.amount]);
    for (const row of tracking.ledger.payments) {
      const day = workDate(Date.parse(row.at));
      if (!row.voided && row.currency === currency && containsDate(period, day)) output.push([row.id, day, major(row.amount)]);
    }
  }
  return output;
}

function xml(value: Cell) {
  return String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

export function reportHtml(table: Table, logo?: string) {
  const brand = logo && /^[A-Za-z0-9+/]+={0,2}$/.test(logo)
    ? '<img width="68" height="68" alt="IshHisob" src="data:image/png;base64,' + logo + '">' : '';
  return '<!doctype html><html><head><meta charset="UTF-8"><style>body{font-family:Arial,"Noto Sans",sans-serif;margin:24px}table{border-collapse:collapse;width:100%}td{padding:8px;border-bottom:1px solid #ddd}tr:first-child{font-size:22px;font-weight:bold;color:#075e45}</style></head><body>' + brand + '<table>' +
    table.map(row => '<tr>' + row.map(cell => '<td>' + xml(cell) + '</td>').join('') + '</tr>').join('') +
    '</table></body></html>';
}

export function reportXlsx(table: Table) {
  const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const relations = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const sheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rows = table.map((row, index) => '<row r="' + (index + 1) + '">' + row.map((cell, column) => {
    const ref = String.fromCharCode(65 + column) + (index + 1);
    if (typeof cell !== 'string' && String(cell).replace('-', '').length <= 15) return '<c r="' + ref + '"><v>' + xml(cell) + '</v></c>';
    return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + xml(cell) + '</t></is></c>';
  }).join('') + '</row>').join('');
  return zipSync({
    '[Content_Types].xml': strToU8(declaration + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
    '_rels/.rels': strToU8(declaration + '<Relationships xmlns="' + relations + '"><Relationship Id="rId1" Type="' + office + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    'xl/workbook.xml': strToU8(declaration + '<workbook xmlns="' + sheet + '" xmlns:r="' + office + '"><sheets><sheet name="IshHisob" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8(declaration + '<Relationships xmlns="' + relations + '"><Relationship Id="rId1" Type="' + office + '/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
    'xl/worksheets/sheet1.xml': strToU8(declaration + '<worksheet xmlns="' + sheet + '"><sheetData>' + rows + '</sheetData></worksheet>'),
  });
}
