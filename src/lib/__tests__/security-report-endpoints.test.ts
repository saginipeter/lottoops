import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { NextRequest } from "next/server";

const require = createRequire(import.meta.url);

test("security report endpoints return exact scan and login audit fields for managers", async (context) => {
  const paths = ["../api-session", "../permissions", "../prisma"].map((path) => require.resolve(path));
  const originals = paths.map((path) => require.cache[path]);
  let session: { storeId: string; role: string } | null = null;
  const queries: Array<{ sql: string; values: unknown[] }> = [];
  const fakePrisma = {
    $queryRawUnsafe: async (sql: string, ...values: unknown[]) => {
      queries.push({ sql, values });
      if (sql.includes("FROM live_scan_events")) {
        return [{
          id: "scan-1",
          ticketBarcode: "12345678901001",
          scannedAt: new Date("2026-12-15T02:34:56.789Z"),
          packSerialNumber: "PACK-1",
          packNumber: "0001",
          gameNumber: "1234",
          gameName: "Lucky Game",
          displayNumber: "7",
          employeeId: "employee-1",
          employeeName: "Night Operator",
          employeeEmail: "night@example.test",
          employeeRole: "EMPLOYEE",
          terminalId: "T2",
          shiftId: "shift-2",
          shiftNumber: 2,
          loginSessionId: "login-1",
          signedInAt: new Date("2026-12-15T01:00:00.000Z"),
          endedAt: null,
          ticketPrice: "5.00",
        }];
      }
      return [{
        id: "login-1",
        userId: "employee-1",
        userName: "Night Operator",
        userEmail: "night@example.test",
        role: "EMPLOYEE",
        terminalId: "T2",
        shiftId: "shift-2",
        shiftNumber: 2,
        signedInAt: new Date("2026-12-15T01:00:00.000Z"),
        endedAt: new Date("2026-12-15T04:00:00.000Z"),
        endedReason: "LOGOUT",
      }];
    },
  };
  const replacements = [
    { getApiSession: async () => session },
    { isManagerOrAbove: (value: { role: string }) => value.role === "MANAGER" || value.role === "OWNER" },
    { prisma: fakePrisma },
  ];
  paths.forEach((path, index) => {
    require.cache[path] = { id: path, filename: path, loaded: true, exports: replacements[index] } as NodeJS.Module;
  });
  context.after(() => paths.forEach((path, index) => {
    if (originals[index]) require.cache[path] = originals[index];
    else delete require.cache[path];
  }));

  const { GET: getScans } = await import("../../app/api/reports/ticket-scan-times/route");
  const { GET: getLogins } = await import("../../app/api/reports/login/route");
  const request = (url: string) => new NextRequest(`http://localhost${url}`);

  assert.equal((await getScans(request("/api/reports/ticket-scan-times?from=2026-12-15&to=2026-12-15"))).status, 401);
  assert.equal((await getLogins(request("/api/reports/login?from=2026-12-15&to=2026-12-15"))).status, 401);

  session = { storeId: "store-authorized", role: "EMPLOYEE" };
  assert.equal((await getScans(request("/api/reports/ticket-scan-times?from=2026-12-15&to=2026-12-15"))).status, 403);
  assert.equal((await getLogins(request("/api/reports/login?from=2026-12-15&to=2026-12-15"))).status, 403);

  session = { storeId: "store-authorized", role: "MANAGER" };
  const scanResponse = await getScans(request("/api/reports/ticket-scan-times?from=2026-12-15&to=2026-12-15&terminalId=T2&shiftNumber=2"));
  assert.equal(scanResponse.status, 200);
  const scanData = await scanResponse.json();
  assert.equal(scanData.rows[0].ticketBarcode, "12345678901001");
  assert.equal(scanData.rows[0].scannedAt, "2026-12-15T02:34:56.789Z");
  assert.equal(scanData.rows[0].employeeName, "Night Operator");
  assert.equal(scanData.rows[0].terminalId, "T2");
  const scanQuery = queries.find(({ sql }) => sql.includes("FROM live_scan_events"));
  assert.ok(scanQuery);
  assert.equal(scanQuery.values[0], "store-authorized");
  assert.equal(scanQuery.values[3], "T2");
  assert.equal(scanQuery.values[5], 2);
  assert.match(scanQuery.sql, /e\.scanned_at >= \$2/);
  assert.match(scanQuery.sql, /ORDER BY e\.scanned_at DESC/);

  const loginResponse = await getLogins(request("/api/reports/login?from=2026-12-15&to=2026-12-15&status=ENDED"));
  assert.equal(loginResponse.status, 200);
  const loginData = await loginResponse.json();
  assert.equal(loginData.rows[0].userName, "Night Operator");
  assert.equal(loginData.rows[0].signedInAt, "2026-12-15T01:00:00.000Z");
  assert.equal(loginData.rows[0].endedAt, "2026-12-15T04:00:00.000Z");
  assert.equal(loginData.rows[0].endedReason, "LOGOUT");
  const loginQuery = queries.find(({ sql }) => sql.includes("FROM login_sessions"));
  assert.ok(loginQuery);
  assert.equal(loginQuery.values[0], "store-authorized");
  assert.equal(loginQuery.values[5], "ENDED");
  assert.match(loginQuery.sql, /ls\.signed_in_at <= \$3/);
  assert.match(loginQuery.sql, /ls\.ended_at IS NULL OR ls\.ended_at >= \$2/);
});

test("login report rejects malformed filters before querying", async (context) => {
  const paths = ["../api-session", "../permissions", "../prisma"].map((path) => require.resolve(path));
  const originals = paths.map((path) => require.cache[path]);
  let queried = false;
  const replacements = [
    { getApiSession: async () => ({ storeId: "store", role: "MANAGER" }) },
    { isManagerOrAbove: () => true },
    { prisma: { $queryRawUnsafe: async () => { queried = true; return []; } } },
  ];
  paths.forEach((path, index) => {
    require.cache[path] = { id: path, filename: path, loaded: true, exports: replacements[index] } as NodeJS.Module;
  });
  context.after(() => paths.forEach((path, index) => {
    if (originals[index]) require.cache[path] = originals[index];
    else delete require.cache[path];
  }));
  const { GET } = await import("../../app/api/reports/login/route");
  const response = await GET(new NextRequest("http://localhost/api/reports/login?from=not-a-date&to=2026-12-15"));
  assert.equal(response.status, 400);
  assert.equal(queried, false);
});
