/**
 * QR code generation, entirely in the browser (the TOTP secret never goes to a third-party
 * image service). Uses `qrcode-generator` (MIT, zero dependencies) for the matrix only; the
 * <QrCode/> component draws it as SVG paths — no HTML strings, no canvas.
 */
import qrcode from 'qrcode-generator';

export interface QrMatrix {
  size: number;
  /** `rows[y][x]` is true for a dark module. */
  rows: boolean[][];
}

/** Encode `text` (byte mode, error correction M, smallest fitting version). */
export function qrMatrix(text: string): QrMatrix {
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const size = qr.getModuleCount();
  const rows: boolean[][] = [];
  for (let y = 0; y < size; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < size; x++) row.push(qr.isDark(y, x));
    rows.push(row);
  }
  return { size, rows };
}

/** One SVG path (`M x y h w v1 h-w z` per horizontal run of dark modules). */
export function qrPath(matrix: QrMatrix): string {
  const parts: string[] = [];
  for (let y = 0; y < matrix.size; y++) {
    let x = 0;
    const row = matrix.rows[y] ?? [];
    while (x < matrix.size) {
      if (!row[x]) {
        x++;
        continue;
      }
      let end = x;
      while (end < matrix.size && row[end]) end++;
      parts.push(`M${x} ${y}h${end - x}v1h-${end - x}z`);
      x = end;
    }
  }
  return parts.join('');
}
