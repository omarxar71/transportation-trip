import ExcelJS from 'exceljs';
import type { QueryResultRow } from 'pg';

type RecordRow = QueryResultRow & { name: string; client_name: string; month: string; year: number };
type TripRow = QueryResultRow & {
  number: number; trip_date: Date | string; destination_name: string; vehicle_type: string;
  contractor_name: string; driver_name: string; plate_snapshot: string; base: string | number;
  overnight: string | number; return_cost: string | number; drop_cost: string | number;
  fines: string | number; aging: string | number; holiday: string | number; transfers: string | number;
  notes: string;
};
const moneyFormat = '#,##0.00 "ج.م"';
const navy = '15364D';
const teal = '16895E';
const mint = 'E8F4EE';
const ink = '21384A';
const gray = '718391';
const white = 'FFFFFF';

export async function buildWorkbook(record: RecordRow, trips: TripRow[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'شركة الرحمة';
  workbook.subject = `كشف نقلات ${record.name}`;
  workbook.title = record.name;
  workbook.created = new Date();
  workbook.modified = new Date();
  const sheet = workbook.addWorksheet('كشف النقلات', {
    views: [{ rightToLeft: true, showGridLines: false, state: 'frozen', ySplit: 5 }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.25, right: 0.25, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 } },
    headerFooter: { oddFooter: '&Rالرحمة | &P من &N' }
  });
  sheet.columns = [
    { width: 10 }, { width: 14 }, { width: 29 }, { width: 13 }, { width: 22 }, { width: 17 }, { width: 16 },
    { width: 15 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 18 }, { width: 13 }, { width: 12 },
    { width: 13 }, { width: 17 }, { width: 31 }
  ];

  sheet.mergeCells('A1:Q1');
  const title = sheet.getCell('A1'); title.value = 'شركة الرحمة';
  title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
  title.font = { name: 'Arial', size: 20, bold: true, color: { argb: white } };
  title.alignment = { horizontal: 'right', vertical: 'middle', indent: 1 };
  sheet.getRow(1).height = 43;

  sheet.mergeCells('A2:Q2');
  const subtitle = sheet.getCell('A2'); subtitle.value = `كشف النقلات — ${record.name}`;
  subtitle.font = { name: 'Arial', size: 13, bold: true, color: { argb: ink } };
  subtitle.alignment = { horizontal: 'right', vertical: 'middle', indent: 1 };
  sheet.getRow(2).height = 29;

  const total = trips.reduce((sum, t) => sum + Number(t.base) + Number(t.overnight) + Number(t.return_cost) + Number(t.drop_cost) + Number(t.fines) + Number(t.aging) + Number(t.holiday) + Number(t.transfers), 0);
  const cards = [
    { range: 'A3:D3', label: 'العميل', value: record.client_name },
    { range: 'E3:H3', label: 'الفترة', value: `${record.month} ${record.year}` },
    { range: 'I3:L3', label: 'عدد النقلات', value: trips.length },
    { range: 'M3:Q3', label: 'إجمالي المستحق', value: total }
  ];
  for (const card of cards) {
    sheet.mergeCells(card.range);
    const cell = sheet.getCell(card.range.split(':')[0]);
    cell.value = card.value;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: card.label === 'إجمالي المستحق' ? mint : 'F1F5F7' } };
    cell.font = { name: 'Arial', size: 12, bold: true, color: { argb: card.label === 'إجمالي المستحق' ? teal : ink } };
    cell.alignment = { horizontal: 'right', vertical: 'middle', indent: 1 };
    cell.border = { bottom: { style: 'medium', color: { argb: card.label === 'إجمالي المستحق' ? teal : 'D7E1E6' } } };
    if (card.label === 'إجمالي المستحق') cell.numFmt = moneyFormat;
  }
  sheet.getRow(3).height = 35;
  sheet.mergeCells('A4:Q4');
  sheet.getCell('A4').value = 'تفاصيل النقلات';
  sheet.getCell('A4').font = { name: 'Arial', size: 11, bold: true, color: { argb: teal } };
  sheet.getCell('A4').alignment = { horizontal: 'right', vertical: 'middle', indent: 1 };
  sheet.getRow(4).height = 23;

  const headers = ['رقم النقلة','التاريخ','الوجهة','نوع السيارة','المقاول','السائق','رقم السيارة','النولون','المبيت','المرتجع','الدروب','موازين ومخالفات','تعتيق','عطلة','تحويلات','إجمالي النقلة','الملاحظات'];
  const headerRow = sheet.addRow(headers);
  headerRow.height = 32;
  headerRow.eachCell(cell => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: white } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = { bottom: { style: 'medium', color: { argb: teal } } };
  });
  sheet.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: 17 } };
  sheet.pageSetup.printTitlesRow = '1:5';

  trips.forEach((trip, index) => {
    const tripTotal = Number(trip.base) + Number(trip.overnight) + Number(trip.return_cost) + Number(trip.drop_cost) + Number(trip.fines) + Number(trip.aging) + Number(trip.holiday) + Number(trip.transfers);
    const date = trip.trip_date instanceof Date ? trip.trip_date : new Date(`${String(trip.trip_date).slice(0, 10)}T12:00:00`);
    const row = sheet.addRow([
      trip.number, date, trip.destination_name, trip.vehicle_type, trip.contractor_name, trip.driver_name,
      trip.plate_snapshot, Number(trip.base), Number(trip.overnight), Number(trip.return_cost), Number(trip.drop_cost),
      Number(trip.fines), Number(trip.aging), Number(trip.holiday), Number(trip.transfers), tripTotal, trip.notes
    ]);
    row.height = 27;
    row.eachCell((cell, column) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: index % 2 ? white : 'F6F9FA' } };
      cell.font = { name: 'Arial', size: 10, bold: column === 16, color: { argb: column === 16 ? teal : ink } };
      cell.alignment = { horizontal: column === 17 || column === 3 ? 'right' : 'center', vertical: 'middle', wrapText: column === 3 || column === 17 };
      cell.border = { bottom: { style: 'hair', color: { argb: 'DCE5E9' } } };
      if (column === 2) { cell.numFmt = 'dd/mm/yyyy'; }
      if (column >= 8 && column <= 16) { cell.numFmt = moneyFormat; }
    });
  });

  const totalRow = sheet.addRow([]);
  const totalRowNumber = totalRow.number;
  sheet.mergeCells(`A${totalRowNumber}:O${totalRowNumber}`);
  const label = sheet.getCell(`A${totalRowNumber}`); label.value = 'إجمالي السجل';
  label.alignment = { horizontal: 'right', vertical: 'middle', indent: 1 };
  const amount = sheet.getCell(`P${totalRowNumber}`); amount.value = total; amount.numFmt = moneyFormat;
  amount.alignment = { horizontal: 'center', vertical: 'middle' };
  for (let col = 1; col <= 17; col++) {
    const cell = sheet.getCell(totalRowNumber, col);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: mint } };
    cell.font = { name: 'Arial', size: 12, bold: true, color: { argb: teal } };
    cell.border = { top: { style: 'medium', color: { argb: teal } } };
  }
  totalRow.height = 33;
  sheet.getColumn(2).alignment = { horizontal: 'center' };
  sheet.views = [{ rightToLeft: true, showGridLines: false, state: 'frozen', ySplit: 5 }];
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
