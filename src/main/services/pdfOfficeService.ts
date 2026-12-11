import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { app, nativeImage } from 'electron';
import { degrees, PDFDocument } from 'pdf-lib';
import { tr } from '../../shared/i18n';
import type { PdfToolResult, ResolvedLanguage } from '../../shared/types';

const execFileAsync = promisify(execFile);

function timestampTag(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function uniquePath(dir: string, baseName: string, ext: string): Promise<string> {
  const cleanExt = ext.startsWith('.') ? ext : `.${ext}`;
  let candidate = path.join(dir, `${baseName}${cleanExt}`);
  for (let i = 1; i <= 99; i++) {
    try {
      await fs.access(candidate);
      candidate = path.join(dir, `${baseName}-${i}${cleanExt}`);
    } catch {
      return candidate;
    }
  }
  return path.join(dir, `${baseName}-${Date.now()}${cleanExt}`);
}

/** Parse 1-based page range strings like "1-3, 5, 7-8" into 0-based page indices. */
export function parsePageIndices(expr: string, totalPages: number): number[] {
  const raw = expr.trim().toLowerCase();
  if (!raw || raw === 'all') {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const out: number[] = [];
  for (const token of raw.split(/[,;\s]+/)) {
    if (!token) continue;
    const rangeMatch = token.match(/^(\d+)-(\d+)$/);
    if (rangeMatch) {
      const a = Math.max(1, Math.min(totalPages, Number.parseInt(rangeMatch[1], 10)));
      const b = Math.max(1, Math.min(totalPages, Number.parseInt(rangeMatch[2], 10)));
      const step = a <= b ? 1 : -1;
      for (let p = a; step > 0 ? p <= b : p >= b; p += step) {
        out.push(p - 1);
      }
    } else if (/^\d+$/.test(token)) {
      const p = Number.parseInt(token, 10);
      if (p >= 1 && p <= totalPages) out.push(p - 1);
    }
  }
  return out;
}

export class PdfOfficeService {
  /** Convert 1+ images (PNG, JPG, WebP, BMP) into a single offline PDF saved beside first image. */
  public async imagesToPdf(imagePaths: string[], lang: ResolvedLanguage): Promise<PdfToolResult> {
    if (!Array.isArray(imagePaths) || imagePaths.length === 0) {
      return { ok: false, message: tr(lang, 'Chưa chọn tệp ảnh nào', 'No image files selected') };
    }
    try {
      const pdf = await PDFDocument.create();
      let embeddedCount = 0;

      for (const imgPath of imagePaths) {
        const ext = path.extname(imgPath).toLowerCase();
        const rawBuf = await fs.readFile(imgPath);
        let embedded;
        try {
          if (ext === '.jpg' || ext === '.jpeg') {
            embedded = await pdf.embedJpg(rawBuf);
          } else if (ext === '.png') {
            embedded = await pdf.embedPng(rawBuf);
          } else {
            const ni = nativeImage.createFromBuffer(rawBuf);
            if (ni.isEmpty()) continue;
            embedded = await pdf.embedPng(ni.toPNG());
          }
        } catch {
          // Fallback for misnamed extensions (e.g. PNG bytes saved as .jpg, or exotic JPEG/WebP)
          const ni = nativeImage.createFromBuffer(rawBuf);
          if (ni.isEmpty()) continue;
          embedded = await pdf.embedPng(ni.toPNG());
        }
        const { width, height } = embedded.scale(1);
        const page = pdf.addPage([width, height]);
        page.drawImage(embedded, { x: 0, y: 0, width, height });
        embeddedCount += 1;
      }

      if (embeddedCount === 0) {
        return {
          ok: false,
          message: tr(lang, 'Không đọc được định dạng ảnh đã chọn', 'Could not decode selected images'),
        };
      }

      const outDir = path.dirname(imagePaths[0]) || app.getPath('desktop');
      const stem = path.basename(imagePaths[0], path.extname(imagePaths[0]));
      const outPath = await uniquePath(
        outDir,
        imagePaths.length === 1 ? `${stem}` : `${stem}-combined-${timestampTag()}`,
        '.pdf',
      );
      const pdfBytes = await pdf.save({ useObjectStreams: true });
      await fs.writeFile(outPath, pdfBytes);

      return {
        ok: true,
        outputPaths: [outPath],
        pageCount: embeddedCount,
        message: tr(
          lang,
          `Đã tạo PDF (${embeddedCount} trang): ${path.basename(outPath)}`,
          `Created PDF (${embeddedCount} pages): ${path.basename(outPath)}`,
        ),
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : tr(lang, 'Lỗi chuyển ảnh sang PDF', 'Image to PDF failed'),
      };
    }
  }

  /** Merge 2+ PDF files into one offline PDF. */
  public async mergePdfs(pdfPaths: string[], lang: ResolvedLanguage): Promise<PdfToolResult> {
    if (!Array.isArray(pdfPaths) || pdfPaths.length < 2) {
      return {
        ok: false,
        message: tr(lang, 'Chọn ít nhất 2 tệp PDF để gộp', 'Select at least 2 PDF files to merge'),
      };
    }
    try {
      const merged = await PDFDocument.create();
      for (const p of pdfPaths) {
        const bytes = await fs.readFile(p);
        const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const pages = await merged.copyPages(src, src.getPageIndices());
        for (const pg of pages) merged.addPage(pg);
      }

      const outDir = path.dirname(pdfPaths[0]) || app.getPath('desktop');
      const outPath = await uniquePath(outDir, `axiom-merged-${timestampTag()}`, '.pdf');
      const outBytes = await merged.save({ useObjectStreams: true });
      await fs.writeFile(outPath, outBytes);

      return {
        ok: true,
        outputPaths: [outPath],
        pageCount: merged.getPageCount(),
        message: tr(
          lang,
          `Đã gộp ${pdfPaths.length} PDF (${merged.getPageCount()} trang): ${path.basename(outPath)}`,
          `Merged ${pdfPaths.length} PDFs (${merged.getPageCount()} pages): ${path.basename(outPath)}`,
        ),
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : tr(lang, 'Lỗi gộp PDF', 'Merge PDF failed'),
      };
    }
  }

  /** Split a PDF by range (e.g. "1-3, 5") or split every page into separate PDF files when range is empty. */
  public async splitPdf(
    pdfPath: string,
    rangeExpr: string,
    lang: ResolvedLanguage,
  ): Promise<PdfToolResult> {
    if (!pdfPath) {
      return { ok: false, message: tr(lang, 'Chưa chọn tệp PDF', 'No PDF file selected') };
    }
    try {
      const bytes = await fs.readFile(pdfPath);
      const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const total = src.getPageCount();
      const outDir = path.dirname(pdfPath) || app.getPath('desktop');
      const stem = path.basename(pdfPath, path.extname(pdfPath));
      const trimmed = rangeExpr.trim();

      if (!trimmed || trimmed.toLowerCase() === 'each') {
        const outputPaths: string[] = [];
        for (let i = 0; i < total; i++) {
          const single = await PDFDocument.create();
          const [pg] = await single.copyPages(src, [i]);
          single.addPage(pg);
          const outPath = await uniquePath(outDir, `${stem}-page-${i + 1}`, '.pdf');
          await fs.writeFile(outPath, await single.save({ useObjectStreams: true }));
          outputPaths.push(outPath);
        }
        return {
          ok: true,
          outputPaths,
          pageCount: total,
          message: tr(
            lang,
            `Đã tách thành ${outputPaths.length} tệp PDF riêng`,
            `Split into ${outputPaths.length} separate PDF files`,
          ),
        };
      }

      const indices = parsePageIndices(trimmed, total);
      if (indices.length === 0) {
        return {
          ok: false,
          message: tr(
            lang,
            `Khoảng trang không hợp lệ (tệp có ${total} trang)`,
            `Invalid page range (PDF has ${total} pages)`,
          ),
        };
      }

      const extracted = await PDFDocument.create();
      const pages = await extracted.copyPages(src, indices);
      for (const pg of pages) extracted.addPage(pg);
      const outPath = await uniquePath(outDir, `${stem}-split-${timestampTag()}`, '.pdf');
      await fs.writeFile(outPath, await extracted.save({ useObjectStreams: true }));

      return {
        ok: true,
        outputPaths: [outPath],
        pageCount: extracted.getPageCount(),
        message: tr(
          lang,
          `Đã trích xuất ${extracted.getPageCount()}/${total} trang: ${path.basename(outPath)}`,
          `Extracted ${extracted.getPageCount()}/${total} pages: ${path.basename(outPath)}`,
        ),
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : tr(lang, 'Lỗi tách PDF', 'Split PDF failed'),
      };
    }
  }

  /** Reorder/delete pages and optionally rotate all kept pages by 90/180/270 degrees. */
  public async reorderRotatePdf(
    pdfPath: string,
    pageOrderExpr: string,
    rotateDeg: number,
    lang: ResolvedLanguage,
  ): Promise<PdfToolResult> {
    if (!pdfPath) {
      return { ok: false, message: tr(lang, 'Chưa chọn tệp PDF', 'No PDF file selected') };
    }
    try {
      const bytes = await fs.readFile(pdfPath);
      const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const total = src.getPageCount();
      const indices = parsePageIndices(pageOrderExpr || 'all', total);
      if (indices.length === 0) {
        return {
          ok: false,
          message: tr(lang, `Thứ tự trang không hợp lệ (tệp có ${total} trang)`, `Invalid page order (${total} pages)`),
        };
      }

      const outDoc = await PDFDocument.create();
      const pages = await outDoc.copyPages(src, indices);
      const normRot = ((Math.round(rotateDeg / 90) * 90) % 360 + 360) % 360;
      for (const pg of pages) {
        if (normRot !== 0) {
          const cur = pg.getRotation().angle;
          pg.setRotation(degrees((cur + normRot) % 360));
        }
        outDoc.addPage(pg);
      }

      const outDir = path.dirname(pdfPath) || app.getPath('desktop');
      const stem = path.basename(pdfPath, path.extname(pdfPath));
      const outPath = await uniquePath(outDir, `${stem}-organized-${timestampTag()}`, '.pdf');
      await fs.writeFile(outPath, await outDoc.save({ useObjectStreams: true }));

      return {
        ok: true,
        outputPaths: [outPath],
        pageCount: outDoc.getPageCount(),
        message: tr(
          lang,
          `Đã sắp xếp/xoay ${outDoc.getPageCount()} trang: ${path.basename(outPath)}`,
          `Organized/rotated ${outDoc.getPageCount()} pages: ${path.basename(outPath)}`,
        ),
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : tr(lang, 'Lỗi sắp xếp PDF', 'Organize PDF failed'),
      };
    }
  }

  /** Optimize & strip metadata from a PDF offline using object streams. */
  public async optimizePdf(pdfPath: string, lang: ResolvedLanguage): Promise<PdfToolResult> {
    if (!pdfPath) {
      return { ok: false, message: tr(lang, 'Chưa chọn tệp PDF', 'No PDF file selected') };
    }
    try {
      const origBytes = await fs.readFile(pdfPath);
      const src = await PDFDocument.load(origBytes, { ignoreEncryption: true });
      const clean = await PDFDocument.create();
      const pages = await clean.copyPages(src, src.getPageIndices());
      for (const pg of pages) clean.addPage(pg);
      clean.setProducer('Axiom Island');
      clean.setCreator('');
      clean.setTitle('');
      clean.setAuthor('');

      const outBytes = await clean.save({ useObjectStreams: true, addDefaultPage: false });
      const outDir = path.dirname(pdfPath) || app.getPath('desktop');
      const stem = path.basename(pdfPath, path.extname(pdfPath));
      const outPath = await uniquePath(outDir, `${stem}-compact`, '.pdf');
      await fs.writeFile(outPath, outBytes);

      const savedPct =
        origBytes.length > 0
          ? Math.max(0, Math.round(((origBytes.length - outBytes.length) / origBytes.length) * 100))
          : 0;
      const kbAfter = Math.max(1, Math.round(outBytes.length / 1024));

      return {
        ok: true,
        outputPaths: [outPath],
        pageCount: clean.getPageCount(),
        message: tr(
          lang,
          `Đã tối ưu PDF (${kbAfter} KB, giảm ${savedPct}%): ${path.basename(outPath)}`,
          `Optimized PDF (${kbAfter} KB, -${savedPct}%): ${path.basename(outPath)}`,
        ),
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : tr(lang, 'Lỗi nén PDF', 'Optimize PDF failed'),
      };
    }
  }

  /** Convert Word / Excel / PowerPoint files to PDF offline via LibreOffice or Windows MS Office COM. */
  public async officeToPdf(officePath: string, lang: ResolvedLanguage): Promise<PdfToolResult> {
    if (!officePath) {
      return { ok: false, message: tr(lang, 'Chưa chọn tệp Office', 'No Office file selected') };
    }
    const ext = path.extname(officePath).toLowerCase();
    const outDir = path.dirname(officePath) || app.getPath('desktop');
    const stem = path.basename(officePath, ext);
    const expectedOut = path.join(outDir, `${stem}.pdf`);

    // 1) Try LibreOffice headless first (cross-platform Windows / macOS / Linux)
    const sofficeCandidates =
      process.platform === 'win32'
        ? [
            'soffice',
            'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
            'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
          ]
        : process.platform === 'darwin'
          ? ['soffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice']
          : ['soffice', 'libreoffice'];

    for (const bin of sofficeCandidates) {
      try {
        await execFileAsync(bin, ['--headless', '--convert-to', 'pdf', '--outdir', outDir, officePath], {
          timeout: 35_000,
          windowsHide: true,
        });
        await fs.access(expectedOut);
        return {
          ok: true,
          outputPaths: [expectedOut],
          message: tr(
            lang,
            `Đã chuyển sang PDF (LibreOffice): ${path.basename(expectedOut)}`,
            `Converted to PDF (LibreOffice): ${path.basename(expectedOut)}`,
          ),
        };
      } catch {
        // Try next candidate
      }
    }

    // 2) Fallback on Windows: native Microsoft Office COM automation via PowerShell
    if (process.platform === 'win32') {
      const outPath = await uniquePath(outDir, stem, '.pdf');
      const psEsc = (s: string) => s.replace(/'/g, "''");
      let psScript = '';
      if (ext === '.doc' || ext === '.docx' || ext === '.rtf') {
        psScript = `$w = New-Object -ComObject Word.Application; $w.Visible = $false; try { $d = $w.Documents.Open('${psEsc(officePath)}', $false, $true); $d.ExportAsFixedFormat('${psEsc(outPath)}', 17); $d.Close($false) } finally { $w.Quit() }`;
      } else if (ext === '.xls' || ext === '.xlsx') {
        psScript = `$e = New-Object -ComObject Excel.Application; $e.Visible = $false; $e.DisplayAlerts = $false; try { $b = $e.Workbooks.Open('${psEsc(officePath)}', 0, $true); $b.ExportAsFixedFormat(0, '${psEsc(outPath)}'); $b.Close($false) } finally { $e.Quit() }`;
      } else if (ext === '.ppt' || ext === '.pptx') {
        psScript = `$p = New-Object -ComObject PowerPoint.Application; try { $pr = $p.Presentations.Open('${psEsc(officePath)}', $true, $false, $false); $pr.SaveAs('${psEsc(outPath)}', 32); $pr.Close() } finally { $p.Quit() }`;
      }

      if (psScript) {
        try {
          // Use -EncodedCommand (UTF-16LE Base64) so Vietnamese & Unicode paths never get mangled
          const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
          await execFileAsync(
            'powershell.exe',
            ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
            { timeout: 40_000, windowsHide: true },
          );
          await fs.access(outPath);
          return {
            ok: true,
            outputPaths: [outPath],
            message: tr(
              lang,
              `Đã chuyển sang PDF (MS Office): ${path.basename(outPath)}`,
              `Converted to PDF (MS Office): ${path.basename(outPath)}`,
            ),
          };
        } catch {
          // Fall through to helpful message
        }
      }
    }

    return {
      ok: false,
      message: tr(
        lang,
        'Cần cài sẵn LibreOffice hoặc Microsoft Office trên máy để chuyển Office sang PDF offline',
        'Install LibreOffice or Microsoft Office locally for offline Office-to-PDF conversion',
      ),
    };
  }
}
