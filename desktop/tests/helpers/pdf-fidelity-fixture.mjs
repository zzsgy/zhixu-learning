/** A real, tiny PDF with an ordinary paragraph and a source code panel. No external tool needed. */
export function createPdfFidelityFixture({ blank = false } = {}) {
  const content = blank ? "" : [
    "BT /F1 12 Tf 50 735 Td (Ordinary paragraph: Word2Vec and vectors are prose, not source code.) Tj",
    "0 -20 Td (Keep original content and shared reading fonts when importing this document.) Tj ET",
    "0.95 g 45 540 510 130 re f 0 g",
    "BT /F2 11 Tf 55 645 Td (query = \"refund\") Tj",
    "0 -18 Td (# results = [) Tj",
    "0 -18 Td (# \"refund policy stays inside the source panel\",) Tj",
    "0 -18 Td (# ]) Tj",
    "0 -18 Td (answer = results) Tj ET",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>",
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
  ];
  let result = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(result));
    result += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(result);
  result += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  result += offsets.slice(1).map(offset => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  result += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(result);
}
