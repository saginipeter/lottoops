import { NextRequest, NextResponse } from "next/server";
import { getApiSession } from "@/lib/api-session";
import { prisma } from "@/lib/prisma";
import { queryInventoryActivity } from "@/lib/activity-log";
import { readableReportText } from "@/lib/report-readable-text";
import { endOfReportDate, formatReportInstantDate, formatReportTimestamp, startOfReportDate } from "@/lib/report-timestamp";

const INVENTORY_COST_RATE = 0.95;
// Match the API: each row/total rounds 95% of its own gross, not the sum of rounded child costs.
const roundCurrency = (amount: number) => Math.round((amount + Number.EPSILON) * 100) / 100;

function escapeCSV(val: unknown): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCSV(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(escapeCSV).join(",")];
  for (const row of rows) lines.push(row.map(escapeCSV).join(","));
  return lines.join("\r\n");
}

function pdfText(value: unknown): string {
  return String(value ?? "").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function buildSimplePdf(title: string, subtitle: string, rows: string[]): Buffer {
  const lines = [title, subtitle, "", ...rows].flatMap((line) => {
    const text = String(line);
    return text.length <= 105 ? [text] : text.match(/.{1,105}(?:\s|$)/g)?.map((part) => part.trimEnd()) ?? [text.slice(0, 105)];
  });
  const content = ["BT", "/F1 9 Tf", "45 760 Td", ...lines.flatMap((line, index) => [index === 0 ? "/F1 14 Tf" : index === 1 ? "/F1 9 Tf" : "/F1 8 Tf", `(${pdfText(line)}) Tj`, "0 -14 Td"]), "ET"].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(content, "ascii")} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, "ascii"));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, "ascii");
}

// GET /api/reports/export?type=shifts|games|inventory|activity&from=YYYY-MM-DD&to=YYYY-MM-DD
export async function GET(req: NextRequest) {
  const session = await getApiSession();
  if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!prisma) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") ?? "shifts";
  const format = searchParams.get("format") ?? "csv";
  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");

  const useReportCloseDateRange = type === "shifts" || type === "games";
  const toDate = toParam
    ? (useReportCloseDateRange ? endOfReportDate(toParam) : new Date(toParam + "T23:59:59")) ?? new Date(Number.NaN)
    : new Date();
  const fromDate = fromParam
    ? (useReportCloseDateRange ? startOfReportDate(fromParam) : new Date(fromParam + "T00:00:00")) ?? new Date(Number.NaN)
    : new Date(toDate.getTime() - 30 * 24 * 60 * 60 * 1000);
  if (!Number.isFinite(fromDate.getTime()) || !Number.isFinite(toDate.getTime()) || fromDate > toDate) {
    return NextResponse.json({ error: "Invalid report date range." }, { status: 400 });
  }

  const rangeFromLabel = fromParam ?? fromDate.toISOString().slice(0, 10);
  const rangeToLabel = toParam ?? toDate.toISOString().slice(0, 10);

  const shifts = await prisma.shift.findMany({
    where: {
      storeId: session.storeId,
      status: "CLOSED",
      closedAt: { gte: fromDate, lte: toDate },
    },
    include: {
      openedBy: { select: { name: true } },
      closedBy: { select: { name: true } },
      lines: {
        include: {
          pack: {
            include: {
              game: { select: { id: true, name: true, gameNumber: true, price: true } },
            },
          },
        },
      },
    },
    orderBy: { closedAt: "desc" },
  });

  let csv = "";
  let filename = "";

  if (type === "shifts") {
    const headers = [
      "Shift", "Report Date (America/Chicago)", "Terminal", "Opened At", "Closed At (America/Chicago)", "Opened By", "Closed By",
      "Opening Total Tickets (shift-scoped)", "Tickets Tracked", "Ending Active Stock (shift-scoped)",
      "Ticket Value 100% ($)", "Cost 95% ($)", "Net Value Difference ($)", "Margin %",
      "Register Scratch Off Sales ($)", "Difference (register minus system) ($)",
    ];

    const rows = (shifts as any[]).map((shift) => {
      let gross = 0, tickets = 0, totalTickets = 0;
      let activeStock: number | null = 0;
      for (const line of shift.lines) {
        const sold = Number(line.ticketsSold ?? 0);
        const sales = Number(line.salesAmount ?? 0);
        gross += sales;
        tickets += sold;
        totalTickets += line.beginningTicket;
        activeStock = activeStock === null || line.endingTicket == null ? null : activeStock + line.endingTicket;
      }
      gross = roundCurrency(gross);
      const cogs = roundCurrency(gross * INVENTORY_COST_RATE);
      const net = roundCurrency(gross - cogs);
      return [
        shift.shiftNumber == null ? "Unnumbered" : `Shift ${shift.shiftNumber}`,
        shift.closedAt ? formatReportInstantDate(shift.closedAt) : "Not recorded",
        shift.terminalId ?? "Not recorded",
        formatReportTimestamp(shift.openedAt),
        shift.closedAt ? formatReportTimestamp(shift.closedAt) : "Not recorded",
        shift.openedBy.name,
        shift.closedBy?.name ?? "",
        totalTickets,
        tickets,
        activeStock,
        gross.toFixed(2),
        cogs.toFixed(2),
        net.toFixed(2),
        gross > 0 ? ((net / gross) * 100).toFixed(1) : "0.0",
        shift.registerScratchOffSales == null ? "Not recorded" : Number(shift.registerScratchOffSales).toFixed(2),
        shift.registerScratchOffSales == null ? "Not recorded" : roundCurrency(Number(shift.registerScratchOffSales) - gross).toFixed(2),
      ];
    });
    csv = buildCSV(headers, rows);
    filename = `shifts_${rangeFromLabel}_${rangeToLabel}.csv`;
  } else if (type === "games") {
    // Opening/ending stock is summed per shift, not a current inventory snapshot.
    const gameMap = new Map<string, {
      id: string; gameNumber: string; name: string;
      totalTickets: number; tickets: number; activeStock: number | null; sales: number;
    }>();
    for (const shift of shifts) {
      for (const line of shift.lines) {
        const key = line.pack.game.id;
        const existing = gameMap.get(key) ?? {
          id: key,
          gameNumber: line.pack.game.gameNumber ?? "",
          name: line.pack.game.name,
          tickets: 0,
          totalTickets: 0,
          activeStock: 0,
          sales: 0,
        };
        existing.tickets += Number(line.ticketsSold ?? 0);
        existing.totalTickets += line.beginningTicket;
        existing.activeStock = existing.activeStock === null || line.endingTicket == null ? null : existing.activeStock + line.endingTicket;
        existing.sales += Number(line.salesAmount ?? 0);
        gameMap.set(key, existing);
      }
    }
    const headers = [
      "Game #", "Game Name", "Opening Total Tickets (shift-scoped)", "Tickets Tracked",
      "Ending Active Stock (shift-scoped)", "Ticket Value 100% ($)", "Cost 95% ($)", "Net Value Difference ($)", "Margin %",
    ];
    const rows = Array.from(gameMap.values())
      .sort((a, b) => b.sales - a.sales)
      .map((g) => {
        const sales = roundCurrency(g.sales);
        const cost = roundCurrency(sales * INVENTORY_COST_RATE);
        const net = roundCurrency(sales - cost);
        return [
          g.gameNumber,
          g.name,
          g.totalTickets,
          g.tickets,
          g.activeStock,
          sales.toFixed(2),
          cost.toFixed(2),
          net.toFixed(2),
          sales > 0 ? ((net / sales) * 100).toFixed(1) : "0.0",
        ];
      });
    const totals = Array.from(gameMap.values()).reduce<{
      totalTickets: number; tickets: number; activeStock: number | null; sales: number;
    }>((sum, game) => ({
      totalTickets: sum.totalTickets + game.totalTickets,
      tickets: sum.tickets + game.tickets,
      activeStock: sum.activeStock === null || game.activeStock === null ? null : sum.activeStock + game.activeStock,
      sales: sum.sales + game.sales,
    }), { totalTickets: 0, tickets: 0, activeStock: 0, sales: 0 });
    const gross = roundCurrency(totals.sales);
    const cost = roundCurrency(gross * INVENTORY_COST_RATE);
    const net = roundCurrency(gross - cost);
    rows.push([
      "", "Total (shift-scoped)", totals.totalTickets, totals.tickets, totals.activeStock,
      gross.toFixed(2), cost.toFixed(2), net.toFixed(2), gross > 0 ? ((net / gross) * 100).toFixed(1) : "0.0",
    ]);
    csv = buildCSV(headers, rows);
    filename = `games_${rangeFromLabel}_${rangeToLabel}.csv`;
  } else if (type === "inventory") {
    // Current inventory snapshot
    const hasInventoryDateFilter = Boolean(fromParam?.trim() || toParam?.trim());
    const packs = await prisma.pack.findMany({
      where: {
        storeId: session.storeId,
        ...(hasInventoryDateFilter ? { OR: [
          { status: { in: ["BACK_STOCK", "ACTIVE"] } },
          { receivedAt: { gte: fromDate, lte: toDate } },
        ] } : {}),
      },
      include: { game: { select: { name: true, gameNumber: true, price: true } } },
      orderBy: { receivedAt: "desc" },
    });
    const headers = ["Serial #", "Game #", "Game Name", "Status", "Ticket Price ($)", "Qty", "Cost ($)", "Retail Value ($)", "Received At", "Activation Date/Timestamp"];

    const rows = (packs as any[]).map((p) => [
      p.serialNumber, p.game.gameNumber, p.game.name, p.status,
      Number(p.ticketPrice ?? p.game.price).toFixed(2),
      p.ticketQuantity ?? "",
      Number(p.cost).toFixed(2),
      Number(p.retailValue).toFixed(2),
      formatReportTimestamp(p.receivedAt),
      p.activatedAt ? formatReportTimestamp(p.activatedAt) : "Not activated",
    ]);
    rows.push(["", "", `Total packs: ${packs.length}`, "", "", "", "", "", "", ""]);
    csv = buildCSV(headers, rows);
    filename = hasInventoryDateFilter
      ? `inventory_${rangeFromLabel}_${rangeToLabel}.csv`
      : "inventory_all.csv";
  } else if (type === "activity") {
    const logs = await queryInventoryActivity(session.storeId, {
      from: fromDate,
      to: toDate,
      limit: 2000,
    });
    const headers = ["Timestamp", "Action", "Area", "Detail", "Performed By", "Terminal"];
    const rows = logs.map((row: unknown) => {
      const entry = row as {
        createdAt: Date | string;
        action: string;
        entityType: string;
        entityId: string | null;
        detail: string;
        performedByName: string | null;
        terminalId: string | null;
      };
      return [
        formatReportTimestamp(entry.createdAt),
        entry.action,
        entry.entityType,
        readableReportText(entry.detail),
        entry.performedByName ?? "Not recorded",
        entry.terminalId ?? "",
      ];
    });
    csv = buildCSV(headers, rows);
    filename = `activity_${fromDate.toISOString().slice(0, 10)}_${toDate.toISOString().slice(0, 10)}.csv`;
  } else {
    return NextResponse.json({ error: "Invalid export type. Use: shifts, games, inventory, activity" }, { status: 400 });
  }

  if (format === "pdf") {
    if (type === "shifts") {
      const rows = (shifts as any[]).flatMap((shift) => {
        const tickets = shift.lines.reduce((sum: number, line: any) => sum + Number(line.ticketsSold ?? 0), 0);
        const sales = shift.lines.reduce((sum: number, line: any) => sum + Number(line.salesAmount ?? 0), 0);
        const registerAmount = shift.registerScratchOffSales == null ? "Not recorded" : `$${Number(shift.registerScratchOffSales).toFixed(2)}`;
        const difference = shift.registerScratchOffSales == null ? "Not recorded" : `$${roundCurrency(Number(shift.registerScratchOffSales) - sales).toFixed(2)}`;
        const reportDate = shift.closedAt ? formatReportInstantDate(shift.closedAt) : "Not recorded";
        const closedAt = shift.closedAt ? formatReportTimestamp(shift.closedAt) : "Not recorded";
        return [`${shift.shiftNumber == null ? "Unnumbered shift" : `Shift ${shift.shiftNumber}`} · ${shift.terminalId ?? "Terminal not recorded"} · ${formatReportTimestamp(shift.openedAt)}`, `Report Date (America/Chicago): ${reportDate}`, `Closed At (America/Chicago): ${closedAt}`, `${shift.openedBy.name} → ${shift.closedBy?.name ?? "Not recorded"}`, `Tickets tracked: ${tickets} | System tracked ticket value: $${sales.toFixed(2)}`, `Register Scratch Off Sales: ${registerAmount} | Difference: ${difference}`, ""];
      });
      const pdf = buildSimplePdf("LottoOps Shift Report", `${rangeFromLabel} through ${rangeToLabel}`, rows);
      return new NextResponse(pdf as unknown as BodyInit, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="shifts_${rangeFromLabel}.pdf"` } });
    }
    if (type === "activity") {
      const logs = await queryInventoryActivity(session.storeId, { from: fromDate, to: toDate, limit: 2000 });
      const rows = logs.map((entry: any) => `${formatReportTimestamp(entry.createdAt)} | ${entry.action} | ${entry.performedByName ?? "Not recorded"} | ${readableReportText(entry.detail) ?? ""}`);
      const pdf = buildSimplePdf("LottoOps Activity Log", `${fromDate.toISOString().slice(0, 10)} through ${toDate.toISOString().slice(0, 10)}`, rows);
      return new NextResponse(pdf as unknown as BodyInit, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="activity_${fromDate.toISOString().slice(0, 10)}.pdf"` } });
    }
    return NextResponse.json({ error: "PDF is available for shifts and activity reports." }, { status: 400 });
  }

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
