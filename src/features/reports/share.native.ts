import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { reportLogo } from './brand-data';
import { reportHtml, reportXlsx, type Table } from './report';

export async function shareReport(format: 'pdf' | 'xlsx', table: Table) {
  if (!await Sharing.isAvailableAsync()) throw new Error('File sharing unavailable.');
  if (format === 'pdf') {
    const file = await Print.printToFileAsync({ html: reportHtml(table, reportLogo) });
    await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf' });
    return;
  }
  const file = new File(Paths.cache, 'ishhisob-' + Date.now() + '.xlsx');
  file.create();
  file.write(reportXlsx(table));
  await Sharing.shareAsync(file.uri, { mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
