import { NextRequest, NextResponse } from "next/server";
import type { PackStatus, Prisma } from "@prisma/client";
import { getApiSession } from "@/lib/api-session";
import { prisma } from "@/lib/prisma";
import { parseReportDateRange } from "@/lib/report-date-range";

const PACK_STATUSES: PackStatus[] = ["BACK_STOCK", "ACTIVE", "RETURNED", "SOLD_OUT", "COMPLETED"];
const CURRENT_STOCK_STATUSES: PackStatus[] = ["BACK_STOCK", "ACTIVE"];

export async function GET(req: NextRequest) {
  const session = await getApiSession();
  if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!prisma) return NextResponse.json({ error: "Database unavailable" }, { status: 503 });

  const { searchParams } = new URL(req.url);
  const hasDateFilter = Boolean(searchParams.get("from")?.trim() || searchParams.get("to")?.trim());
  const range = parseReportDateRange(searchParams);
  if ("error" in range) return NextResponse.json({ error: range.error }, { status: 400 });
  const status = searchParams.get("status");
  const statusFilter = PACK_STATUSES.includes(status as PackStatus) ? status as PackStatus : undefined;
  const q = searchParams.get("q")?.trim();
  const filters: Prisma.PackWhereInput[] = [];
  if (q) filters.push({
    OR: [
      { serialNumber: { contains: q, mode: "insensitive" } },
      { gameNumber: { contains: q, mode: "insensitive" } },
      { packNumber: { contains: q, mode: "insensitive" } },
      { game: { name: { contains: q, mode: "insensitive" } } },
    ],
  });
  if (hasDateFilter && statusFilter && !CURRENT_STOCK_STATUSES.includes(statusFilter)) {
    filters.push({ receivedAt: { gte: range.fromDate, lte: range.toDate } });
  } else if (hasDateFilter && !statusFilter) {
    filters.push({ OR: [
      { status: { in: CURRENT_STOCK_STATUSES } },
      { receivedAt: { gte: range.fromDate, lte: range.toDate } },
    ] });
  }

  const packs = await prisma.pack.findMany({
    where: {
      storeId: session.storeId,
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(filters.length ? { AND: filters } : {}),
    },
    select: {
      id: true,
      serialNumber: true,
      gameNumber: true,
      packNumber: true,
      status: true,
      ticketPrice: true,
      ticketQuantity: true,
      retailValue: true,
      removalReason: true,
      removalReasonText: true,
      removalReasonAt: true,
      activeRemovalReason: true,
      activeRemovalSourceSlotId: true,
      activeRemovalReversedAt: true,
      receivedAt: true,
      activatedAt: true,
      game: { select: { name: true, gameNumber: true, price: true } },
      slot: { select: { id: true, slotNumber: true } },
    },
    orderBy: { receivedAt: "desc" },
    take: 1000,
  });

  const counts: Record<string, number> = packs.reduce((acc: Record<string, number>, p: { status: string }) => {
    acc[p.status] = (acc[p.status] ?? 0) + 1;
    return acc;
  }, {});

  return NextResponse.json({ packs, counts });
}
