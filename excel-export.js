(function (root) {
  'use strict';

  const textEncoder = new TextEncoder();

  // Precompute IEEE 802.3 CRC-32 table
  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[i] = c >>> 0;
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function buildZipStore(entries) {
    const now = new Date();
    const dosTime =
      ((now.getHours() & 0x1f) << 11) |
      ((now.getMinutes() & 0x3f) << 5) |
      ((now.getSeconds() >> 1) & 0x1f);
    const dosDate =
      ((Math.max(1980, now.getFullYear()) - 1980) << 9) |
      (((now.getMonth() + 1) & 0x0f) << 5) |
      (now.getDate() & 0x1f);

    const localParts = [];
    const centralParts = [];
    let offset = 0;

    entries.forEach((entry) => {
      const nameBytes = textEncoder.encode(entry.name);
      const dataBytes = entry.data instanceof Uint8Array ? entry.data : textEncoder.encode(String(entry.data));
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true); // version needed
      lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      lv.setUint16(8, 0, true); // compression: STORE
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      localHeader.set(nameBytes, 30);

      localParts.push(localHeader, dataBytes);

      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      centralHeader.set(nameBytes, 46);

      centralParts.push(centralHeader);
      offset += localHeader.length + size;
    });

    let centralSize = 0;
    centralParts.forEach((p) => {
      centralSize += p.length;
    });

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    localParts.forEach((p) => {
      out.set(p, pos);
      pos += p.length;
    });
    centralParts.forEach((p) => {
      out.set(p, pos);
      pos += p.length;
    });
    out.set(eocd, pos);
    return out;
  }

  function colLetter(n) {
    let s = '';
    let x = n;
    while (x > 0) {
      const rem = (x - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      x = Math.floor((x - 1) / 26);
    }
    return s;
  }

  function cellRef(colIdx1, rowIdx1) {
    return `${colLetter(colIdx1)}${rowIdx1}`;
  }

  function escapeXml(str) {
    return String(str ?? '')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function safeExcelText(val) {
    const s = String(val ?? '');
    return /^\s*[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  }

  function buildStylesXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="3">
    <numFmt numFmtId="164" formatCode="&#x20B9;#,##0.00"/>
    <numFmt numFmtId="165" formatCode="#,##0.00"/>
    <numFmt numFmtId="166" formatCode="#,##0"/>
  </numFmts>
  <fonts count="10">
    <font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><sz val="9.5"/><color rgb="FF334155"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF0B3D91"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF0B3D91"/><name val="Calibri"/></font>
    <font><b/><sz val="9.5"/><color rgb="FF166534"/><name val="Calibri"/></font>
    <font><b/><sz val="9.5"/><color rgb="FF1E40AF"/><name val="Calibri"/></font>
    <font><b/><sz val="9.5"/><color rgb="FF991B1B"/><name val="Calibri"/></font>
  </fonts>
  <fills count="12">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0B3D91"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDBEAFE"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
  </fills>
  <borders count="4">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FF94A3B8"/></left>
      <right style="thin"><color rgb="FF94A3B8"/></right>
      <top style="medium"><color rgb="FF1E3A8A"/></top>
      <bottom style="double"><color rgb="FF1E3A8A"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left/><right/><top/>
      <bottom style="medium"><color rgb="FF1E3A8A"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="26">
    <!-- 0: Default -->
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <!-- 1: Title Banner -->
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <!-- 2: Subtitle Bar -->
    <xf numFmtId="0" fontId="2" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <!-- 3: Section Header -->
    <xf numFmtId="0" fontId="3" fillId="5" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <!-- 4: Table Header -->
    <xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <!-- 5: Text Left Even -->
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <!-- 6: Text Left Zebra -->
    <xf numFmtId="0" fontId="0" fillId="6" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <!-- 7: Text Center Even -->
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <!-- 8: Text Center Zebra -->
    <xf numFmtId="0" fontId="0" fillId="6" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <!-- 9: Weight 2dp Even -->
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 10: Weight 2dp Zebra -->
    <xf numFmtId="165" fontId="0" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 11: INR Even -->
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 12: INR Zebra -->
    <xf numFmtId="164" fontId="0" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 13: INR Bold Highlight -->
    <xf numFmtId="164" fontId="6" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 14: Total Label Bold -->
    <xf numFmtId="0" fontId="5" fillId="5" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <!-- 15: Total INR Bold -->
    <xf numFmtId="164" fontId="6" fillId="5" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 16: Total Weight Bold -->
    <xf numFmtId="165" fontId="5" fillId="5" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 17: Total Int Bold -->
    <xf numFmtId="166" fontId="5" fillId="5" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <!-- 18: Badge Green (Delivered / Repeat) -->
    <xf numFmtId="0" fontId="7" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <!-- 19: Badge Blue (Transit / Monthly) -->
    <xf numFmtId="0" fontId="8" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <!-- 20: Badge Amber (Booked / Pending) -->
    <xf numFmtId="0" fontId="5" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <!-- 21: Badge Red (Voided) -->
    <xf numFmtId="0" fontId="9" fillId="10" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <!-- 22: Badge Slate (1-Time / Per-Day) -->
    <xf numFmtId="0" fontId="2" fillId="11" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <!-- 23: Int Center Even -->
    <xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <!-- 24: Int Center Zebra -->
    <xf numFmtId="166" fontId="0" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <!-- 25: KPI Label Bold -->
    <xf numFmtId="0" fontId="5" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  }

  function renderCellXml(cIdx1, rIdx1, cell) {
    const ref = cellRef(cIdx1, rIdx1);
    const s = cell.style ?? 5;
    if (cell.formula) {
      return `<c r="${ref}" s="${s}"><f>${escapeXml(cell.formula)}</f></c>`;
    }
    if (cell.type === 'n') {
      const num = Number(cell.value);
      if (Number.isFinite(num)) {
        return `<c r="${ref}" s="${s}"><v>${num}</v></c>`;
      }
      return `<c r="${ref}" t="inlineStr" s="${s}"><is><t xml:space="preserve"></t></is></c>`;
    }
    const text = safeExcelText(cell.value ?? '');
    return `<c r="${ref}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
  }

  function buildWorksheetXml({ rows, colWidths, merges = [], freezeRow = 0, autoFilterRange = '' }) {
    const colsXml = colWidths.length
      ? `<cols>${colWidths
          .map(
            (w, idx) =>
              `<col min="${idx + 1}" max="${idx + 1}" width="${Math.max(8, Math.min(60, w))}" customWidth="1"/>`
          )
          .join('')}</cols>`
      : '';

    const sheetViewsXml = freezeRow > 0
      ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${freezeRow}" topLeftCell="A${freezeRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;

    const rowsXml = rows
      .map((row) => {
        const ht = row.height ? ` ht="${row.height}" customHeight="1"` : '';
        const cellsXml = row.cells.map((cell, ci) => renderCellXml(ci + 1, row.rowIndex, cell)).join('');
        return `<row r="${row.rowIndex}"${ht}>${cellsXml}</row>`;
      })
      .join('');

    const mergeXml = merges.length
      ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`
      : '';

    const afXml = autoFilterRange ? `<autoFilter ref="${autoFilterRange}"/>` : '';

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
  ${sheetViewsXml}
  <sheetFormatPr defaultRowHeight="20"/>
  ${colsXml}
  <sheetData>${rowsXml}</sheetData>
  ${afXml}
  ${mergeXml}
  <pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.25" footer="0.25"/>
  <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
  }

  function statusStyle(status) {
    const s = String(status || '').toLowerCase();
    if (s.includes('delivered')) return 18;
    if (s.includes('void')) return 21;
    if (s.includes('transit') || s.includes('picked') || s.includes('out for')) return 19;
    return 20;
  }

  function buildReportWorkbook({
    bookings,
    allBookings,
    periodLabel,
    generatedAtText,
    formatDateTime,
    formatDateOnly,
    getLocalDateKey,
    getBillingCycle,
    computePricing,
    roundMoney
  }) {
    const activeRows = bookings.filter((b) => String(b.status) !== 'Voided');
    const activeAll = (allBookings || bookings).filter((b) => String(b.status) !== 'Voided');

    // Global customer trip counts for Repeat vs 1-Time classification
    const clientAllCounts = new Map();
    activeAll.forEach((b) => {
      const k = b.userId || b.consignor?.phone || b.consignor?.name || 'unknown';
      clientAllCounts.set(k, (clientAllCounts.get(k) || 0) + 1);
    });

    const todayKey = getLocalDateKey(new Date().toISOString());
    const todayRows = activeAll.filter((b) => getLocalDateKey(b.createdAt) === todayKey);
    const todayBilling = roundMoney(todayRows.reduce((s, b) => s + Number((b.pricing || computePricing(b)).grandTotal || 0), 0));

    let totalFreight = 0;
    let totalHandling = 0;
    let totalOda = 0;
    let totalSub = 0;
    let totalGst = 0;
    let totalGrand = 0;
    let totalChargeWt = 0;
    let monthlyTotal = 0;
    let monthlyCount = 0;
    let perDayTotal = 0;
    let perDayCount = 0;

    const statusMap = new Map();
    const basisMap = new Map();
    const dailyMap = new Map();
    const clientMap = new Map();

    activeRows.forEach((b) => {
      const p = b.pricing || computePricing(b);
      const gst = roundMoney((p.sgst || 0) + (p.cgst || 0) + (p.igst || 0));
      const handling = roundMoney((p.loading || 0) + (p.unloading || 0));
      const chargeWt = Number(p.chargeableWeight || p.billableWeight || b.actualWeight || b.approxWeight || 0);
      const cycle = getBillingCycle(b);

      totalFreight = roundMoney(totalFreight + Number(p.freight || 0));
      totalHandling = roundMoney(totalHandling + handling);
      totalOda = roundMoney(totalOda + Number(p.oda || 0));
      totalSub = roundMoney(totalSub + Number(p.subTotal || 0));
      totalGst = roundMoney(totalGst + gst);
      totalGrand = roundMoney(totalGrand + Number(p.grandTotal || 0));
      totalChargeWt = roundMoney(totalChargeWt + chargeWt);

      if (cycle === 'Monthly') {
        monthlyCount += 1;
        monthlyTotal = roundMoney(monthlyTotal + Number(p.grandTotal || 0));
      } else {
        perDayCount += 1;
        perDayTotal = roundMoney(perDayTotal + Number(p.grandTotal || 0));
      }

      const st = b.status || 'Unknown';
      const stEntry = statusMap.get(st) || { status: st, count: 0, wt: 0, total: 0 };
      stEntry.count += 1;
      stEntry.wt = roundMoney(stEntry.wt + chargeWt);
      stEntry.total = roundMoney(stEntry.total + Number(p.grandTotal || 0));
      statusMap.set(st, stEntry);

      const bs = b.basis || 'To Pay';
      const bsEntry = basisMap.get(bs) || { basis: bs, count: 0, total: 0 };
      bsEntry.count += 1;
      bsEntry.total = roundMoney(bsEntry.total + Number(p.grandTotal || 0));
      basisMap.set(bs, bsEntry);

      const dk = getLocalDateKey(b.createdAt) || 'Unknown';
      const dayEntry = dailyMap.get(dk) || {
        date: dk,
        totalCount: 0,
        selfCount: 0,
        staffCount: 0,
        wt: 0,
        monthlyAmt: 0,
        perDayAmt: 0,
        grandTotal: 0
      };
      dayEntry.totalCount += 1;
      if (String(b.bookedBy || '').startsWith('Staff:')) dayEntry.staffCount += 1;
      else dayEntry.selfCount += 1;
      dayEntry.wt = roundMoney(dayEntry.wt + chargeWt);
      if (cycle === 'Monthly') dayEntry.monthlyAmt = roundMoney(dayEntry.monthlyAmt + Number(p.grandTotal || 0));
      else dayEntry.perDayAmt = roundMoney(dayEntry.perDayAmt + Number(p.grandTotal || 0));
      dayEntry.grandTotal = roundMoney(dayEntry.grandTotal + Number(p.grandTotal || 0));
      dailyMap.set(dk, dayEntry);

      const ck = b.userId || b.consignor?.phone || b.consignor?.name || 'unknown';
      const clEntry = clientMap.get(ck) || {
        name: b.consignor?.name || 'Unknown',
        phone: b.consignor?.phone || '',
        allTimeTrips: clientAllCounts.get(ck) || 1,
        filteredTrips: 0,
        monthlyTrips: 0,
        perDayTrips: 0,
        monthlyAmt: 0,
        perDayAmt: 0,
        totalAmt: 0,
        dockets: []
      };
      clEntry.filteredTrips += 1;
      if (cycle === 'Monthly') {
        clEntry.monthlyTrips += 1;
        clEntry.monthlyAmt = roundMoney(clEntry.monthlyAmt + Number(p.grandTotal || 0));
      } else {
        clEntry.perDayTrips += 1;
        clEntry.perDayAmt = roundMoney(clEntry.perDayAmt + Number(p.grandTotal || 0));
      }
      clEntry.totalAmt = roundMoney(clEntry.totalAmt + Number(p.grandTotal || 0));
      clEntry.dockets.push(b.docketNo);
      clientMap.set(ck, clEntry);
    });

    let repeatClients = 0;
    let oneTimeClients = 0;
    clientAllCounts.forEach((cnt) => {
      if (cnt >= 2) repeatClients += 1;
      else oneTimeClients += 1;
    });

    // =====================================================
    // SHEET 1: Executive Summary
    // =====================================================
    const s1Rows = [
      {
        rowIndex: 1,
        height: 32,
        cells: [
          { value: 'SOUTH BIHAR LOGISTICS — EXECUTIVE OPERATIONS & BILLING REPORT', style: 1 },
          { value: '', style: 1 }, { value: '', style: 1 }, { value: '', style: 1 }, { value: '', style: 1 }, { value: '', style: 1 }
        ]
      },
      {
        rowIndex: 2,
        height: 22,
        cells: [
          { value: `Report Period: ${periodLabel}   |   Generated: ${generatedAtText}   |   GSTIN: 10GUXPK9546L1ZQ   |   HQ: Patna / Hajipur`, style: 2 },
          { value: '', style: 2 }, { value: '', style: 2 }, { value: '', style: 2 }, { value: '', style: 2 }, { value: '', style: 2 }
        ]
      },
      { rowIndex: 3, height: 10, cells: [] },
      {
        rowIndex: 4,
        height: 24,
        cells: [
          { value: '1. KEY PERFORMANCE INDICATORS (EXECUTIVE SUMMARY)', style: 3 },
          { value: '', style: 3 }, { value: '', style: 3 }, { value: '', style: 3 }, { value: '', style: 3 }, { value: '', style: 3 }
        ]
      },
      {
        rowIndex: 5,
        height: 24,
        cells: [
          { value: 'Metric', style: 4 },
          { value: 'Value', style: 4 },
          { value: 'Details / Breakdown', style: 4 },
          { value: 'Client Loyalty & Billing Metric', style: 4 },
          { value: 'Value', style: 4 },
          { value: 'Notes', style: 4 }
        ]
      },
      {
        rowIndex: 6,
        height: 22,
        cells: [
          { value: 'Total Dockets (Current Filter)', style: 25 },
          { value: bookings.length, type: 'n', style: 23 },
          { value: `${activeRows.length} Active / ${bookings.length - activeRows.length} Voided`, style: 5 },
          { value: 'Repeat Customers (2+ Trips)', style: 25 },
          { value: repeatClients, type: 'n', style: 18 },
          { value: `${Math.round((repeatClients / Math.max(1, repeatClients + oneTimeClients)) * 100)}% of total client base`, style: 5 }
        ]
      },
      {
        rowIndex: 7,
        height: 22,
        cells: [
          { value: `Today's Bookings (${formatDateOnly(new Date().toISOString())})`, style: 25 },
          { value: todayRows.length, type: 'n', style: 24 },
          { value: `Today's Revenue: ₹${todayBilling.toLocaleString('en-IN')}`, style: 6 },
          { value: '1-Time Customers', style: 25 },
          { value: oneTimeClients, type: 'n', style: 22 },
          { value: `Total Registered/Booked Clients: ${repeatClients + oneTimeClients}`, style: 6 }
        ]
      },
      {
        rowIndex: 8,
        height: 22,
        cells: [
          { value: 'Total Chargeable Cargo Weight (kg)', style: 25 },
          { value: totalChargeWt, type: 'n', style: 9 },
          { value: 'Max of Approx & Volumetric Weight (or Actual)', style: 5 },
          { value: 'Monthly Billing Clients Total (₹)', style: 25 },
          { value: monthlyTotal, type: 'n', style: 19 },
          { value: `${monthlyCount} shipments (To Be Billed)`, style: 5 }
        ]
      },
      {
        rowIndex: 9,
        height: 22,
        cells: [
          { value: 'Sub Total (Freight + Handling + ODA)', style: 25 },
          { value: totalSub, type: 'n', style: 12 },
          { value: `Freight ₹${totalFreight.toLocaleString('en-IN')} + Handling ₹${totalHandling.toLocaleString('en-IN')}`, style: 6 },
          { value: 'Per-Day / One-Time Billing Total (₹)', style: 25 },
          { value: perDayTotal, type: 'n', style: 12 },
          { value: `${perDayCount} shipments (Paid / To Pay)`, style: 6 }
        ]
      },
      {
        rowIndex: 10,
        height: 24,
        cells: [
          { value: 'Grand Total Billing (incl. 5% GST)', style: 14 },
          { value: totalGrand, type: 'n', style: 15 },
          { value: `GST 5%: ₹${totalGst.toLocaleString('en-IN')} | ODA: ₹${totalOda.toLocaleString('en-IN')}`, style: 14 },
          { value: 'All-Time Active Dockets', style: 14 },
          { value: activeAll.length, type: 'n', style: 17 },
          { value: 'Across all recorded months', style: 14 }
        ]
      },
      { rowIndex: 11, height: 12, cells: [] },
      {
        rowIndex: 12,
        height: 24,
        cells: [
          { value: '2. SHIPMENT STATUS BREAKDOWN', style: 3 },
          { value: '', style: 3 }, { value: '', style: 3 }, { value: '', style: 3 }, { value: '', style: 3 }, { value: '', style: 3 }
        ]
      },
      {
        rowIndex: 13,
        height: 24,
        cells: [
          { value: 'Shipment Status', style: 4 },
          { value: 'Dockets Count', style: 4 },
          { value: 'Chargeable Wt (kg)', style: 4 },
          { value: 'Total Billed (₹)', style: 4 },
          { value: 'Share of Revenue', style: 4 },
          { value: 'Notes', style: 4 }
        ]
      }
    ];

    let r1 = 14;
    const statusEntries = Array.from(statusMap.values());
    statusEntries.forEach((st, idx) => {
      const zebra = idx % 2 === 1;
      const pct = totalGrand > 0 ? ((st.total / totalGrand) * 100).toFixed(1) + '%' : '0.0%';
      s1Rows.push({
        rowIndex: r1,
        height: 21,
        cells: [
          { value: st.status, style: statusStyle(st.status) },
          { value: st.count, type: 'n', style: zebra ? 24 : 23 },
          { value: st.wt, type: 'n', style: zebra ? 10 : 9 },
          { value: st.total, type: 'n', style: zebra ? 12 : 11 },
          { value: pct, style: zebra ? 8 : 7 },
          { value: 'Active status group', style: zebra ? 6 : 5 }
        ]
      });
      r1 += 1;
    });

    const s1Xml = buildWorksheetXml({
      rows: s1Rows,
      colWidths: [34, 18, 38, 32, 18, 32],
      merges: ['A1:F1', 'A2:F2', 'A4:F4', 'A12:F12'],
      freezeRow: 0
    });

    // =====================================================
    // SHEET 2: Bookings Register (Full Crisp Data Table)
    // =====================================================
    const s2Headers = [
      'Sr No', 'Docket No', 'Invoice No', 'Booking Date & Time', 'Booked By',
      'Customer (Consignor)', 'Customer Mobile', 'Customer Type', 'Billing Type',
      'Consignee', 'Destination District', 'Goods & Box Dimensions',
      'Approx Wt (kg)', 'Volumetric Wt (kg)', 'Actual Wt (kg)', 'Chargeable Wt (kg)',
      'Rate (₹/kg)', 'Freight (₹)', 'Loading + Unloading (₹)', 'ODA (₹)',
      'Sub Total (₹)', 'GST 5% (₹)', 'Grand Total (₹)',
      'Shipment Value (₹)', 'E-Way Bill',
      'Payment Basis', 'RCM', 'LR No', 'Vehicle No', 'Driver Name', 'Driver Mobile', 'Assigned By', 'Status'
    ];
    const lastCol2 = colLetter(s2Headers.length); // AG

    const s2Rows = [
      {
        rowIndex: 1,
        height: 30,
        cells: s2Headers.map((_, idx) => ({
          value: idx === 0 ? `SOUTH BIHAR LOGISTICS — BOOKINGS & DISPATCH REGISTER (${periodLabel})` : '',
          style: 1
        }))
      },
      {
        rowIndex: 2,
        height: 20,
        cells: s2Headers.map((_, idx) => ({
          value: idx === 0 ? `Generated: ${generatedAtText}   |   Total Rows: ${bookings.length}   |   Active: ${activeRows.length}   |   GSTIN: 10GUXPK9546L1ZQ` : '',
          style: 2
        }))
      },
      {
        rowIndex: 3,
        height: 28,
        cells: s2Headers.map((h) => ({ value: h, style: 4 }))
      }
    ];

    const colLens2 = s2Headers.map((h) => Math.max(h.length + 3, 12));
    bookings.forEach((b, idx) => {
      const rowNum = 4 + idx;
      const zebra = idx % 2 === 1;
      const tL = zebra ? 6 : 5;
      const tC = zebra ? 8 : 7;
      const nW = zebra ? 10 : 9;
      const nC = zebra ? 12 : 11;
      const nI = zebra ? 24 : 23;

      const p = b.pricing || computePricing(b);
      const gst = roundMoney((p.sgst || 0) + (p.cgst || 0) + (p.igst || 0));
      const handling = roundMoney((p.loading || 0) + (p.unloading || 0));
      const chargeWt = Number(p.chargeableWeight || p.billableWeight || b.actualWeight || b.approxWeight || 0);
      const custKey = b.userId || b.consignor?.phone || b.consignor?.name || 'unknown';
      const trips = clientAllCounts.get(custKey) || 1;
      const isRepeat = trips >= 2;
      const cycle = getBillingCycle(b);

      const dims = (b.items || [])
        .map((it) => {
          const uw = it.unitWeight ? `, ${Number(it.unitWeight)}kg/u` : '';
          return `${it.article} (${it.qty} ${it.unit || 'Box'}, ${it.length}×${it.breadth}×${it.height}cm${uw})`;
        })
        .join('; ');

      const ewayText = (b.ewayBillRequired || Number(b.declaredValue || 0) > 50000)
        ? `Required (${b.ewayBillNo || 'Pending'})`
        : (b.ewayBillNo ? b.ewayBillNo : 'Not Required');

      const rowVals = [
        { value: idx + 1, type: 'n', style: nI },
        { value: b.docketNo, style: tC },
        { value: b.invoiceNo || '—', style: tC },
        { value: formatDateTime(b.createdAt), style: tC },
        { value: b.bookedBy || 'Customer (Self)', style: tL },
        { value: b.consignor?.name || '', style: tL },
        { value: b.consignor?.phone || '', style: tC },
        { value: isRepeat ? `Repeat (${trips})` : '1-Time', style: isRepeat ? 18 : 22 },
        { value: cycle, style: cycle === 'Monthly' ? 19 : 22 },
        { value: b.consignee?.name || '', style: tL },
        { value: b.consignee?.destinationHub || '', style: tL },
        { value: dims, style: tL },
        { value: Number(b.approxWeight || 0), type: 'n', style: nW },
        { value: Number(b.volumetricWeight || 0), type: 'n', style: nW },
        b.actualWeight ? { value: Number(b.actualWeight), type: 'n', style: nW } : { value: 'Pending', style: tC },
        { value: chargeWt, type: 'n', style: nW },
        { value: Number(p.ratePerKg || 7), type: 'n', style: nC },
        { value: Number(p.freight || 0), type: 'n', style: nC },
        { value: handling, type: 'n', style: nC },
        { value: Number(p.oda || 0), type: 'n', style: nC },
        { value: Number(p.subTotal || 0), type: 'n', style: nC },
        { value: gst, type: 'n', style: nC },
        { value: Number(p.grandTotal || 0), type: 'n', style: 13 },
        { value: Number(b.declaredValue || 0), type: 'n', style: nC },
        { value: ewayText, style: (b.ewayBillRequired || Number(b.declaredValue || 0) > 50000) ? 20 : tC },
        { value: b.basis || 'To Pay', style: tC },
        { value: b.rcmApplicable ? 'Yes' : 'No', style: tC },
        { value: b.lrNo || 'Pending', style: tC },
        { value: b.vehicleNo || 'Pending', style: tC },
        { value: b.driverName || 'Pending', style: tL },
        { value: b.driverPhone || '—', style: tC },
        { value: b.assignedBy || 'Unassigned', style: tL },
        { value: b.status || '', style: statusStyle(b.status) }
      ];

      rowVals.forEach((cv, ci) => {
        const len = String(cv.value ?? '').length + 3;
        if (len > colLens2[ci]) colLens2[ci] = Math.min(48, len);
      });

      s2Rows.push({ rowIndex: rowNum, height: dims.length > 55 ? 30 : 22, cells: rowVals });
    });

    // Totals Row on Sheet 2
    const dataStart2 = 4;
    const dataEnd2 = 3 + bookings.length;
    const totRow2 = dataEnd2 + 1;
    s2Rows.push({
      rowIndex: totRow2,
      height: 24,
      cells: s2Headers.map((_, ci) => {
        const col = colLetter(ci + 1);
        if (ci === 0) return { value: 'TOTAL', style: 14 };
        if (ci === 1) return { value: `${bookings.length} Dockets`, style: 14 };
        if (ci === 12 || ci === 13 || ci === 15) {
          return { formula: `SUM(${col}${dataStart2}:${col}${dataEnd2})`, style: 16 };
        }
        if (ci >= 17 && ci <= 23) {
          return { formula: `SUM(${col}${dataStart2}:${col}${dataEnd2})`, style: 15 };
        }
        return { value: '', style: 14 };
      })
    });
    colLens2[0] = 8;
    colLens2[1] = Math.max(colLens2[1], 22);
    colLens2[2] = Math.max(colLens2[2], 20);
    colLens2[3] = Math.max(colLens2[3], 18);
    colLens2[11] = Math.max(colLens2[11], 42);
    colLens2[32] = Math.max(colLens2[32], 34);

    const s2Xml = buildWorksheetXml({
      rows: s2Rows,
      colWidths: colLens2,
      merges: [`A1:${lastCol2}1`, `A2:${lastCol2}2`],
      freezeRow: 3,
      autoFilterRange: `A3:${lastCol2}${dataEnd2}`
    });

    // =====================================================
    // SHEET 3: Daily Summary
    // =====================================================
    const s3Headers = [
      'Date', 'Total Bookings', 'Customer (Self)', 'Staff Desk',
      'Chargeable Wt (kg)', 'Monthly Billed (₹)', 'Per-Day / 1-Time (₹)', 'Total Billing incl. GST (₹)'
    ];
    const dailyList = Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date));
    const s3Rows = [
      {
        rowIndex: 1,
        height: 28,
        cells: s3Headers.map((_, idx) => ({
          value: idx === 0 ? `SOUTH BIHAR LOGISTICS — DAY-BY-DAY BOOKINGS SUMMARY (${periodLabel})` : '',
          style: 1
        }))
      },
      {
        rowIndex: 2,
        height: 20,
        cells: s3Headers.map((_, idx) => ({
          value: idx === 0 ? `Active shipments grouped by booking date   |   Generated: ${generatedAtText}` : '',
          style: 2
        }))
      },
      {
        rowIndex: 3,
        height: 26,
        cells: s3Headers.map((h) => ({ value: h, style: 4 }))
      }
    ];

    dailyList.forEach((d, idx) => {
      const zebra = idx % 2 === 1;
      s3Rows.push({
        rowIndex: 4 + idx,
        height: 21,
        cells: [
          { value: d.date, style: zebra ? 8 : 7 },
          { value: d.totalCount, type: 'n', style: zebra ? 24 : 23 },
          { value: d.selfCount, type: 'n', style: zebra ? 24 : 23 },
          { value: d.staffCount, type: 'n', style: zebra ? 24 : 23 },
          { value: d.wt, type: 'n', style: zebra ? 10 : 9 },
          { value: d.monthlyAmt, type: 'n', style: zebra ? 12 : 11 },
          { value: d.perDayAmt, type: 'n', style: zebra ? 12 : 11 },
          { value: d.grandTotal, type: 'n', style: 13 }
        ]
      });
    });

    const dEnd3 = Math.max(4, 3 + dailyList.length);
    const dTot3 = 3 + dailyList.length + 1;
    s3Rows.push({
      rowIndex: dTot3,
      height: 24,
      cells: [
        { value: 'TOTAL', style: 14 },
        dailyList.length ? { formula: `SUM(B4:B${dEnd3})`, style: 17 } : { value: 0, type: 'n', style: 17 },
        dailyList.length ? { formula: `SUM(C4:C${dEnd3})`, style: 17 } : { value: 0, type: 'n', style: 17 },
        dailyList.length ? { formula: `SUM(D4:D${dEnd3})`, style: 17 } : { value: 0, type: 'n', style: 17 },
        dailyList.length ? { formula: `SUM(E4:E${dEnd3})`, style: 16 } : { value: 0, type: 'n', style: 16 },
        dailyList.length ? { formula: `SUM(F4:F${dEnd3})`, style: 15 } : { value: 0, type: 'n', style: 15 },
        dailyList.length ? { formula: `SUM(G4:G${dEnd3})`, style: 15 } : { value: 0, type: 'n', style: 15 },
        dailyList.length ? { formula: `SUM(H4:H${dEnd3})`, style: 15 } : { value: 0, type: 'n', style: 15 }
      ]
    });

    const s3Xml = buildWorksheetXml({
      rows: s3Rows,
      colWidths: [16, 16, 16, 14, 20, 22, 22, 24],
      merges: ['A1:H1', 'A2:H2'],
      freezeRow: 3,
      autoFilterRange: dailyList.length ? `A3:H${dEnd3}` : ''
    });

    // =====================================================
    // SHEET 4: Client & Loyalty Summary
    // =====================================================
    const s4Headers = [
      'Sr No', 'Customer / Business Name', 'Mobile', 'Loyalty Type',
      'All-Time Trips', 'Filtered Trips', 'Payment Cycle',
      'Monthly Billed (₹)', 'Per-Day / 1-Time (₹)', 'Total Billed (₹)', 'Docket Numbers'
    ];
    const clientList = Array.from(clientMap.values()).sort((a, b) => b.totalAmt - a.totalAmt);
    const s4Rows = [
      {
        rowIndex: 1,
        height: 28,
        cells: s4Headers.map((_, idx) => ({
          value: idx === 0 ? `SOUTH BIHAR LOGISTICS — CLIENT PAYMENTS & LOYALTY SUMMARY (${periodLabel})` : '',
          style: 1
        }))
      },
      {
        rowIndex: 2,
        height: 20,
        cells: s4Headers.map((_, idx) => ({
          value: idx === 0 ? `Repeat Customers: ${repeatClients}   |   1-Time Customers: ${oneTimeClients}   |   Generated: ${generatedAtText}` : '',
          style: 2
        }))
      },
      {
        rowIndex: 3,
        height: 26,
        cells: s4Headers.map((h) => ({ value: h, style: 4 }))
      }
    ];

    clientList.forEach((c, idx) => {
      const zebra = idx % 2 === 1;
      const isRepeat = c.allTimeTrips >= 2;
      const cycleStr = c.monthlyTrips > 0 && c.perDayTrips > 0
        ? 'Mixed (Monthly & Per-Day)'
        : c.monthlyTrips > 0 ? 'Monthly Billing' : 'Per-Day / One-Time';

      s4Rows.push({
        rowIndex: 4 + idx,
        height: 22,
        cells: [
          { value: idx + 1, type: 'n', style: zebra ? 24 : 23 },
          { value: c.name, style: zebra ? 6 : 5 },
          { value: c.phone, style: zebra ? 8 : 7 },
          { value: isRepeat ? `Repeat (${c.allTimeTrips})` : '1-Time', style: isRepeat ? 18 : 22 },
          { value: c.allTimeTrips, type: 'n', style: zebra ? 24 : 23 },
          { value: c.filteredTrips, type: 'n', style: zebra ? 24 : 23 },
          { value: cycleStr, style: c.monthlyTrips > 0 ? 19 : 22 },
          { value: c.monthlyAmt, type: 'n', style: zebra ? 12 : 11 },
          { value: c.perDayAmt, type: 'n', style: zebra ? 12 : 11 },
          { value: c.totalAmt, type: 'n', style: 13 },
          { value: c.dockets.join(', '), style: zebra ? 6 : 5 }
        ]
      });
    });

    const cEnd4 = Math.max(4, 3 + clientList.length);
    const cTot4 = 3 + clientList.length + 1;
    s4Rows.push({
      rowIndex: cTot4,
      height: 24,
      cells: [
        { value: 'TOTAL', style: 14 },
        { value: `${clientList.length} Clients`, style: 14 },
        { value: '', style: 14 },
        { value: '', style: 14 },
        { value: '', style: 14 },
        clientList.length ? { formula: `SUM(F4:F${cEnd4})`, style: 17 } : { value: 0, type: 'n', style: 17 },
        { value: '', style: 14 },
        clientList.length ? { formula: `SUM(H4:H${cEnd4})`, style: 15 } : { value: 0, type: 'n', style: 15 },
        clientList.length ? { formula: `SUM(I4:I${cEnd4})`, style: 15 } : { value: 0, type: 'n', style: 15 },
        clientList.length ? { formula: `SUM(J4:J${cEnd4})`, style: 15 } : { value: 0, type: 'n', style: 15 },
        { value: '', style: 14 }
      ]
    });

    const s4Xml = buildWorksheetXml({
      rows: s4Rows,
      colWidths: [8, 30, 15, 16, 15, 15, 22, 20, 20, 20, 42],
      merges: ['A1:K1', 'A2:K2'],
      freezeRow: 3,
      autoFilterRange: clientList.length ? `A3:K${cEnd4}` : ''
    });

    // =====================================================
    // Assemble OOXML Workbook ZIP
    // =====================================================
    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet4.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

    const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

    const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="14000"/></bookViews>
  <sheets>
    <sheet name="Executive Summary" sheetId="1" r:id="rId1"/>
    <sheet name="Bookings Register" sheetId="2" r:id="rId2"/>
    <sheet name="Daily Summary" sheetId="3" r:id="rId3"/>
    <sheet name="Client &amp; Loyalty" sheetId="4" r:id="rId4"/>
  </sheets>
  <calcPr calcId="191029" fullCalcOnLoad="1"/>
</workbook>`;

    const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet4.xml"/>
  <Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

    return buildZipStore([
      { name: '[Content_Types].xml', data: contentTypesXml },
      { name: '_rels/.rels', data: relsXml },
      { name: 'xl/workbook.xml', data: workbookXml },
      { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
      { name: 'xl/styles.xml', data: buildStylesXml() },
      { name: 'xl/worksheets/sheet1.xml', data: s1Xml },
      { name: 'xl/worksheets/sheet2.xml', data: s2Xml },
      { name: 'xl/worksheets/sheet3.xml', data: s3Xml },
      { name: 'xl/worksheets/sheet4.xml', data: s4Xml }
    ]);
  }

  root.SblExcelExport = { buildReportWorkbook };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.SblExcelExport;
  }
})(typeof window !== 'undefined' ? window : globalThis);
