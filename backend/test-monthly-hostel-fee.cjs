const assert = require('assert');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const API_BASE = 'http://localhost:5001/api';

async function runTests() {
  console.log('=== Running Targeted Monthly Hostel Fee (₹6,000) Test Suite ===\n');

  // 1. Admin login
  const loginRes = await fetch(`${API_BASE}/management/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'ADMIN01',
      password: 'Password@123',
    }),
  });
  assert.strictEqual(loginRes.status, 200, 'Admin login must succeed');
  const { token } = await loginRes.json();
  assert(token, 'Must return JWT token');
  console.log('[PASS] 1. Management admin authenticated');

  // 2. Verify active fee structures - only Monthly Hostel Fee (₹6,000) is active
  const structRes = await fetch(`${API_BASE}/management/fee-management/fee-structures`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.strictEqual(structRes.status, 200);
  const structData = await structRes.json();
  const activeStructs = structData.feeStructures.filter(s => s.status === 'ACTIVE');
  assert(activeStructs.some(s => s.name === 'Monthly Hostel Fee' && Number(s.amount) === 6000), 'Must have active Monthly Hostel Fee of ₹6,000');
  // Verify unnecessary fees (85k, 45k, etc) are not active
  assert(!activeStructs.some(s => s.name === 'Annual College Tuition Fee'), 'Annual College Tuition Fee must not be active');
  assert(!activeStructs.some(s => s.name === 'Special Institutional & Lab Amenities Fee'), 'Special Fee must not be active');
  console.log(`[PASS] 2. Verified active fee structures: ${activeStructs.map(s => `${s.name} (₹${s.amount})`).join(', ')}`);

  // 3. Verify students in hostel have ₹6,000 due
  const studentsRes = await fetch(`${API_BASE}/management/fee-collection/students?limit=100`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.strictEqual(studentsRes.status, 200);
  const studentsData = await studentsRes.json();
  assert(studentsData.students.length > 0, 'Must have students');

  const hostelStudents = studentsData.students.filter(s => s.items && s.items.length > 0);
  assert(hostelStudents.length >= 80, `Expected at least 80 hostel students with fees, got ${hostelStudents.length}`);
  
  for (const s of hostelStudents) {
    const monthlyItems = s.items.filter(item => item.feeType.includes('Monthly Hostel Fee'));
    assert(monthlyItems.length >= 1, `Hostel student ${s.student.name} must have Monthly Hostel Fee item`);
    assert.strictEqual(Number(monthlyItems[0].totalFee), 6000, `Monthly fee must be exactly 6000 for ${s.student.name}`);
  }
  console.log(`[PASS] 3. Verified ${hostelStudents.length} hostel residents each have ₹6,000 monthly fee assigned`);

  // 4. Test idempotency of charge-monthly-fees endpoint
  const chargeRes = await fetch(`${API_BASE}/management/fee-collection/charge-monthly-fees`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
  assert.strictEqual(chargeRes.status, 200);
  const chargeData = await chargeRes.json();
  assert.strictEqual(chargeData.success, true);
  assert.strictEqual(chargeData.billedCount, 0, 'Should not double-bill already charged students in same month');
  assert(chargeData.alreadyBilledCount >= 80, 'Must recognize existing billed students');
  console.log(`[PASS] 4. charge-monthly-fees is idempotent: ${chargeData.message}`);

  // 5. Verify non-hostel students have ₹0 dues
  const nonHostelStudents = await prisma.student.findMany({
    where: {
      role: 'STUDENT',
      allocationStatus: { not: 'ALLOCATED' },
      roomAllocations: { none: { status: 'ACTIVE' } },
    },
    include: { feeItems: true },
  });
  for (const s of nonHostelStudents) {
    const hostelFeeItems = s.feeItems.filter(item => item.module === 'HOSTEL');
    assert.strictEqual(hostelFeeItems.length, 0, `Non-hostel student ${s.name} must have 0 hostel fee items`);
  }
  console.log(`[PASS] 5. Verified ${nonHostelStudents.length} non-hostel students have zero hostel fee dues`);

  console.log('\n==================================================================');
  console.log('  ALL TARGETED MONTHLY HOSTEL FEE TESTS PASSED (5/5)');
  console.log('==================================================================\n');
}

runTests()
  .catch((e) => {
    console.error('Test failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
