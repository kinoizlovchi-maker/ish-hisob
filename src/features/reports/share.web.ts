import { reportXlsx, type Table } from './report';
export async function shareReport(format: 'pdf' | 'xlsx', table: Table) {
  if (format !== 'xlsx') throw new Error('Native PDF required.');
  const url = URL.createObjectURL(new Blob([new Uint8Array(reportXlsx(table))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ishhisob.xlsx';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
