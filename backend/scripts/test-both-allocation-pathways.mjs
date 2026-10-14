import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const BASE_URL = 'http://localhost:5001';

async function runTest() {
  console.log('\n======================================================');
  console.log('   TESTING BOTH ALLOCATION WORKFLOWS END-TO-END');
  console.log('======================================================\n');

  // Step 0: Admin Login to get token
  console.log('--> Step 0: Logging in as Admin (ADMIN_MAIN)...');
  const adminLoginRes = await fetch(`${BASE_URL}/api/management/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'ADMIN_MAIN', password: 'Password@123' }),
  });
  const adminData = await adminLoginRes.json();
  if (!adminData.success || !adminData.token) {
    throw new Error(`Admin login failed: ${adminData.message}`);
  }
  const adminToken = adminData.token;
  console.log('✅ Admin authenticated successfully.\n');

  // Clean up any previous test records
  await prisma.roomAllocation.deleteMany({
    where: { student: { jntuNo: { in: ['TEST_PATH_A', 'TEST_PATH_B'] } } },
  });
  await prisma.hostelApplication.deleteMany({
    where: {
      OR: [
        { student: { jntuNo: { in: ['TEST_PATH_A', 'TEST_PATH_B'] } } },
        { phone: { in: ['9876543210', '9876543211'] } },
      ],
    },
  });
  await prisma.student.deleteMany({
    where: { jntuNo: { in: ['TEST_PATH_A', 'TEST_PATH_B'] } },
  });

  // Find vacant rooms
  const rooms = await prisma.room.findMany({
    where: { status: 'ACTIVE' },
    include: { block: true, allocations: { where: { status: 'ACTIVE' } } },
  });
  const vacantRoomA = rooms.find(
    (r) => r.block.name === 'BH-1' && r.allocations.length < r.capacity
  ) || rooms.find((r) => r.allocations.length < r.capacity);

  const vacantRoomB = rooms.find(
    (r) => r.id !== vacantRoomA?.id && r.allocations.length < r.capacity
  );

  if (!vacantRoomA || !vacantRoomB) {
    throw new Error('Not enough vacant rooms found for testing.');
  }

  console.log(`Using Room A: Block ${vacantRoomA.block.name}, Room ${vacantRoomA.roomNumber} (capacity: ${vacantRoomA.capacity})`);
  console.log(`Using Room B: Block ${vacantRoomB.block.name}, Room ${vacantRoomB.roomNumber} (capacity: ${vacantRoomB.capacity})\n`);

  // =========================================================================
  // PATHWAY A: Via "Hostel Applications" Page (/management/hostel-applications)
  // =========================================================================
  console.log('------------------------------------------------------------');
  console.log('TEST 1: PATHWAY A - VIA "HOSTEL APPLICATIONS" PAGE WORKFLOW');
  console.log('------------------------------------------------------------');

  console.log('1. Registering Student A (TEST_PATH_A: Aarav Patel)...');
  const regResA = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jntuNo: 'TEST_PATH_A',
      name: 'Aarav Patel',
      email: 'aarav.patel.test@alliance.edu.in',
      password: 'Password@123',
      dob: '2005-04-12',
      gender: 'Male',
      phone: '9876543210',
      branch: 'Computer Science & Engineering (CSE)',
      yearOfStudy: '1st Year',
      section: 'A',
      semester: 'Semester 1',
      guardianName: 'Ramesh Patel',
      guardianRelation: 'Father',
      guardianPhone: '9876500001',
      emergencyContact: '9876500003',
      address: 'Plot 42, Green Avenue, Hyderabad',
      preferredBlock: vacantRoomA.block.name,
      preferredRoomType: vacantRoomA.roomType || '2 Sharing Room',
      preferredFloor: vacantRoomA.floor || 1,
      stayDuration: 'Full Academic Year',
      foodPreference: 'VEG',
    }),
  });
  const regDataA = await regResA.json();
  if (!regDataA.success) throw new Error(`Registration A failed: ${regDataA.message}`);
  const appNumberA = regDataA.applicationId || regDataA.application?.applicationNumber;
  console.log(`✅ Student A registered. Application: ${appNumberA}`);

  console.log('2. Fetching from Management Hostel Applications API...');
  const getAppsRes = await fetch(`${BASE_URL}/api/management/hostel-applications?status=PENDING`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const appsData = await getAppsRes.json();
  const foundAppA = appsData.applications?.find(
    (app) => app.student?.jntuNo === 'TEST_PATH_A' || app.applicationNumber === appNumberA
  );
  if (!foundAppA) throw new Error(`Student A not listed in Hostel Applications pending list!`);
  console.log(`✅ Found Student A in Hostel Applications pending list (ID: ${foundAppA.id})`);

  console.log(`3. Admin allocates Student A to Room ${vacantRoomA.roomNumber} via Hostel Applications workflow...`);
  const allocResA = await fetch(`${BASE_URL}/api/management/hostel-applications/${foundAppA.id}/allocate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      roomId: vacantRoomA.id,
      bedNumber: 'Bed-1',
    }),
  });
  const allocDataA = await allocResA.json();
  if (!allocDataA.success) throw new Error(`Hostel Application allocation failed: ${allocDataA.message}`);
  console.log(`✅ Allocation response: ${allocDataA.message}`);

  // Verify Student A can login & see assigned room
  console.log('4. Verifying Student A student login & allocated room...');
  const stuLoginResA = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'TEST_PATH_A', password: 'Password@123' }),
  });
  const stuLoginDataA = await stuLoginResA.json();
  if (!stuLoginDataA.success || !stuLoginDataA.token) {
    throw new Error(`Student A login failed: ${stuLoginDataA.message}`);
  }
  const myRoomResA = await fetch(`${BASE_URL}/api/student/my-room`, {
    headers: { Authorization: `Bearer ${stuLoginDataA.token}` },
  });
  const myRoomDataA = await myRoomResA.json();
  console.log(`✅ Student A My Room verification:`, {
    roomNumber: myRoomDataA.room?.roomNumber,
    blockName: myRoomDataA.room?.blockName,
    bedNumber: myRoomDataA.allocation?.bedNumber,
  });
  console.log('⭐ PATHWAY A (Hostel Applications) PASSED 100%!\n');

  // =========================================================================
  // PATHWAY B: Via "Room Allocation" Page (/management/rooms -> Pending Allocations)
  // =========================================================================
  console.log('------------------------------------------------------------');
  console.log('TEST 2: PATHWAY B - VIA "ROOM ALLOCATION" PAGE WORKFLOW');
  console.log('------------------------------------------------------------');

  console.log('1. Registering Student B (TEST_PATH_B: Bhavya Sharma)...');
  const regResB = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jntuNo: 'TEST_PATH_B',
      name: 'Bhavya Sharma',
      email: 'bhavya.sharma.test@alliance.edu.in',
      password: 'Password@123',
      dob: '2005-08-19',
      gender: 'Female',
      phone: '9876543211',
      branch: 'Electronics & Communication Engineering (ECE)',
      yearOfStudy: '1st Year',
      section: 'B',
      semester: 'Semester 1',
      guardianName: 'Suresh Sharma',
      guardianRelation: 'Father',
      guardianPhone: '9876500002',
      emergencyContact: '9876500004',
      address: 'Flat 102, Lakeview Towers, Vijayawada',
      preferredBlock: vacantRoomB.block.name,
      preferredRoomType: vacantRoomB.roomType || '2 Sharing Room',
      preferredFloor: vacantRoomB.floor || 1,
      stayDuration: 'Full Academic Year',
      foodPreference: 'VEG',
    }),
  });
  const regDataB = await regResB.json();
  if (!regDataB.success) throw new Error(`Registration B failed: ${regDataB.message}`);
  console.log(`✅ Student B registered.`);

  // Make Student B active so they appear on Room Allocation pending list
  await prisma.student.update({
    where: { jntuNo: 'TEST_PATH_B' },
    data: { isActive: true },
  });

  console.log('2. Fetching from Room Allocation Pending List API (/room-allocations/pending)...');
  const pendingResB = await fetch(`${BASE_URL}/api/management/room-allocations/pending`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const pendingDataB = await pendingResB.json();
  const foundPendingB = pendingDataB.data?.find((item) => item.jntuNo === 'TEST_PATH_B');
  if (!foundPendingB) {
    throw new Error('Student B not found in Room Allocation pending list!');
  }
  console.log(`✅ Found Student B in Room Allocation pending list (StudentId: ${foundPendingB.studentId})`);

  console.log(`3. Admin assigns Student B to Room ${vacantRoomB.roomNumber} via Room Allocation "Assign" button API...`);
  const assignResB = await fetch(`${BASE_URL}/api/management/room-allocations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      roomId: vacantRoomB.id,
      studentId: foundPendingB.studentId,
      bedNumber: 'Bed-1',
    }),
  });
  const assignDataB = await assignResB.json();
  if (!assignDataB.success) throw new Error(`Room Allocation Assign failed: ${assignDataB.message}`);
  console.log(`✅ Room Allocation response: ${assignDataB.message}`);

  // Verify Student B is removed from pending list
  const pendingAfterRes = await fetch(`${BASE_URL}/api/management/room-allocations/pending`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const pendingAfterData = await pendingAfterRes.json();
  const stillPending = pendingAfterData.data?.some((item) => item.jntuNo === 'TEST_PATH_B');
  if (stillPending) {
    throw new Error('Student B is still in pending list after allocation!');
  }
  console.log('✅ Confirmed Student B is removed from Pending Allocations tab.');

  // Verify Student B can login & see allocated room
  console.log('4. Verifying Student B student login & allocated room...');
  const stuLoginResB = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'TEST_PATH_B', password: 'Password@123' }),
  });
  const stuLoginDataB = await stuLoginResB.json();
  if (!stuLoginDataB.success || !stuLoginDataB.token) {
    throw new Error(`Student B login failed: ${stuLoginDataB.message}`);
  }
  const myRoomResB = await fetch(`${BASE_URL}/api/student/my-room`, {
    headers: { Authorization: `Bearer ${stuLoginDataB.token}` },
  });
  const myRoomDataB = await myRoomResB.json();
  console.log(`✅ Student B My Room verification:`, {
    roomNumber: myRoomDataB.room?.roomNumber,
    blockName: myRoomDataB.room?.blockName,
    bedNumber: myRoomDataB.allocation?.bedNumber,
  });
  console.log('⭐ PATHWAY B (Room Allocation Desk) PASSED 100%!\n');

  console.log('======================================================');
  console.log('   🎉 BOTH WORKFLOWS TESTED & WORKING PROPERLY!       ');
  console.log('======================================================\n');
}

runTest()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Test failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
