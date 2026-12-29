// 把一份对账单写成 .xlsx 并下载（005 计划 6.2；FR-070～FR-073）：用页面上已取到的同一份数据写，不再取数，所以文件与屏幕逐项相同（AC9）。

import { createSheetWriter } from './xlsx.mjs';
import { statementSheet, exportDoneText } from './statement-text.mjs';
import { localMinute } from './format.mjs';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** 生成文件并触发下载；返回完成提示文字。导出时间取浏览器当前时刻，按苗圃所在地时区写到分钟（A-6）。 */
export function downloadStatement(statement, me) {
  const sheet = statementSheet(statement, { exportedAt: localMinute(new Date(), statement.timeZone), exporterName: me.account.name });
  const writer = createSheetWriter(sheet.header, { widths: sheet.widths, preamble: sheet.preamble });
  for (const row of sheet.rows) writer.addRow(row.cells, { style: row.style });
  const blob = new Blob(writer.toBlobParts(sheet.sheetName), { type: XLSX_TYPE });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sheet.fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return exportDoneText(sheet.fileName, statement);
}
