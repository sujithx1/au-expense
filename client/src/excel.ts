import type { Workbook } from 'exceljs';
import type { Ride } from './types';

// Builds a formatted Excel workbook for one month of rides.
// exceljs is large, so it is loaded only when someone exports.

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const INR = '"₹"#,##0.00';
const FIRST_DATA_ROW = 5; // rows 1-2 title, row 4 headers

const COLUMNS = [
  { header: 'Date', width: 13 },
  { header: 'Day', width: 6 },
  { header: 'When', width: 10 },
  { header: 'Ride', width: 8 },
  { header: 'App', width: 13 },
  { header: 'Amount (₹)', width: 13 },
  { header: 'Note', width: 32 },
  { header: 'Screenshot', width: 12 },
];

const COLOR = {
  ink: 'FF1C1917',
  muted: 'FF78716C',
  line: 'FFE7E5E0',
  head: 'FFF4F2EC',
  morning: 'FFFFF3D1',
  evening: 'FFE5EAFC',
  link: 'FF1D4ED8',
  missing: 'FFB42318',
};

export async function buildWorkbook(rides: Ride[], month: string, username: string): Promise<Workbook> {
  const { default: ExcelJS } = await import('exceljs');
  const [y, m] = month.split('-').map(Number) as [number, number];
  const monthName = new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const list = [...rides].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ride Expenses';
  wb.created = new Date();
  const ws = wb.addWorksheet(monthName, {
    views: [{ state: 'frozen', ySplit: FIRST_DATA_ROW - 1 }],
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  ws.columns = COLUMNS.map((c) => ({ width: c.width }));

  // Title
  ws.mergeCells('A1:H1');
  ws.getCell('A1').value = `Ride expenses — ${monthName}`;
  ws.getCell('A1').font = { bold: true, size: 14, color: { argb: COLOR.ink } };
  ws.mergeCells('A2:H2');
  ws.getCell('A2').value = `${username} · exported ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  ws.getCell('A2').font = { size: 10, color: { argb: COLOR.muted } };

  // Header row
  const header = ws.getRow(FIRST_DATA_ROW - 1);
  header.values = COLUMNS.map((c) => c.header);
  header.height = 20;
  header.eachCell((cell, col) => {
    cell.font = { bold: true, color: { argb: COLOR.ink } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR.head } };
    cell.border = { bottom: { style: 'thin', color: { argb: COLOR.muted } } };
    cell.alignment = { vertical: 'middle', horizontal: col === 6 ? 'right' : 'left' };
  });

  // One row per ride
  list.forEach((r) => {
    const [ry, rm, rd] = r.date.split('-').map(Number) as [number, number, number];
    const date = new Date(Date.UTC(ry, rm - 1, rd));
    const row = ws.addRow([
      date,
      date.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' }),
      r.slot,
      r.ride,
      r.app,
      Number(r.amount),
      r.note || '',
      r.screenshotUrl ? { text: 'View', hyperlink: r.screenshotUrl, tooltip: 'Open payment screenshot' } : 'Missing',
    ]);
    row.getCell(1).numFmt = 'dd-mmm-yyyy';
    row.getCell(6).numFmt = INR;
    const slotFill = r.slot === 'Morning' ? COLOR.morning : r.slot === 'Evening' ? COLOR.evening : undefined;
    if (slotFill) row.getCell(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: slotFill } };
    row.getCell(7).alignment = { wrapText: true, vertical: 'top' };
    row.getCell(8).font = r.screenshotUrl
      ? { color: { argb: COLOR.link }, underline: true }
      : { color: { argb: COLOR.missing }, italic: true };
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.border = { bottom: { style: 'hair', color: { argb: COLOR.line } } };
      cell.alignment = { ...cell.alignment, vertical: 'top' };
    });
  });

  const last = Math.max(FIRST_DATA_ROW, FIRST_DATA_ROW + list.length - 1);
  const amounts = `F${FIRST_DATA_ROW}:F${last}`;
  const slots = `C${FIRST_DATA_ROW}:C${last}`;
  const total = list.reduce((s, r) => s + Number(r.amount), 0);
  const bySlot = (slot: string) => list.filter((r) => r.slot === slot).reduce((s, r) => s + Number(r.amount), 0);

  // Total (live formulas, with the value pre-filled for viewers that don't recalculate)
  const totalRow = ws.addRow(['Total', '', '', '', '', { formula: `SUM(${amounts})`, result: total }]);
  totalRow.font = { bold: true };
  totalRow.getCell(6).numFmt = INR;
  totalRow.eachCell({ includeEmpty: true }, (cell, col) => {
    if (col <= 8) cell.border = { top: { style: 'thin', color: { argb: COLOR.ink } } };
  });

  // Summary
  ws.addRow([]);
  const summary: [string, { formula: string; result: number }, string?][] = [
    ['Morning', { formula: `SUMIF(${slots},"Morning",${amounts})`, result: bySlot('Morning') }, INR],
    ['Evening', { formula: `SUMIF(${slots},"Evening",${amounts})`, result: bySlot('Evening') }, INR],
    ['Other', { formula: `SUMIF(${slots},"Other",${amounts})`, result: bySlot('Other') }, INR],
    ['Rides', { formula: `COUNT(${amounts})`, result: list.length }],
    ['No screenshot', { formula: `COUNTIF(H${FIRST_DATA_ROW}:H${last},"Missing")`, result: list.filter((r) => !r.screenshotUrl).length }],
  ];
  for (const [label, value, fmt] of summary) {
    const row = ws.addRow(['', '', '', '', label, value]);
    row.getCell(5).font = { color: { argb: COLOR.muted } };
    if (fmt) row.getCell(6).numFmt = fmt;
  }

  if (list.length) ws.autoFilter = { from: `A${FIRST_DATA_ROW - 1}`, to: `H${last}` };
  return wb;
}

export async function exportExcel(rides: Ride[], month: string, username: string, download: (name: string, content: BlobPart, type: string) => void) {
  const wb = await buildWorkbook(rides, month, username);
  const buffer = await wb.xlsx.writeBuffer();
  download(`ride-expenses-${month}.xlsx`, buffer as ArrayBuffer, XLSX_TYPE);
}
