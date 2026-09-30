/**
 * Automated Production-Grade Smoke Test Suite for HMS (Campusly)
 * Tests Frontend, Backend, Database, Authentication, Student Portal, and Management Portal
 */
const http = require('http');
const assert = require('assert');
const { PrismaClient } = require('@prisma/client');

const API_BASE = 'http://localhost:5001/api';
const FRONTEND_BASE = 'http://localhost:5173';

function request(path, options = {}) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const url = new URL(path.startsWith('http') ? path : `${API_BASE}${path}`);
    const reqOptions = {
      method: options.method || 'GET',
      headers: options.headers || {},
      timeout: options.timeout || 8000,
    };

    const req = http.request(url, reqOptions, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const duration = Date.now() - start;
        const buffer = Buffer.concat(chunks);
        const contentType = res.headers['content-type'] || '';
        let body;
        if (contentType.includes('application/json')) {
          try {
            body = JSON.parse(buffer.toString('utf8'));
          } catch (e) {
            body = buffer.toString('utf8');
          }
        } else {
          body = buffer.toString('utf8');
        }

        resolve({
          status: res.statusCode,
          headers: res.headers,
          body,
          duration,
        });
      });
    });

    req.on('error', (err) => reject(err));
    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Request to ${url} timed out`));
    });

    if (options.body) {
      if (typeof options.body === 'object' && !(options.body instanceof Buffer)) {
        req.setHeader('Content-Type', 'application/json');
        req.write(JSON.stringify(options.body));
      } else {
        req.write(options.body);
      }
    }

    req.end();
  });
}

async function runSmokeTests() {
  console.log('================================================================');
  console.log('        CAMPUSLY HOSTEL MANAGEMENT SYSTEM - SMOKE TEST         ');
  console.log('================================================================');
  console.log(`Execution Timestamp: ${new Date().toISOString()}`);
  console.log(`Backend Base URL:    ${API_BASE}`);
  console.log(`Frontend Base URL:   ${FRONTEND_BASE}\n`);

  const report = {
    timestamp: new Date().toISOString(),
    backendUrl: API_BASE,
    frontendUrl: FRONTEND_BASE,
    categories: {},
    total: 0,
    passed: 0,
    failed: 0,
    latencies: [],
  };

  async function runCheck(category, testName, testFn) {
    if (!report.categories[category]) {
      report.categories[category] = [];
    }
    report.total++;
    const tStart = Date.now();
    process.stdout.write(`  [${category}] ${testName}... `);
    try {
      const details = await testFn();
      const elapsed = Date.now() - tStart;
      report.passed++;
      report.latencies.push(elapsed);
      report.categories[category].push({
        name: testName,
        status: 'PASS',
        durationMs: elapsed,
        details: details || 'OK',
      });
      console.log(`✅ PASS (${elapsed}ms)`);
    } catch (err) {
      const elapsed = Date.now() - tStart;
      report.failed++;
      report.categories[category].push({
        name: testName,
        status: 'FAIL',
        durationMs: elapsed,
        error: err.message,
      });
      console.log(`❌ FAIL (${elapsed}ms): ${err.message}`);
    }
  }

  // -------------------------------------------------------------
  // 1. INFRASTRUCTURE & HEALTH
  // -------------------------------------------------------------
  console.log('--- 1. Infrastructure & Service Availability ---');

  await runCheck('INFRA', 'Backend Health Endpoint (/api/health)', async () => {
    const res = await request('/health');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.status, 'healthy');
    return `Status: ${res.body.status}, Service: ${res.body.service}`;
  });

  await runCheck('INFRA', 'Frontend Server Availability (Vite Port 5173)', async () => {
    const res = await request(FRONTEND_BASE);
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.includes('<!DOCTYPE html>') || res.body.includes('Campusly'), 'HTML payload not found');
    return `Vite HTML loaded, status ${res.status}`;
  });

  await runCheck('INFRA', 'Database Connectivity (Prisma PostgreSQL)', async () => {
    const prisma = new PrismaClient();
    try {
      const studentCount = await prisma.student.count({ where: { role: 'STUDENT' } });
      const adminCount = await prisma.student.count({ where: { role: { not: 'STUDENT' } } });
      const blockCount = await prisma.block.count();
      const roomCount = await prisma.room.count();
      assert.ok(studentCount >= 0);
      return `Database online: ${studentCount} students, ${adminCount} staff/admins, ${blockCount} blocks, ${roomCount} rooms`;
    } finally {
      await prisma.$disconnect();
    }
  });

  // -------------------------------------------------------------
  // 2. AUTHENTICATION & SECURITY
  // -------------------------------------------------------------
  console.log('\n--- 2. Authentication & RBAC Security ---');

  let studentToken = '';
  let studentUser = null;
  let adminToken = '';
  let adminUser = null;

  await runCheck('AUTH', 'Student Login with Valid Credentials', async () => {
    const res = await request('/auth/login', {
      method: 'POST',
      body: { jntuNo: 'FLEX0655A', password: 'Password@123' },
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.ok(res.body.token, 'Token missing');
    studentToken = res.body.token;
    studentUser = res.body.user;
    return `Logged in as ${studentUser.name} (${studentUser.jntuNo}, Role: ${studentUser.role})`;
  });

  await runCheck('AUTH', 'Admin Login with Valid Credentials', async () => {
    const res = await request('/management/auth/login', {
      method: 'POST',
      body: { username: 'ADMIN01', password: 'Password@123' },
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.ok(res.body.token, 'Admin token missing');
    adminToken = res.body.token;
    adminUser = res.body.user;
    return `Logged in as ${adminUser.username || adminUser.name} (${adminUser.role})`;
  });

  await runCheck('AUTH', 'Reject Invalid Credentials (401)', async () => {
    const res = await request('/auth/login', {
      method: 'POST',
      body: { jntuNo: 'FLEX0655A', password: 'WrongPassword!999' },
    });
    assert.strictEqual(res.status, 401);
    return 'Unauthorized response properly returned for incorrect password';
  });

  await runCheck('AUTH', 'RBAC Security: Student Denied Access to Management API (403)', async () => {
    const res = await request('/management/dashboard', {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.ok(res.status === 401 || res.status === 403, `Expected 401/403 but got ${res.status}`);
    return `Access correctly rejected with HTTP ${res.status}`;
  });

  await runCheck('AUTH', 'Unauthenticated Call Rejection on Protected API (401)', async () => {
    const res = await request('/management/dashboard');
    assert.strictEqual(res.status, 401);
    return 'Protected API rejects missing token with HTTP 401';
  });

  // -------------------------------------------------------------
  // 3. STUDENT PORTAL WORKFLOWS
  // -------------------------------------------------------------
  console.log('\n--- 3. Student Portal Core Modules ---');
  const studentHeaders = { Authorization: `Bearer ${studentToken}` };

  await runCheck('STUDENT', 'Student Dashboard Overview (/api/student/dashboard)', async () => {
    const res = await request('/student/dashboard', { headers: studentHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Student profile & stats loaded for ${res.body.student?.name || 'Resident'}`;
  });

  await runCheck('STUDENT', 'Room Details & Allocation (/api/student/my-room)', async () => {
    const res = await request('/student/my-room', { headers: studentHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Block: ${res.body.block || 'N/A'}, Room: ${res.body.roomNumber || res.body.room?.roomNumber || 'Assigned'}`;
  });

  await runCheck('STUDENT', 'Mess Indent Status & Config (/api/student/mess/indent)', async () => {
    const res = await request('/student/mess/indent', { headers: studentHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Cutoff times: Breakfast (${res.body.cutoffTimes?.BREAKFAST}), Lunch (${res.body.cutoffTimes?.LUNCH})`;
  });

  await runCheck('STUDENT', 'Mess Tokens History (/api/student/mess-tokens)', async () => {
    const res = await request('/student/mess-tokens', { headers: studentHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Token records: ${Array.isArray(res.body.tokens) ? res.body.tokens.length : 0}`;
  });

  await runCheck('STUDENT', 'Outing History & Requests (/api/student/outing-requests)', async () => {
    const res = await request('/student/outing-requests', { headers: studentHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Outings count: ${Array.isArray(res.body.requests) ? res.body.requests.length : 0}`;
  });

  await runCheck('STUDENT', 'Leave Applications (/api/student/leaves)', async () => {
    const res = await request('/student/leaves', { headers: studentHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Leaves count: ${Array.isArray(res.body.leaves) ? res.body.leaves.length : 0}`;
  });

  await runCheck('STUDENT', 'Notifications Feed (/api/student/notifications)', async () => {
    const res = await request('/student/notifications', { headers: studentHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Unread count: ${res.body.unreadCount ?? 0}, Items: ${res.body.notifications?.length ?? 0}`;
  });

  // -------------------------------------------------------------
  // 4. MANAGEMENT PORTAL WORKFLOWS
  // -------------------------------------------------------------
  console.log('\n--- 4. Management & Admin Portal Modules ---');
  const adminHeaders = { Authorization: `Bearer ${adminToken}` };

  await runCheck('MANAGEMENT', 'Operational Dashboard Overview (/api/management/dashboard)', async () => {
    const res = await request('/management/dashboard', { headers: adminHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Occupancy: ${res.body.stats?.totalOccupiedBeds || 0}/${res.body.stats?.totalBeds || 0} beds`;
  });

  await runCheck('MANAGEMENT', 'Block Management Roster (/api/management/blocks)', async () => {
    const res = await request('/management/blocks', { headers: adminHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.ok(Array.isArray(res.body.blocks));
    return `Configured blocks: ${res.body.blocks.length}`;
  });

  await runCheck('MANAGEMENT', 'Room Allocation & Capacity Inventory (/api/management/rooms)', async () => {
    const res = await request('/management/rooms', { headers: adminHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.ok(Array.isArray(res.body.rooms));
    return `Rooms monitored: ${res.body.rooms.length}`;
  });

  await runCheck('MANAGEMENT', 'Mess Management: Attendance Marking Roster', async () => {
    const res = await request('/management/mess/attendance-marking?limit=10', { headers: adminHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.ok(res.body.summary);
    return `Total students: ${res.body.summary.totalStudents}, Page sample: ${res.body.students.length}`;
  });

  await runCheck('MANAGEMENT', 'Mess Management: Indent Plan & Forecast', async () => {
    const res = await request('/management/mess/indent-plan', { headers: adminHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Plan verified for date: ${res.body.date || 'today'}`;
  });

  await runCheck('MANAGEMENT', 'Outing Approvals Roster (/api/management/outings)', async () => {
    const res = await request('/management/outings', { headers: adminHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Requests: ${Array.isArray(res.body.requests) ? res.body.requests.length : 0}`;
  });

  await runCheck('MANAGEMENT', 'Outing Statistics & KPIs (/api/management/outings/stats)', async () => {
    const res = await request('/management/outings/stats', { headers: adminHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Active inside: ${res.body.stats?.insideCount || 0}, Out: ${res.body.stats?.currentlyOutCount || 0}`;
  });

  await runCheck('MANAGEMENT', 'Leaves & Suspensions Oversight (/api/management/leaves)', async () => {
    const res = await request('/management/leaves', { headers: adminHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Applications listed: ${Array.isArray(res.body.leaves) ? res.body.leaves.length : 0}`;
  });

  await runCheck('MANAGEMENT', 'Fee Management KPI Stats (/api/management/fee-management/kpi-stats)', async () => {
    const res = await request('/management/fee-management/kpi-stats', { headers: adminHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `KPI loaded: Total collections & dues reconciled`;
  });

  await runCheck('MANAGEMENT', 'Fee Collection: Student Financial Ledger (/api/management/fee-collection/students)', async () => {
    const res = await request('/management/fee-collection/students?limit=5', { headers: adminHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Ledger sample size: ${res.body.students?.length || 0} students`;
  });

  await runCheck('MANAGEMENT', 'Guest Billing & Invoicing (/api/management/guest-billing/guests)', async () => {
    const res = await request('/management/guest-billing/guests', { headers: adminHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Registered guests: ${Array.isArray(res.body.guests) ? res.body.guests.length : 0}`;
  });

  await runCheck('MANAGEMENT', 'Outing Log History (/api/management/outing-log-history)', async () => {
    const res = await request('/management/outing-log-history?limit=10', { headers: adminHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Log events: ${Array.isArray(res.body.logs) ? res.body.logs.length : 0}`;
  });

  await runCheck('MANAGEMENT', 'User Management Summary (/api/management/users/summary)', async () => {
    const res = await request('/management/users/summary', { headers: adminHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Total users: ${res.body.summary?.totalUsers || 0}, Active: ${res.body.summary?.activeUsers || 0}`;
  });

  await runCheck('MANAGEMENT', 'User Management Roles (/api/management/users/roles)', async () => {
    const res = await request('/management/users/roles', { headers: adminHeaders });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    return `Supported roles: ${res.body.roles?.length || 0}`;
  });

  // -------------------------------------------------------------
  // 5. SUMMARY CALCULATION
  // -------------------------------------------------------------
  const avgLatency = report.latencies.length > 0 
    ? Math.round(report.latencies.reduce((a, b) => a + b, 0) / report.latencies.length) 
    : 0;
  const maxLatency = Math.max(...(report.latencies.length > 0 ? report.latencies : [0]));
  const minLatency = Math.min(...(report.latencies.length > 0 ? report.latencies : [0]));

  report.metrics = {
    avgLatencyMs: avgLatency,
    maxLatencyMs: maxLatency,
    minLatencyMs: minLatency,
    passRatePercent: Math.round((report.passed / report.total) * 100),
  };

  console.log('\n================================================================');
  console.log('                      SMOKE TEST SUMMARY                       ');
  console.log('================================================================');
  console.log(`Total Checks:      ${report.total}`);
  console.log(`Passed:            ${report.passed} ✅`);
  console.log(`Failed:            ${report.failed} ${report.failed > 0 ? '❌' : ''}`);
  console.log(`Pass Rate:         ${report.metrics.passRatePercent}%`);
  console.log(`Average Latency:   ${avgLatency} ms`);
  console.log(`Min Latency:       ${minLatency} ms`);
  console.log(`Peak Latency:      ${maxLatency} ms`);
  console.log('================================================================\n');

  // Save report to disk as JSON
  const fs = require('fs');
  const path = require('path');
  const reportPath = path.join(__dirname, 'smoke-test-results.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

  if (report.failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runSmokeTests().catch((err) => {
  console.error('Fatal Smoke Test Error:', err);
  process.exit(1);
});
