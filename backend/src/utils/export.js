import PDFDocument from 'pdfkit';
import writeXlsxFile from 'write-excel-file/node';

// Nilai string ditulis sebagai teks, bukan formula.
export function toXlsx({ columns, rows }) {
  const header = columns.map((value) => ({ value, fontWeight: 'bold' }));
  const body = rows.map((row) =>
    row.map((v) => (v === null ? null : { value: v, type: typeof v === 'number' ? Number : String })),
  );
  return writeXlsxFile([header, ...body], { columns: columns.map(() => ({ width: 18 })) }).toBuffer();
}

export function toPdf({ title, columns, rows }, period) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.fontSize(14).text(title);
    doc.fontSize(9).text(`${period} | ${rows.length} baris`).moveDown();
    doc.fontSize(8);
    doc.table({ data: [columns, ...rows.map((r) => r.map((v) => String(v ?? '-')))] });
    doc.end();
  });
}
