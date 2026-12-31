import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import {
  APP_NAME,
  computeMilkAmountPaise,
  formatBusinessDate,
  formatFilenameMonth,
  formatIndianPhone,
  formatInr,
  formatLitres,
  formatMonthLabel,
  formatSessionLabel,
  type BillDTO,
  type MilkSession,
} from '@raithupaladairy/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.resolve(__dirname, '../../assets');
const FONTS_DIR = path.join(ASSETS_DIR, 'fonts');
const LOGO_PATH = path.join(ASSETS_DIR, 'logo-256.png');

const FONT_REGULAR = path.join(FONTS_DIR, 'NotoSans-Regular.ttf');
const FONT_BOLD = path.join(FONTS_DIR, 'NotoSans-Bold.ttf');
const FONT_TE_REGULAR = path.join(FONTS_DIR, 'NotoSansTelugu-Regular.ttf');
const FONT_TE_BOLD = path.join(FONTS_DIR, 'NotoSansTelugu-Bold.ttf');

const TELUGU_RUN_REGEX = /([\u0C00-\u0C7F]+|[^\u0C00-\u0C7F]+)/g;
const HAS_TELUGU_REGEX = /[\u0C00-\u0C7F]/;

const BUSINESS_OVERVIEW =
  'RaithuPalaDairy is a local dairy in Andhra Pradesh that cares for our own buffaloes and partners with nearby farmers to bring pure milk to households every morning and evening. We keep every litre and every rupee open and easy to check on your phone, so families and farmers always know where things stand.';

export interface BillPdfEntry {
  date: string;
  session: MilkSession;
  quantityMl: number;
}

export interface BillPdfPayload {
  customerName: string;
  customerPhone: string;
  customerCode?: string | null;
  bill: BillDTO;
  entries: BillPdfEntry[];
}

export function buildBillPdfFilename(customerName: string, month: string): {
  filename: string;
  asciiFallback: string;
} {
  const monthPart = formatFilenameMonth(month);
  const cleaned = customerName
    .trim()
    .replace(/[\\/:*?"<>|\r\n]+/g, '')
    .replace(/\s+/g, '');
  const safeName = cleaned.length > 0 ? cleaned : 'Customer';

  const asciiBase = safeName
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/[^A-Za-z0-9_-]/g, '');
  const asciiFallback = `${asciiBase.length > 0 ? asciiBase : 'Customer'}-${monthPart}.pdf`;
  return {
    filename: `${safeName}-${monthPart}.pdf`,
    asciiFallback,
  };
}

function writeMixedText(
  doc: PDFKit.PDFDocument,
  text: string,
  options: {
    x?: number;
    y?: number;
    width?: number;
    align?: 'left' | 'center' | 'right';
    bold?: boolean;
    fontSize?: number;
    color?: string;
  } = {},
) {
  const fontSize = options.fontSize ?? 10;
  const color = options.color ?? '#2F4F2F';
  const bold = options.bold ?? false;
  const latinFont = bold ? 'NotoBold' : 'NotoRegular';
  const teFont = bold ? 'NotoTeluguBold' : 'NotoTeluguRegular';

  doc.fontSize(fontSize).fillColor(color);
  const parts = text.match(TELUGU_RUN_REGEX) ?? [text];

  if (parts.length === 1) {
    doc.font(HAS_TELUGU_REGEX.test(parts[0]!) ? teFont : latinFont);
    if (options.x !== undefined && options.y !== undefined) {
      doc.text(parts[0]!, options.x, options.y, {
        width: options.width,
        align: options.align,
      });
    } else {
      doc.text(parts[0]!, { width: options.width, align: options.align });
    }
    return;
  }

  parts.forEach((part, idx) => {
    const isLast = idx === parts.length - 1;
    doc.font(HAS_TELUGU_REGEX.test(part) ? teFont : latinFont);
    if (idx === 0 && options.x !== undefined && options.y !== undefined) {
      doc.text(part, options.x, options.y, {
        width: options.width,
        align: options.align,
        continued: !isLast,
      });
    } else {
      doc.text(part, {
        continued: !isLast,
      });
    }
  });
}

function statusDisplayLabel(status: BillDTO['paymentStatus']): string {
  if (status === 'paid') return 'Paid';
  if (status === 'partially_paid') return 'Partially paid';
  return 'Unpaid';
}

export async function generateBillPdfBuffer(payload: BillPdfPayload): Promise<Buffer> {
  if (
    !fs.existsSync(FONT_REGULAR) ||
    !fs.existsSync(FONT_BOLD) ||
    !fs.existsSync(FONT_TE_REGULAR) ||
    !fs.existsSync(FONT_TE_BOLD)
  ) {
    throw new Error('Bundled Noto Sans / Noto Sans Telugu PDF fonts are missing in assets/fonts/');
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      info: {
        Title: `${APP_NAME} Bill - ${payload.bill.month}`,
        Author: APP_NAME,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.registerFont('NotoRegular', FONT_REGULAR);
    doc.registerFont('NotoBold', FONT_BOLD);
    doc.registerFont('NotoTeluguRegular', FONT_TE_REGULAR);
    doc.registerFont('NotoTeluguBold', FONT_TE_BOLD);

    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const left = doc.page.margins.left;
    const { bill } = payload;
    const monthLabel = formatMonthLabel(bill.month, true);

    // Header band
    doc.rect(left, doc.y, pageWidth, 64).fill('#4F7942');
    const headerTop = doc.y;
    const hasLogo = fs.existsSync(LOGO_PATH);
    let headerTextX = left + 16;
    if (hasLogo) {
      doc.roundedRect(left + 12, headerTop + 8, 48, 48, 8).fill('#FAF8F3');
      doc.image(LOGO_PATH, left + 14, headerTop + 10, { fit: [44, 44], align: 'center', valign: 'center' });
      headerTextX = left + 70;
    }
    writeMixedText(doc, APP_NAME, {
      x: headerTextX,
      y: headerTop + 12,
      fontSize: 20,
      bold: true,
      color: '#FFFFFF',
    });
    writeMixedText(doc, `Monthly Milk Bill · ${monthLabel}`, {
      x: headerTextX,
      y: headerTop + 38,
      fontSize: 10,
      color: '#EDF3E4',
    });
    doc.y = headerTop + 74;

    // Two-sentence business overview
    writeMixedText(doc, BUSINESS_OVERVIEW, {
      x: left,
      y: doc.y,
      width: pageWidth,
      fontSize: 8.5,
      color: '#42493E',
    });
    doc.moveDown(0.8);

    // Customer details box
    const boxY = doc.y;
    doc.rect(left, boxY, pageWidth, 58).fillAndStroke('#FAF8F3', '#C2C9BB');
    writeMixedText(doc, 'Customer', {
      x: left + 12,
      y: boxY + 8,
      fontSize: 8,
      bold: true,
      color: '#73796D',
    });
    writeMixedText(
      doc,
      payload.customerCode
        ? `${payload.customerName} (${payload.customerCode})`
        : payload.customerName,
      {
      x: left + 12,
      y: boxY + 20,
      width: pageWidth * 0.55,
      fontSize: 12,
      bold: true,
      color: '#2F4F2F',
      },
    );
    writeMixedText(doc, formatIndianPhone(payload.customerPhone), {
      x: left + 12,
      y: boxY + 38,
      fontSize: 9.5,
      color: '#42493E',
    });

    writeMixedText(doc, 'Billing Month', {
      x: left + pageWidth * 0.62,
      y: boxY + 8,
      width: pageWidth * 0.34,
      align: 'right',
      fontSize: 8,
      bold: true,
      color: '#73796D',
    });
    writeMixedText(doc, monthLabel, {
      x: left + pageWidth * 0.62,
      y: boxY + 20,
      width: pageWidth * 0.34,
      align: 'right',
      fontSize: 11,
      bold: true,
      color: '#2F4F2F',
    });
    writeMixedText(
      doc,
      `Rate: ${formatInr(bill.priceSnapshotPaise)} / L · ${statusDisplayLabel(bill.paymentStatus)}`,
      {
        x: left + pageWidth * 0.5,
        y: boxY + 38,
        width: pageWidth * 0.46,
        align: 'right',
        fontSize: 9,
        color: '#42493E',
      },
    );
    doc.y = boxY + 72;

    // Day-wise entries table header
    const colDate = left;
    const colSession = left + 130;
    const colQty = left + 240;
    const colRate = left + 335;
    const colAmt = left + 425;
    const amtWidth = pageWidth - 425;

    const drawTableHeader = () => {
      const hy = doc.y;
      doc.rect(left, hy, pageWidth, 24).fill('#F1E9D6');
      writeMixedText(doc, 'Date', { x: colDate + 8, y: hy + 6, fontSize: 9, bold: true });
      writeMixedText(doc, 'Session', { x: colSession, y: hy + 6, fontSize: 9, bold: true });
      writeMixedText(doc, 'Quantity', { x: colQty, y: hy + 6, fontSize: 9, bold: true });
      writeMixedText(doc, 'Price / L', {
        x: colRate,
        y: hy + 6,
        width: 80,
        align: 'right',
        fontSize: 9,
        bold: true,
      });
      writeMixedText(doc, 'Amount', {
        x: colAmt,
        y: hy + 6,
        width: amtWidth - 8,
        align: 'right',
        fontSize: 9,
        bold: true,
      });
      doc.y = hy + 24;
    };

    drawTableHeader();

    if (payload.entries.length === 0) {
      const ry = doc.y;
      doc.rect(left, ry, pageWidth, 26).stroke('#E4E2DD');
      writeMixedText(doc, 'No milk entries recorded in this month.', {
        x: left + 8,
        y: ry + 7,
        fontSize: 9,
        color: '#73796D',
      });
      doc.y = ry + 26;
    } else {
      for (let i = 0; i < payload.entries.length; i++) {
        if (doc.y > doc.page.height - 160) {
          doc.addPage();
          drawTableHeader();
        }
        const entry = payload.entries[i]!;
        const ry = doc.y;
        if (i % 2 === 1) {
          doc.rect(left, ry, pageWidth, 22).fill('#FEFCF7');
        }
        doc
          .moveTo(left, ry + 22)
          .lineTo(left + pageWidth, ry + 22)
          .strokeColor('#E4E2DD')
          .lineWidth(0.5)
          .stroke();

        const amountPaise = computeMilkAmountPaise(entry.quantityMl, bill.priceSnapshotPaise);
        writeMixedText(doc, formatBusinessDate(entry.date), {
          x: colDate + 8,
          y: ry + 5,
          fontSize: 9,
        });
        writeMixedText(doc, formatSessionLabel(entry.session), {
          x: colSession,
          y: ry + 5,
          fontSize: 9,
        });
        writeMixedText(doc, formatLitres(entry.quantityMl), {
          x: colQty,
          y: ry + 5,
          fontSize: 9,
        });
        writeMixedText(doc, formatInr(bill.priceSnapshotPaise), {
          x: colRate,
          y: ry + 5,
          width: 80,
          align: 'right',
          fontSize: 9,
          color: '#42493E',
        });
        writeMixedText(doc, formatInr(amountPaise), {
          x: colAmt,
          y: ry + 5,
          width: amtWidth - 8,
          align: 'right',
          fontSize: 9,
          bold: true,
        });
        doc.y = ry + 22;
      }
    }

    doc.moveDown(1);

    // Totals summary box
    if (doc.y > doc.page.height - 170) {
      doc.addPage();
    }
    const sumWidth = 260;
    const sumLeft = left + pageWidth - sumWidth;
    const sumTop = doc.y;
    const rowHeight = 20;

    const summaryRows: { label: string; value: string; bold?: boolean; color?: string }[] = [
      { label: 'Total milk', value: formatLitres(bill.totalMl) },
      { label: 'Milk charges', value: formatInr(bill.milkChargesPaise) },
      {
        label: 'Previous balance due',
        value: formatInr(bill.previousDuePaise),
        color: bill.previousDuePaise > 0 ? '#B3402F' : '#42493E',
      },
      {
        label: 'Advance applied',
        value: bill.advanceAppliedPaise > 0 ? `- ${formatInr(bill.advanceAppliedPaise)}` : '₹0',
        color: bill.advanceAppliedPaise > 0 ? '#4F7942' : '#42493E',
      },
      {
        label: 'Final bill amount',
        value: formatInr(bill.finalAmountPaise),
        bold: true,
        color: '#2F4F2F',
      },
      {
        label: 'Paid for this month',
        value: formatInr(bill.paidForMonthPaise),
        color: '#4F7942',
      },
      {
        label: bill.finalAmountPaise - bill.paidForMonthPaise < 0 ? 'Advance carried' : 'Balance remaining',
        value: formatInr(Math.abs(bill.finalAmountPaise - bill.paidForMonthPaise)),
        bold: true,
        color: bill.finalAmountPaise - bill.paidForMonthPaise > 0 ? '#B3402F' : '#4F7942',
      },
    ];

    const boxHeight = summaryRows.length * rowHeight + 16;
    doc.rect(sumLeft, sumTop, sumWidth, boxHeight).fillAndStroke('#FAF8F3', '#C2C9BB');

    summaryRows.forEach((row, idx) => {
      const y = sumTop + 8 + idx * rowHeight;
      if (idx === 4) {
        doc
          .moveTo(sumLeft + 10, y - 3)
          .lineTo(sumLeft + sumWidth - 10, y - 3)
          .strokeColor('#C2C9BB')
          .lineWidth(0.75)
          .stroke();
      }
      writeMixedText(doc, row.label, {
        x: sumLeft + 12,
        y,
        width: 140,
        fontSize: row.bold ? 10 : 9,
        bold: row.bold,
        color: row.color ?? '#42493E',
      });
      writeMixedText(doc, row.value, {
        x: sumLeft + 150,
        y,
        width: sumWidth - 162,
        align: 'right',
        fontSize: row.bold ? 10 : 9,
        bold: row.bold,
        color: row.color ?? '#2F4F2F',
      });
    });

    doc.end();
  });
}

export interface FarmerSlipEntry {
  date: string;
  session: MilkSession;
  quantityMl: number;
  lactometer: number;
  thermometer: number;
  pricePaisePerLitre: number;
  amountPaise: number;
}

export interface FarmerSlipPayment {
  paidOn: string;
  method: string;
  amountPaise: number;
  reference: string | null;
}

export interface FarmerSlipPdfPayload {
  farmerName: string;
  farmerPhone: string;
  month: string;
  totalMl: number;
  morningMl: number;
  eveningMl: number;
  avgLactometer: number | null;
  earnedPaise: number;
  paidPaise: number;
  remainingPaise: number;
  entries: FarmerSlipEntry[];
  payments: FarmerSlipPayment[];
}

export function buildFarmerSlipFilename(farmerName: string, month: string): {
  filename: string;
  asciiFallback: string;
} {
  const monthPart = formatFilenameMonth(month);
  const cleaned = farmerName
    .trim()
    .replace(/[\\/:*?"<>|\r\n]+/g, '')
    .replace(/\s+/g, '');
  const safeName = cleaned.length > 0 ? cleaned : 'Farmer';
  const asciiBase = safeName
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/[^A-Za-z0-9_-]/g, '');
  const asciiFallback = `${asciiBase.length > 0 ? asciiBase : 'Farmer'}-Slip-${monthPart}.pdf`;
  return {
    filename: `${safeName}-Slip-${monthPart}.pdf`,
    asciiFallback,
  };
}

export function generateFarmerSlipPdf(payload: FarmerSlipPdfPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk as Buffer));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.registerFont('NotoRegular', FONT_REGULAR);
    doc.registerFont('NotoBold', FONT_BOLD);
    doc.registerFont('NotoTeluguRegular', FONT_TE_REGULAR);
    doc.registerFont('NotoTeluguBold', FONT_TE_BOLD);

    const pageLeft = 40;
    const contentWidth = doc.page.width - 80;
    let y = 40;

    if (fs.existsSync(LOGO_PATH)) {
      doc.image(LOGO_PATH, pageLeft, y, { width: 42, height: 42 });
    }
    writeMixedText(doc, APP_NAME, {
      x: pageLeft + 52,
      y: y + 2,
      width: 280,
      fontSize: 18,
      bold: true,
      color: '#2F4F2F',
    });
    writeMixedText(doc, 'Farmer Monthly Payout Statement', {
      x: pageLeft + 52,
      y: y + 25,
      width: 280,
      fontSize: 10,
      color: '#42493E',
    });
    writeMixedText(doc, formatMonthLabel(payload.month, true), {
      x: pageLeft + contentWidth - 180,
      y: y + 10,
      width: 180,
      align: 'right',
      fontSize: 12,
      bold: true,
      color: '#4F7942',
    });

    y += 56;
    doc.moveTo(pageLeft, y).lineTo(pageLeft + contentWidth, y).strokeColor('#C2C9BB').lineWidth(1).stroke();
    y += 12;

    writeMixedText(doc, `Farmer: ${payload.farmerName}`, {
      x: pageLeft,
      y,
      width: 280,
      fontSize: 11,
      bold: true,
      color: '#2F4F2F',
    });
    writeMixedText(doc, `Phone: ${formatIndianPhone(payload.farmerPhone)}`, {
      x: pageLeft + 290,
      y,
      width: contentWidth - 290,
      align: 'right',
      fontSize: 10,
      color: '#42493E',
    });
    y += 22;

    // Summary box
    const boxRows: { label: string; value: string; bold?: boolean; color?: string }[] = [
      { label: 'Total Milk Supplied', value: formatLitres(payload.totalMl) },
      {
        label: 'Morning / Evening',
        value: `${formatLitres(payload.morningMl)} / ${formatLitres(payload.eveningMl)}`,
      },
      {
        label: 'Avg Lactometer',
        value: payload.avgLactometer !== null ? `${payload.avgLactometer.toFixed(1)} CLR` : '—',
      },
      { label: 'Total Earned', value: formatInr(payload.earnedPaise), bold: true },
      { label: 'Amount Paid', value: formatInr(payload.paidPaise), color: '#4F7942' },
      {
        label: payload.remainingPaise < 0 ? 'Advance Paid' : 'Remaining Balance',
        value: formatInr(Math.abs(payload.remainingPaise)),
        bold: true,
        color: payload.remainingPaise > 0 ? '#B3402F' : '#4F7942',
      },
    ];
    const rowH = 18;
    const boxH = boxRows.length * rowH + 16;
    doc.rect(pageLeft, y, contentWidth, boxH).fillAndStroke('#FAF8F3', '#C2C9BB');
    boxRows.forEach((row, idx) => {
      const ry = y + 8 + idx * rowH;
      writeMixedText(doc, row.label, {
        x: pageLeft + 12,
        y: ry,
        width: 220,
        fontSize: row.bold ? 10 : 9,
        bold: row.bold,
        color: row.color ?? '#42493E',
      });
      writeMixedText(doc, row.value, {
        x: pageLeft + 240,
        y: ry,
        width: contentWidth - 252,
        align: 'right',
        fontSize: row.bold ? 10 : 9,
        bold: row.bold,
        color: row.color ?? '#2F4F2F',
      });
    });
    y += boxH + 18;

    // Daily supply table
    writeMixedText(doc, `Daily Supply (${payload.entries.length} entries)`, {
      x: pageLeft,
      y,
      width: contentWidth,
      fontSize: 11,
      bold: true,
      color: '#2F4F2F',
    });
    y += 18;

    const cols = [
      { label: 'Date', w: 92, align: 'left' as const },
      { label: 'Session', w: 68, align: 'left' as const },
      { label: 'Qty', w: 68, align: 'right' as const },
      { label: 'CLR', w: 58, align: 'right' as const },
      { label: 'Temp', w: 58, align: 'right' as const },
      { label: 'Rate/L', w: 78, align: 'right' as const },
      { label: 'Amount', w: contentWidth - 422, align: 'right' as const },
    ];

    const drawHeader = () => {
      doc.rect(pageLeft, y, contentWidth, 20).fill('#EDF1E9');
      let cx = pageLeft;
      for (const col of cols) {
        writeMixedText(doc, col.label, {
          x: cx + 4,
          y: y + 5,
          width: col.w - 8,
          align: col.align,
          fontSize: 8.5,
          bold: true,
          color: '#2F4F2F',
        });
        cx += col.w;
      }
      y += 22;
    };

    drawHeader();
    if (payload.entries.length === 0) {
      writeMixedText(doc, 'No supply entries recorded for this month.', {
        x: pageLeft + 4,
        y,
        width: contentWidth - 8,
        fontSize: 9,
        color: '#42493E',
      });
      y += 20;
    } else {
      for (const entry of payload.entries) {
        if (y > doc.page.height - 80) {
          doc.addPage();
          y = 40;
          drawHeader();
        }
        const cells = [
          formatBusinessDate(entry.date),
          formatSessionLabel(entry.session),
          formatLitres(entry.quantityMl),
          String(entry.lactometer),
          `${entry.thermometer}°C`,
          formatInr(entry.pricePaisePerLitre),
          formatInr(entry.amountPaise),
        ];
        let cx = pageLeft;
        cells.forEach((val, idx) => {
          const col = cols[idx]!;
          writeMixedText(doc, val, {
            x: cx + 4,
            y,
            width: col.w - 8,
            align: col.align,
            fontSize: 8.5,
            color: '#2F4F2F',
          });
          cx += col.w;
        });
        y += 16;
        doc
          .moveTo(pageLeft, y - 2)
          .lineTo(pageLeft + contentWidth, y - 2)
          .strokeColor('#E6EAE1')
          .lineWidth(0.5)
          .stroke();
      }
    }

    if (payload.payments.length > 0) {
      y += 14;
      if (y > doc.page.height - 100) {
        doc.addPage();
        y = 40;
      }
      writeMixedText(doc, `Payments Recorded (${payload.payments.length})`, {
        x: pageLeft,
        y,
        width: contentWidth,
        fontSize: 11,
        bold: true,
        color: '#2F4F2F',
      });
      y += 18;
      for (const pay of payload.payments) {
        if (y > doc.page.height - 60) {
          doc.addPage();
          y = 40;
        }
        const refPart = pay.reference ? ` · ${pay.reference}` : '';
        writeMixedText(doc, `${formatBusinessDate(pay.paidOn)} · ${pay.method.toUpperCase()}${refPart}`, {
          x: pageLeft + 4,
          y,
          width: contentWidth - 120,
          fontSize: 9,
          color: '#42493E',
        });
        writeMixedText(doc, formatInr(pay.amountPaise), {
          x: pageLeft + contentWidth - 110,
          y,
          width: 106,
          align: 'right',
          fontSize: 9,
          bold: true,
          color: '#4F7942',
        });
        y += 16;
      }
    }

    doc.end();
  });
}
