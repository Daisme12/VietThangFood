import * as zlib from 'zlib';

/**
 * Trích xuất text bảng từ file .xlsx hoặc .csv bằng thuần Node.js (không cần cài thêm thư viện ngoài).
 * Hỗ trợ đọc sharedStrings + tất cả các sheet XML bên trong file ZIP .xlsx.
 */
function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function readZipEntries(buffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  // Tìm End of Central Directory (EOCD) signature: 0x06054b50
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return entries;

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  let cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  for (let i = 0; i < totalEntries; i++) {
    if (cdOffset + 46 > buffer.length || buffer.readUInt32LE(cdOffset) !== 0x02014b50) {
      break;
    }
    const compressionMethod = buffer.readUInt16LE(cdOffset + 10);
    const compressedSize = buffer.readUInt32LE(cdOffset + 20);
    const nameLen = buffer.readUInt16LE(cdOffset + 28);
    const extraLen = buffer.readUInt16LE(cdOffset + 30);
    const commentLen = buffer.readUInt16LE(cdOffset + 32);
    const localHeaderOffset = buffer.readUInt32LE(cdOffset + 42);
    const fileName = buffer.toString('utf8', cdOffset + 46, cdOffset + 46 + nameLen);

    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (
      localHeaderOffset + 30 <= buffer.length &&
      buffer.readUInt32LE(localHeaderOffset) === 0x04034b50
    ) {
      const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
      const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const rawData = buffer.subarray(dataStart, dataStart + compressedSize);
      try {
        if (compressionMethod === 0) {
          entries.set(fileName, rawData);
        } else if (compressionMethod === 8) {
          entries.set(fileName, zlib.inflateRawSync(rawData));
        }
      } catch {
        // Bỏ qua entry lỗi
      }
    }
  }
  return entries;
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si[^>]*>([\s\S]*?)<\/si>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const inner = siMatch[1];
    const tRegex = /<t[^>]*>([\s\S]*?)<\/t>/g;
    let tMatch: RegExpExecArray | null;
    const parts: string[] = [];
    while ((tMatch = tRegex.exec(inner)) !== null) {
      parts.push(decodeXmlEntities(tMatch[1]));
    }
    strings.push(parts.join(''));
  }
  return strings;
}

function parseWorksheetRows(xml: string, sharedStrings: string[]): string[] {
  const lines: string[] = [];
  const rowRegex = /<row[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRegex.exec(xml)) !== null) {
    const rowContent = rowMatch[1];
    const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let cellMatch: RegExpExecArray | null;
    const cells: string[] = [];
    while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
      const attrs = cellMatch[1];
      const body = cellMatch[2];
      const typeMatch = /\bt="([^"]+)"/.exec(attrs);
      const cellType = typeMatch ? typeMatch[1] : '';

      let val = '';
      if (cellType === 's') {
        const vMatch = /<v[^>]*>([\s\S]*?)<\/v>/.exec(body);
        if (vMatch) {
          const idx = Number(vMatch[1]);
          val = sharedStrings[idx] ?? '';
        }
      } else if (cellType === 'inlineStr') {
        const tMatch = /<t[^>]*>([\s\S]*?)<\/t>/.exec(body);
        val = tMatch ? decodeXmlEntities(tMatch[1]) : '';
      } else {
        const vMatch = /<v[^>]*>([\s\S]*?)<\/v>/.exec(body);
        val = vMatch ? decodeXmlEntities(vMatch[1]) : '';
      }
      const cleaned = val.replace(/\s+/g, ' ').trim();
      if (cleaned) cells.push(cleaned);
    }
    if (cells.length > 0) {
      lines.push(cells.join(' | '));
    }
  }
  return lines;
}

export function extractSpreadsheetTextFromBuffer(
  buffer: Buffer,
  fileName?: string | null,
): string {
  const lower = (fileName || '').toLowerCase();
  if (lower.endsWith('.csv')) {
    return buffer.toString('utf8').slice(0, 15000);
  }

  // .xlsx (ZIP format bắt đầu bằng PK)
  if (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
    const entries = readZipEntries(buffer);
    const ssBuf = entries.get('xl/sharedStrings.xml');
    const sharedStrings = ssBuf ? parseSharedStrings(ssBuf.toString('utf8')) : [];

    const sheetNames = Array.from(entries.keys())
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort();

    const sections: string[] = [];
    sheetNames.forEach((sheetKey, idx) => {
      const sheetBuf = entries.get(sheetKey);
      if (!sheetBuf) return;
      const rows = parseWorksheetRows(sheetBuf.toString('utf8'), sharedStrings);
      if (rows.length > 0) {
        sections.push(`--- Sheet ${idx + 1} ---\n${rows.join('\n')}`);
      }
    });

    if (sections.length > 0) {
      return sections.join('\n\n').slice(0, 20000);
    }
  }

  return '';
}
