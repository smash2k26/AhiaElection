import { jsPDF } from 'jspdf';
import { Position, Party, VoteRecord, ElectionConfig } from './types';

interface TalliesData {
  counts: { [positionId: string]: { [candidateId: string]: number } };
  totals: { [positionId: string]: number };
}

interface ResolvedParty {
  name: string;
  color: string;
  votes: number;
  pct: number;
  candidatesCount: number;
}

const FALLBACK_COLORS = [
  '#0f172a', // Slate 900
  '#2563eb', // Royal Blue
  '#059669', // Emerald
  '#7c3aed', // Violet
  '#e11d48', // Rose
  '#d97706', // Amber
  '#0891b2', // Cyan
  '#4f46e5', // Indigo
];

function hexToRgb(hex?: string, fallbackIdx = 0): [number, number, number] {
  const safe =
    hex && /^#?[0-9a-fA-F]{6}$/.test(hex)
      ? hex.replace('#', '')
      : FALLBACK_COLORS[fallbackIdx % FALLBACK_COLORS.length].replace('#', '');
  return [
    parseInt(safe.slice(0, 2), 16),
    parseInt(safe.slice(2, 4), 16),
    parseInt(safe.slice(4, 6), 16),
  ];
}

function truncateText(text: string, maxChars: number): string {
  if (!text) return '';
  return text.length > maxChars ? text.slice(0, Math.max(1, maxChars - 1)) + '…' : text;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * High-DPI Donut Chart showing overall vote share by party.
 */
function renderPartyDonutCanvas(partyRows: ResolvedParty[], totalVotes: number): string {
  const scale = 3;
  const W = 420;
  const H = 260;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.scale(scale, scale);

  // Subtle card background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  const cx = 108;
  const cy = 132;
  const outerR = 82;
  const innerR = 50;

  const nonZero = partyRows.filter((p) => p.votes > 0);
  if (nonZero.length === 0 || totalVotes === 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
  } else {
    let startAngle = -Math.PI / 2;
    const gap = nonZero.length > 1 ? 0.035 : 0;

    nonZero.forEach((p, idx) => {
      const slice = (p.votes / totalVotes) * Math.PI * 2;
      const a0 = startAngle + gap / 2;
      const a1 = startAngle + Math.max(gap + 0.01, slice) - gap / 2;

      ctx.beginPath();
      ctx.arc(cx, cy, outerR, a0, a1);
      ctx.arc(cx, cy, innerR, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = p.color || FALLBACK_COLORS[idx % FALLBACK_COLORS.length];
      ctx.fill();

      startAngle += slice;
    });
  }

  // Center cutout text
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px Helvetica, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(totalVotes), cx, cy - 7);

  ctx.fillStyle = '#64748b';
  ctx.font = '600 9.5px Helvetica, Arial, sans-serif';
  ctx.fillText('TOTAL VOTES', cx, cy + 13);

  // Legend on the right side
  const legendX = 212;
  const rowsToShow = partyRows.slice(0, 7);
  const startY = Math.max(38, cy - (rowsToShow.length * 29) / 2);

  rowsToShow.forEach((p, idx) => {
    const ry = startY + idx * 29;
    ctx.fillStyle = p.color || FALLBACK_COLORS[idx % FALLBACK_COLORS.length];
    ctx.beginPath();
    ctx.arc(legendX + 5, ry + 7, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 11px Helvetica, Arial, sans-serif';
    ctx.fillText(truncateText(p.name, 18), legendX + 16, ry);

    ctx.fillStyle = '#64748b';
    ctx.font = '500 9.5px Helvetica, Arial, sans-serif';
    ctx.fillText(`${p.votes} votes · ${p.pct.toFixed(1)}%`, legendX + 16, ry + 13);
  });

  if (partyRows.length > 7) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'italic 9px Helvetica, Arial, sans-serif';
    ctx.fillText(`+ ${partyRows.length - 7} more parties`, legendX + 16, startY + 7 * 29);
  }

  return canvas.toDataURL('image/png');
}

/**
 * High-DPI Vertical Bar Chart for Party Vote Totals with counts & percentages above each bar.
 */
function renderPartyBarCanvas(partyRows: ResolvedParty[]): string {
  const scale = 3;
  const W = 460;
  const H = 260;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.scale(scale, scale);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  const padL = 38;
  const padR = 16;
  const padT = 36;
  const padB = 48;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;

  const items = partyRows.slice(0, 8);
  const maxVal = Math.max(1, ...items.map((i) => i.votes));
  const yMax = Math.ceil(maxVal * 1.15) || 1;
  const steps = Math.min(4, Math.max(2, yMax));

  // Gridlines & Y labels
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#64748b';
  ctx.font = '500 9.5px Helvetica, Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  for (let s = 0; s <= steps; s++) {
    const val = Math.round((yMax / steps) * s);
    const y = padT + chartH - (val / yMax) * chartH;
    ctx.beginPath();
    ctx.setLineDash(s === 0 ? [] : [3, 3]);
    ctx.moveTo(padL, y);
    ctx.lineTo(W - padR, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillText(String(val), padL - 7, y);
  }

  if (items.length === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'italic 11px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No party votes recorded yet', padL + chartW / 2, padT + chartH / 2);
    return canvas.toDataURL('image/png');
  }

  const slotW = chartW / items.length;
  const barW = Math.min(48, Math.max(18, slotW * 0.56));

  items.forEach((p, idx) => {
    const bx = padL + idx * slotW + (slotW - barW) / 2;
    const bh = p.votes > 0 ? Math.max(4, (p.votes / yMax) * chartH) : 0;
    const by = padT + chartH - bh;

    // Bar track subtle guide
    drawRoundedRectPath(ctx, bx, padT, barW, chartH, 6);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();

    if (bh > 0) {
      drawRoundedRectPath(ctx, bx, by, barW, bh, 6);
      ctx.fillStyle = p.color || FALLBACK_COLORS[idx % FALLBACK_COLORS.length];
      ctx.fill();
    }

    // Count + percentage directly above bar
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 10.5px Helvetica, Arial, sans-serif';
    ctx.fillText(String(p.votes), bx + barW / 2, by - 13);

    ctx.fillStyle = '#64748b';
    ctx.font = '600 8.5px Helvetica, Arial, sans-serif';
    ctx.fillText(`${p.pct.toFixed(1)}%`, bx + barW / 2, by - 3);

    // X-axis label
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#334155';
    ctx.font = '600 9px Helvetica, Arial, sans-serif';
    const shortName = truncateText(p.name, items.length > 5 ? 9 : 13);
    ctx.fillText(shortName, bx + barW / 2, padT + chartH + 8);
  });

  return canvas.toDataURL('image/png');
}

/**
 * High-DPI Grouped Column Chart comparing Party performance across every Position.
 */
function renderPartyVsPositionCanvas(
  positions: Position[],
  partyRows: ResolvedParty[],
  votes: VoteRecord[],
  partyById: Map<string, Party>
): string {
  const scale = 3;
  const W = 860;
  const H = 240;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.scale(scale, scale);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  const partiesToPlot = partyRows.slice(0, 6);
  const posToPlot = positions.slice(0, 8);
  if (partiesToPlot.length === 0 || posToPlot.length === 0) return '';

  // Legend at top
  let lx = 44;
  partiesToPlot.forEach((p) => {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(lx + 4, 16, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.font = '600 9.5px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const lbl = truncateText(p.name, 16);
    ctx.fillText(lbl, lx + 12, 16);
    lx += ctx.measureText(lbl).width + 28;
  });

  // Compute matrix
  const matrix: number[][] = posToPlot.map((pos) => {
    const counts = partiesToPlot.map(() => 0);
    votes.forEach((v) => {
      const sel = v.selections?.[pos.id];
      if (!sel) return;
      const cand = pos.candidates?.find((c) => c.id === sel.candidateId);
      const pId = cand?.partyId || sel.partyId;
      const pName = (pId && partyById.get(pId)?.name) || cand?.partyName || sel.partyName || 'Independent';
      const idx = partiesToPlot.findIndex((p) => p.name.toLowerCase() === pName.toLowerCase());
      if (idx >= 0) counts[idx] += 1;
    });
    return counts;
  });

  const maxVal = Math.max(1, ...matrix.flat());
  const yMax = Math.ceil(maxVal * 1.2) || 1;
  const padL = 40;
  const padR = 20;
  const padT = 38;
  const padB = 38;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;

  const gridSteps = Math.min(4, Math.max(2, yMax));
  for (let s = 0; s <= gridSteps; s++) {
    const val = Math.round((yMax / gridSteps) * s);
    const y = padT + chartH - (val / yMax) * chartH;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.setLineDash(s === 0 ? [] : [3, 3]);
    ctx.moveTo(padL, y);
    ctx.lineTo(W - padR, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#64748b';
    ctx.font = '500 9.5px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(val), padL - 7, y);
  }

  const groupW = chartW / posToPlot.length;
  const innerGap = 4;
  const maxBarsWidth = groupW * 0.72;
  const barW = Math.min(34, Math.max(8, (maxBarsWidth - innerGap * (partiesToPlot.length - 1)) / partiesToPlot.length));
  const totalBarsSpan = barW * partiesToPlot.length + innerGap * (partiesToPlot.length - 1);

  posToPlot.forEach((pos, gIdx) => {
    const startX = padL + gIdx * groupW + (groupW - totalBarsSpan) / 2;
    matrix[gIdx].forEach((val, bIdx) => {
      const bx = startX + bIdx * (barW + innerGap);
      const bh = val > 0 ? Math.max(3, (val / yMax) * chartH) : 0;
      const by = padT + chartH - bh;
      if (bh > 0) {
        drawRoundedRectPath(ctx, bx, by, barW, bh, 4);
        ctx.fillStyle = partiesToPlot[bIdx].color;
        ctx.fill();

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 9px Helvetica, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(String(val), bx + barW / 2, by - 3);
      }
    });

    ctx.fillStyle = '#334155';
    ctx.font = '600 9.5px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(truncateText(pos.title, 18), padL + gIdx * groupW + groupW / 2, padT + chartH + 8);
  });

  return canvas.toDataURL('image/png');
}

/**
 * High-DPI Smooth Area Chart showing cumulative ballot turnout over time.
 */
function renderTurnoutTimelineCanvas(votes: VoteRecord[]): string {
  const scale = 3;
  const W = 860;
  const H = 190;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.scale(scale, scale);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  if (votes.length === 0) return '';

  const sorted = [...votes].sort((a, b) => a.submittedAt - b.submittedAt);
  const points: { label: string; total: number }[] = [];
  sorted.forEach((v, idx) => {
    const d = new Date(v.submittedAt);
    const label = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const prev = points[points.length - 1];
    if (prev && prev.label === label) {
      prev.total = idx + 1;
    } else {
      points.push({ label, total: idx + 1 });
    }
  });

  // Ensure at least 2 points for a pleasant curve
  if (points.length === 1) {
    points.unshift({ label: 'Start', total: 0 });
  }

  const padL = 40;
  const padR = 24;
  const padT = 22;
  const padB = 34;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const maxY = Math.max(1, points[points.length - 1].total);
  const gridSteps = Math.min(4, Math.max(2, maxY));

  for (let s = 0; s <= gridSteps; s++) {
    const val = Math.round((maxY / gridSteps) * s);
    const y = padT + chartH - (val / maxY) * chartH;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.setLineDash(s === 0 ? [] : [3, 3]);
    ctx.moveTo(padL, y);
    ctx.lineTo(W - padR, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#64748b';
    ctx.font = '500 9.5px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(val), padL - 7, y);
  }

  const coords = points.map((pt, i) => ({
    x: padL + (i / (points.length - 1)) * chartW,
    y: padT + chartH - (pt.total / maxY) * chartH,
    label: pt.label,
    total: pt.total,
  }));

  // Gradient area fill
  const grad = ctx.createLinearGradient(0, padT, 0, padT + chartH);
  grad.addColorStop(0, 'rgba(5, 150, 105, 0.28)');
  grad.addColorStop(1, 'rgba(5, 150, 105, 0.02)');

  ctx.beginPath();
  ctx.moveTo(coords[0].x, padT + chartH);
  coords.forEach((c) => ctx.lineTo(c.x, c.y));
  ctx.lineTo(coords[coords.length - 1].x, padT + chartH);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Stroke line
  ctx.beginPath();
  coords.forEach((c, i) => {
    if (i === 0) ctx.moveTo(c.x, c.y);
    else ctx.lineTo(c.x, c.y);
  });
  ctx.strokeStyle = '#059669';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Dots + sparse labels
  const labelStride = Math.max(1, Math.ceil(coords.length / 8));
  coords.forEach((c, i) => {
    if (i === coords.length - 1 || i === 0 || i % labelStride === 0) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#475569';
      ctx.font = '500 8.5px Helvetica, Arial, sans-serif';
      ctx.textAlign = i === 0 ? 'left' : i === coords.length - 1 ? 'right' : 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(c.label, c.x, padT + chartH + 8);
    }
  });

  // Final total label
  const last = coords[coords.length - 1];
  ctx.fillStyle = '#047857';
  ctx.font = 'bold 10px Helvetica, Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`${last.total} total`, last.x, Math.max(padT + 10, last.y - 6));

  return canvas.toDataURL('image/png');
}

export function downloadFullElectionResultsPDF(
  positions: Position[],
  votes: VoteRecord[],
  config: ElectionConfig,
  tallies: TalliesData,
  parties: Party[] = []
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();   // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;          // 182mm
  let y = margin;

  const ensureSpace = (requiredHeight: number) => {
    if (y + requiredHeight > pageHeight - 19) {
      doc.addPage();
      y = margin + 4;
    }
  };

  // Party lookup maps
  const partyById = new Map<string, Party>();
  const partyByName = new Map<string, Party>();
  parties.forEach((p) => {
    partyById.set(p.id, p);
    partyByName.set(p.name.toLowerCase(), p);
  });

  const resolveParty = (
    candidateId?: string,
    positionId?: string,
    fallbackPartyId?: string,
    fallbackPartyName?: string
  ) => {
    const pos = positions.find((p) => p.id === positionId);
    const cand = pos?.candidates?.find((c) => c.id === candidateId);
    const pId = cand?.partyId || fallbackPartyId;
    const pName = cand?.partyName || fallbackPartyName;
    if (pId && partyById.has(pId)) {
      const p = partyById.get(pId)!;
      return { name: p.name, color: p.color || FALLBACK_COLORS[0] };
    }
    if (pName && partyByName.has(pName.toLowerCase())) {
      const p = partyByName.get(pName.toLowerCase())!;
      return { name: p.name, color: p.color || FALLBACK_COLORS[0] };
    }
    if (pName && pName.trim()) {
      return { name: pName.trim(), color: '#475569' };
    }
    return { name: 'Independent', color: '#64748b' };
  };

  // Compute aggregated party standings
  const partyStatsMap = new Map<string, { name: string; color: string; votes: number; candidatesCount: number }>();
  parties.forEach((p, idx) => {
    partyStatsMap.set(p.name.toLowerCase(), {
      name: p.name,
      color: p.color || FALLBACK_COLORS[idx % FALLBACK_COLORS.length],
      votes: 0,
      candidatesCount: 0,
    });
  });

  positions.forEach((pos) => {
    (pos.candidates || []).forEach((c) => {
      const resolved = resolveParty(c.id, pos.id, c.partyId, c.partyName);
      const key = resolved.name.toLowerCase();
      const entry = partyStatsMap.get(key) || {
        name: resolved.name,
        color: resolved.color,
        votes: 0,
        candidatesCount: 0,
      };
      entry.candidatesCount += 1;
      partyStatsMap.set(key, entry);
    });
  });

  votes.forEach((v) => {
    if (!v.selections) return;
    Object.entries(v.selections).forEach(([posId, sel]) => {
      const resolved = resolveParty(sel.candidateId, posId, sel.partyId, sel.partyName);
      const key = resolved.name.toLowerCase();
      const entry = partyStatsMap.get(key) || {
        name: resolved.name,
        color: resolved.color,
        votes: 0,
        candidatesCount: 0,
      };
      entry.votes += 1;
      partyStatsMap.set(key, entry);
    });
  });

  const partyListRaw = Array.from(partyStatsMap.values()).sort((a, b) => b.votes - a.votes);
  const partyTotalVotes = partyListRaw.reduce((s, p) => s + p.votes, 0);
  const partyRows: ResolvedParty[] = partyListRaw.map((p) => ({
    ...p,
    pct: partyTotalVotes > 0 ? (p.votes / partyTotalVotes) * 100 : 0,
  }));

  // =========================================================================
  // PAGE 1: EXECUTIVE HEADER
  // =========================================================================
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(margin, y, contentWidth, 35, 3.5, 3.5, 'F');

  // Subtle emerald accent bar along top edge of header
  doc.setFillColor(16, 185, 129);
  doc.roundedRect(margin, y, contentWidth, 2.2, 1, 1, 'F');

  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text(
    `${(config.organizationName || 'HUDA STUDENT UNION').toUpperCase()}  ·  ACADEMIC YEAR ${config.academicYear || '2027-2028'}`,
    margin + 7,
    y + 9.5
  );

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(
    truncateText(config.electionTitle || config.appName || 'HUDA Election 2027', 42),
    margin + 7,
    y + 18.5
  );

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Official Results Report  ·  Party Graphs, Vote Counts & Percentages', margin + 7, y + 25.5);

  doc.setTextColor(148, 163, 184);
  doc.setFontSize(7.2);
  doc.text(`Generated ${new Date().toLocaleString()}`, margin + 7, y + 31.2);

  // Status badge top right
  const statusText = (config.status || 'active').toUpperCase();
  const isActive = statusText === 'ACTIVE';
  doc.setFillColor(isActive ? 6 : 51, isActive ? 78 : 65, isActive ? 59 : 85);
  doc.roundedRect(pageWidth - margin - 38, y + 10, 31, 9, 2.5, 2.5, 'F');
  doc.setTextColor(isActive ? 167 : 226, isActive ? 243 : 232, isActive ? 208 : 240);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(statusText, pageWidth - margin - 22.5, y + 15.8, { align: 'center' });

  y += 41;

  // =========================================================================
  // KPI METRIC STRIP
  // =========================================================================
  const totalCandidates = positions.reduce((acc, p) => acc + (p.candidates?.length || 0), 0);
  const totalPositionVotes = Object.values(tallies.totals).reduce((a, b) => a + b, 0);

  const kpis = [
    { label: 'TOTAL BALLOTS', value: String(votes.length), sub: 'Verified voters', accent: [15, 23, 42] as [number, number, number] },
    { label: 'CONTESTED POSITIONS', value: String(positions.length), sub: 'Election offices', accent: [37, 99, 235] as [number, number, number] },
    { label: 'REGISTERED PARTIES', value: String(parties.length || partyRows.length), sub: `${totalCandidates} candidates`, accent: [124, 58, 237] as [number, number, number] },
    { label: 'TOTAL VOTES TALLIED', value: String(totalPositionVotes), sub: 'Across all offices', accent: [5, 150, 105] as [number, number, number] },
  ];

  const cardGap = 4;
  const cardW = (contentWidth - cardGap * 3) / 4;
  const cardH = 21;

  kpis.forEach((k, idx) => {
    const cx = margin + idx * (cardW + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(cx, y, cardW, cardH, 2.5, 2.5, 'FD');

    // Top tiny color bar
    doc.setFillColor(k.accent[0], k.accent[1], k.accent[2]);
    doc.roundedRect(cx + 4, y + 3.2, 8, 1.3, 0.6, 0.6, 'F');

    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.text(k.label, cx + 4, y + 8);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.text(k.value, cx + 4, y + 14.8);

    doc.setTextColor(148, 163, 184);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.text(k.sub, cx + 4, y + 18.8);
  });

  y += cardH + 7;

  // =========================================================================
  // EXECUTIVE WINNERS / LEADERS SUMMARY TABLE
  // =========================================================================
  if (positions.length > 0) {
    const rowH = 7.5;
    const summaryH = 14 + Math.min(positions.length, 10) * rowH;
    ensureSpace(summaryH + 4);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('Election Summary — Leading Candidates', margin, y + 3);
    y += 6;

    // Header
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(margin, y, contentWidth, 7.5, 1.5, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.text('POSITION', margin + 4, y + 5);
    doc.text('LEADING / WINNER', margin + 52, y + 5);
    doc.text('PARTY', margin + 104, y + 5);
    doc.text('VOTES', margin + 146, y + 5, { align: 'right' });
    doc.text('SHARE', margin + 163, y + 5, { align: 'right' });
    doc.text('MARGIN', pageWidth - margin - 4, y + 5, { align: 'right' });
    y += 7.5;

    positions.forEach((pos, idx) => {
      if (y + rowH > pageHeight - 19) {
        doc.addPage();
        y = margin + 4;
      }

      const posTotal = tallies.totals[pos.id] || 0;
      const ranked = (pos.candidates || [])
        .map((c) => {
          const cnt = tallies.counts[pos.id]?.[c.id] || 0;
          const rp = resolveParty(c.id, pos.id, c.partyId, c.partyName);
          return { name: c.name, party: rp.name, color: rp.color, votes: cnt };
        })
        .sort((a, b) => b.votes - a.votes);

      if (idx % 2 === 0) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentWidth, rowH, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + rowH, pageWidth - margin, y + rowH);

      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.text(truncateText(pos.title, 26), margin + 4, y + 5);

      if (ranked.length === 0 || posTotal === 0) {
        doc.setTextColor(148, 163, 184);
        doc.setFont('helvetica', 'italic');
        doc.text('No votes recorded', margin + 52, y + 5);
        doc.text('—', margin + 104, y + 5);
        doc.text('0', margin + 146, y + 5, { align: 'right' });
        doc.text('0.0%', margin + 163, y + 5, { align: 'right' });
        doc.text('—', pageWidth - margin - 4, y + 5, { align: 'right' });
      } else {
        const top = ranked[0];
        const runner = ranked[1];
        const isTie = runner && runner.votes === top.votes;
        const pct = (top.votes / posTotal) * 100;
        const marginVotes = runner ? top.votes - runner.votes : top.votes;
        const rgb = hexToRgb(top.color);

        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.text(
          isTie ? `TIE (${top.name} & ${runner.name})`.slice(0, 28) : truncateText(top.name, 26),
          margin + 52,
          y + 5
        );

        doc.setFillColor(rgb[0], rgb[1], rgb[2]);
        doc.circle(margin + 104, y + 3.8, 1.3, 'F');
        doc.setTextColor(71, 85, 105);
        doc.setFont('helvetica', 'normal');
        doc.text(truncateText(top.party, 19), margin + 107.2, y + 5);

        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.text(String(top.votes), margin + 146, y + 5, { align: 'right' });

        doc.setTextColor(5, 150, 105);
        doc.text(`${pct.toFixed(1)}%`, margin + 163, y + 5, { align: 'right' });

        doc.setTextColor(71, 85, 105);
        doc.setFont('helvetica', 'normal');
        doc.text(isTie ? 'TIE' : `+${marginVotes}`, pageWidth - margin - 4, y + 5, { align: 'right' });
      }

      y += rowH;
    });

    y += 8;
  }

  // =========================================================================
  // PARTY-BASED HIGH-DPI CHARTS (DONUT + VERTICAL COLUMN BAR)
  // =========================================================================
  if (partyRows.length > 0) {
    ensureSpace(68);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('Party-Based Analytics & Vote Share Graphs', margin, y + 3);
    y += 6;

    const chartGap = 4;
    const leftW = 86;
    const rightW = contentWidth - leftW - chartGap; // 92mm
    const chartBoxH = 58;

    // Left Box: Donut
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, leftW, chartBoxH, 2.5, 2.5, 'FD');
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.text('PARTY VOTE SHARE (DONUT)', margin + 4, y + 5.5);

    const donutImg = renderPartyDonutCanvas(partyRows, partyTotalVotes);
    if (donutImg) {
      doc.addImage(donutImg, 'PNG', margin + 2, y + 7, leftW - 4, chartBoxH - 9);
    }

    // Right Box: Bar Chart
    const rightX = margin + leftW + chartGap;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(rightX, y, rightW, chartBoxH, 2.5, 2.5, 'FD');
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.text('TOTAL VOTES BY PARTY (COUNT & %)', rightX + 4, y + 5.5);

    const barImg = renderPartyBarCanvas(partyRows);
    if (barImg) {
      doc.addImage(barImg, 'PNG', rightX + 2, y + 7, rightW - 4, chartBoxH - 9);
    }

    y += chartBoxH + 6;

    // Full-width Grouped Party vs Position Chart
    if (positions.length > 0 && partyTotalVotes > 0) {
      const groupedImg = renderPartyVsPositionCanvas(positions, partyRows, votes, partyById);
      if (groupedImg) {
        const groupedH = 56;
        ensureSpace(groupedH + 4);

        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(margin, y, contentWidth, groupedH, 2.5, 2.5, 'FD');
        doc.setTextColor(51, 65, 85);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.text('PARTY PERFORMANCE ACROSS POSITIONS', margin + 4, y + 5.5);
        doc.addImage(groupedImg, 'PNG', margin + 2, y + 7, contentWidth - 4, groupedH - 9);

        y += groupedH + 8;
      }
    }
  }

  // =========================================================================
  // POSITION-BY-POSITION GRAPHS, COUNTS & PERCENTAGE TABLES
  // =========================================================================
  if (positions.length > 0) {
    ensureSpace(22);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Detailed Results by Position', margin, y + 3);
    y += 7;
  }

  positions.forEach((pos, posIdx) => {
    const candidates = pos.candidates || [];
    const posTotal = tallies.totals[pos.id] || 0;

    const ranked = candidates
      .map((cand, originalIdx) => {
        const count = tallies.counts[pos.id]?.[cand.id] || 0;
        const pct = posTotal > 0 ? (count / posTotal) * 100 : 0;
        const rp = resolveParty(cand.id, pos.id, cand.partyId, cand.partyName);
        return {
          ...cand,
          partyLabel: rp.name,
          colorHex: rp.color || FALLBACK_COLORS[originalIdx % FALLBACK_COLORS.length],
          colorRgb: hexToRgb(rp.color, originalIdx),
          count,
          pct,
        };
      })
      .sort((a, b) => b.count - a.count);

    const topVotes = ranked[0]?.count || 0;
    const topTied = posTotal > 0 ? ranked.filter((c) => c.count === topVotes) : [];
    const leaderText =
      posTotal === 0
        ? 'No votes yet'
        : topTied.length > 1
        ? `Tie (${topTied.length} candidates · ${topVotes} votes each)`
        : `Leading: ${truncateText(ranked[0].name, 26)} (${topVotes} votes · ${ranked[0].pct.toFixed(1)}%)`;

    const barRowH = 14.5;
    const tableRowH = 6.8;
    const blockH =
      28 +
      Math.max(1, ranked.length) * barRowH +
      (ranked.length > 0 ? 11 + ranked.length * tableRowH : 0) +
      4;

    ensureSpace(blockH);

    // Outer Card
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, y, contentWidth, blockH, 3, 3, 'FD');

    // Header Band
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(margin + 0.4, y + 0.4, contentWidth - 0.8, 14.5, 2.6, 2.6, 'F');

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(`${posIdx + 1}. ${truncateText(pos.title, 44)}`, margin + 5, y + 6.5);

    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(truncateText(pos.subtitle || pos.description || `Position ${posIdx + 1}`, 56), margin + 5, y + 11.8);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(`${posTotal} Total Votes`, pageWidth - margin - 5, y + 6.5, { align: 'right' });

    doc.setTextColor(5, 150, 105);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.text(leaderText, pageWidth - margin - 5, y + 11.8, { align: 'right' });

    let iy = y + 18.5;

    // Stacked 100% Share Bar
    const stackW = contentWidth - 10;
    const stackH = 6.5;
    doc.setFillColor(226, 232, 240);
    doc.roundedRect(margin + 5, iy, stackW, stackH, 1.8, 1.8, 'F');

    if (posTotal > 0) {
      let sx = margin + 5;
      ranked.forEach((cand) => {
        if (cand.count <= 0) return;
        const sw = (cand.count / posTotal) * stackW;
        doc.setFillColor(cand.colorRgb[0], cand.colorRgb[1], cand.colorRgb[2]);
        doc.rect(sx, iy, sw, stackH, 'F');
        // Show inline % if segment is wide enough
        if (sw >= 16) {
          doc.setTextColor(255, 255, 255);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.5);
          doc.text(`${cand.pct.toFixed(0)}%`, sx + sw / 2, iy + 4.4, { align: 'center' });
        }
        sx += sw;
      });
    }

    iy += stackH + 4.5;

    // Candidate Horizontal Bar Graph Rows
    const barX = margin + 63;
    const barMaxW = contentWidth - 104;

    if (ranked.length === 0) {
      doc.setTextColor(148, 163, 184);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8);
      doc.text('No candidates registered for this position.', margin + 5, iy + 5);
      iy += barRowH;
    } else {
      ranked.forEach((cand, cIdx) => {
        const isLeading = posTotal > 0 && cand.count === topVotes && topVotes > 0;

        doc.setFillColor(cand.colorRgb[0], cand.colorRgb[1], cand.colorRgb[2]);
        doc.circle(margin + 7, iy + 4, 1.8, 'F');

        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.4);
        doc.text(truncateText(`#${cIdx + 1} ${cand.name}`, 28), margin + 11, iy + 4.2);

        doc.setTextColor(100, 116, 139);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.text(truncateText(cand.partyLabel, 28), margin + 11, iy + 8.5);

        // Bar track with quartile ticks
        const by = iy + 1.8;
        const bh = 6.8;
        doc.setFillColor(241, 245, 249);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(barX, by, barMaxW, bh, 1.6, 1.6, 'FD');

        doc.setDrawColor(203, 213, 225);
        [0.25, 0.5, 0.75].forEach((t) => {
          doc.line(barX + barMaxW * t, by, barX + barMaxW * t, by + bh);
        });

        if (cand.pct > 0) {
          const fw = Math.max(3, (cand.pct / 100) * barMaxW);
          doc.setFillColor(cand.colorRgb[0], cand.colorRgb[1], cand.colorRgb[2]);
          doc.roundedRect(barX, by, fw, bh, 1.6, 1.6, 'F');
        }

        // Right-aligned Count & Percentage
        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.text(`${cand.count} votes`, pageWidth - margin - 5, iy + 4.4, { align: 'right' });

        doc.setTextColor(isLeading ? 5 : 100, isLeading ? 150 : 116, isLeading ? 105 : 139);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.4);
        doc.text(
          `${cand.pct.toFixed(1)}%${isLeading ? ' · LEADING' : ''}`,
          pageWidth - margin - 5,
          iy + 9,
          { align: 'right' }
        );

        iy += barRowH;
      });

      // Compact structured table below the graph
      iy += 2;
      doc.setFillColor(248, 250, 252);
      doc.rect(margin + 5, iy, contentWidth - 10, 6.2, 'F');
      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.text('RANK', margin + 8, iy + 4.2);
      doc.text('CANDIDATE', margin + 20, iy + 4.2);
      doc.text('PARTY', margin + 78, iy + 4.2);
      doc.text('VOTES', margin + 132, iy + 4.2, { align: 'right' });
      doc.text('SHARE %', margin + 152, iy + 4.2, { align: 'right' });
      doc.text('DIFF', pageWidth - margin - 8, iy + 4.2, { align: 'right' });
      iy += 6.2;

      ranked.forEach((cand, idx) => {
        doc.setDrawColor(241, 245, 249);
        doc.line(margin + 5, iy + tableRowH, pageWidth - margin - 5, iy + tableRowH);

        doc.setTextColor(100, 116, 139);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.text(`#${idx + 1}`, margin + 8, iy + 4.6);

        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.text(truncateText(cand.name, 28), margin + 20, iy + 4.6);

        doc.setTextColor(71, 85, 105);
        doc.setFont('helvetica', 'normal');
        doc.text(truncateText(cand.partyLabel, 24), margin + 78, iy + 4.6);

        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.text(String(cand.count), margin + 132, iy + 4.6, { align: 'right' });

        doc.text(`${cand.pct.toFixed(1)}%`, margin + 152, iy + 4.6, { align: 'right' });

        const diff = cand.count - topVotes;
        doc.setTextColor(diff === 0 ? 5 : 100, diff === 0 ? 150 : 116, diff === 0 ? 105 : 139);
        doc.text(diff === 0 ? 'Leader' : String(diff), pageWidth - margin - 8, iy + 4.6, { align: 'right' });

        iy += tableRowH;
      });
    }

    y += blockH + 6;
  });

  // =========================================================================
  // TURNOUT TIMELINE GRAPH
  // =========================================================================
  if (votes.length > 0) {
    const timelineImg = renderTurnoutTimelineCanvas(votes);
    if (timelineImg) {
      const boxH = 48;
      ensureSpace(boxH + 8);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(margin, y, contentWidth, boxH, 2.5, 2.5, 'FD');
      doc.setTextColor(51, 65, 85);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text('CUMULATIVE VOTING TURNOUT TIMELINE', margin + 5, y + 6);
      doc.addImage(timelineImg, 'PNG', margin + 2, y + 7.5, contentWidth - 4, boxH - 9.5);
      y += boxH + 8;
    }
  }

  // =========================================================================
  // RECORDED BALLOTS AUDIT LOG
  // =========================================================================
  if (votes.length > 0) {
    ensureSpace(32);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(`Verified Voter Ballots Log (${votes.length} Total)`, margin, y + 3);
    y += 6;

    const drawHeader = () => {
      doc.setFillColor(15, 23, 42);
      doc.rect(margin, y, contentWidth, 7.5, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.text('#', margin + 3, y + 5);
      doc.text('VOTER FULL NAME', margin + 12, y + 5);
      doc.text('AD NO', margin + 53, y + 5);
      doc.text('TIME', margin + 76, y + 5);
      doc.text('BALLOT SELECTIONS', margin + 96, y + 5);
      doc.text('RECEIPT', pageWidth - margin - 3, y + 5, { align: 'right' });
      y += 7.5;
    };

    drawHeader();

    votes.forEach((v, idx) => {
      if (y + 7.5 > pageHeight - 20) {
        doc.addPage();
        y = margin + 4;
        drawHeader();
      }

      if (idx % 2 === 0) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentWidth, 7.2, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 7.2, pageWidth - margin, y + 7.2);

      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.text(String(idx + 1), margin + 3, y + 4.8);

      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.text(truncateText(v.voterName || 'Anonymous', 21), margin + 12, y + 4.8);

      doc.setFont('helvetica', 'normal');
      doc.text(truncateText(v.adNo || v.voterId || 'N/A', 12), margin + 53, y + 4.8);

      const timeStr = new Date(v.submittedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      doc.setTextColor(100, 116, 139);
      doc.text(timeStr, margin + 76, y + 4.8);

      const summary = positions
        .map((p) => {
          const sel = v.selections?.[p.id];
          if (!sel?.candidateName) return null;
          return `${truncateText(p.title, 8)}: ${truncateText(sel.candidateName, 14)}`;
        })
        .filter(Boolean)
        .join('  |  ');

      doc.setTextColor(51, 65, 85);
      doc.text(truncateText(summary || '—', 38), margin + 96, y + 4.8);

      doc.setTextColor(100, 116, 139);
      doc.setFontSize(6);
      doc.text((v.verificationHash || '').slice(0, 12), pageWidth - margin - 3, y + 4.8, {
        align: 'right',
      });

      y += 7.2;
    });

    y += 10;
  }

  // =========================================================================
  // OFFICIAL CERTIFICATION SIGN-OFF
  // =========================================================================
  ensureSpace(26);
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y + 12, margin + 62, y + 12);
  doc.line(pageWidth - margin - 62, y + 12, pageWidth - margin, y + 12);

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('Returning Officer Signature', margin, y + 16.5);
  doc.text('Chief Election Commissioner', pageWidth - margin, y + 16.5, { align: 'right' });

  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.text('Certified official count from digital ballot database', margin, y + 20.5);
  doc.text(`Report ID: ${Date.now().toString(36).toUpperCase()}`, pageWidth - margin, y + 20.5, {
    align: 'right',
  });

  // =========================================================================
  // CONSISTENT FOOTER ON EVERY PAGE
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);

    doc.setTextColor(148, 163, 184);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(
      `${config.appName || 'HUDA Election 2027'}  ·  Official Results Report`,
      margin,
      pageHeight - 7.5
    );
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 7.5, {
      align: 'right',
    });
  }

  const safeTitle = (config.appName || 'huda_election_2027')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  doc.save(`${safeTitle || 'election'}_full_results_report.pdf`);
}
