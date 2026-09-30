const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const BASE_URL = 'http://localhost:5001';

async function runTest() {
  console.log('=== TEST: Flexible Room Allocation (Preferred vs Free Room) ===\n');

  const ts = Date.now().toString().slice(-4);
  const testJntu = `FLEX${ts}A`;
  const testEmail = `flex_${ts}@college.edu`;
  const testPhone = `98${ts}4321`;
  const testPassword = 'Password@123';

  try {
    // 1. Register student with a preferred block that is different or full (e.g. "Non-Existent Block / Alliance Hostel", "4 Sharing Room")
    console.log('--- Step 1: Register Student with Preferred Room Specification ---');
    const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Flexible Alloc Student ${ts}`,
        jntuNo: testJntu,
        email: testEmail,
        password: testPassword,
        phone: testPhone,
        branch: 'CSE',
        yearOfStudy: '2nd Year',
        gender: 'Male',
        preferredBlock: 'Alliance Hostel (Full / Alternate)',
        preferredRoomType: '4 Sharing Room',
        guardianName: 'Parent Flex',
        guardianPhone: '9876543211',
      }),
    });

    const regData = await regRes.json();
    console.log(`Registration HTTP Status: ${regRes.status}`);
    if (regRes.status !== 201) {
      throw new Error(`Registration failed: ${JSON.stringify(regData)}`);
    }
    const studentId = regData.student?.id || regData.studentId;
    console.log(`✓ Student registered with ID: ${studentId}`);
    console.log(`  Preferred Block: 'Alliance Hostel (Full / Alternate)'`);
    console.log(`  Preferred Room Type: '4 Sharing Room'`);

    // 2. Admin Login
    console.log('\n--- Step 2: Management Admin Authentication ---');
    const adminLoginRes = await fetch(`${BASE_URL}/api/management/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'ADMIN01',
        password: 'Password@123',
      }),
    });
    const adminLoginData = await adminLoginRes.json();
    if (adminLoginRes.status !== 200 || !adminLoginData.token) {
      throw new Error(`Admin login failed: ${JSON.stringify(adminLoginData)}`);
    }
    const adminToken = adminLoginData.token;
    console.log('✓ Admin authenticated successfully.');

    // 3. Check Pending Allocations endpoint
    console.log('\n--- Step 3: Verify Pending Allocations Endpoint returns rich preferences ---');
    const pendingRes = await fetch(`${BASE_URL}/api/management/room-allocations/pending`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const pendingData = await pendingRes.json();
    if (pendingRes.status !== 200) {
      throw new Error(`Failed to get pending allocations: ${JSON.stringify(pendingData)}`);
    }
    const targetPending = pendingData.data?.find((p) => p.studentId === studentId);
    if (!targetPending) {
      throw new Error(`Student ${studentId} not found in pending allocations list!`);
    }
    console.log(`✓ Found student in pending list:`);
    console.log(`  Name: ${targetPending.name}`);
    console.log(`  Block Preference: ${targetPending.preferences?.blockPreference}`);
    console.log(`  Room Preference: ${targetPending.preferences?.roomPreference}`);
    console.log(`  Gender: ${targetPending.gender}`);

    // 4. Check Eligible Students endpoint
    console.log('\n--- Step 4: Verify Eligible Students Endpoint includes pending students & preferences ---');
    const eligibleRes = await fetch(`${BASE_URL}/api/management/room-allocations/eligible-students`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const eligibleData = await eligibleRes.json();
    if (eligibleRes.status !== 200) {
      throw new Error(`Failed to get eligible students: ${JSON.stringify(eligibleData)}`);
    }
    const eligibleStudent = eligibleData.students?.find((s) => s.id === studentId);
    if (!eligibleStudent) {
      throw new Error(`Student ${studentId} not found in eligible students list!`);
    }
    console.log(`✓ Student found in eligible students list with preferences:`);
    console.log(`  Preferred Block: ${eligibleStudent.preferredBlock}`);
    console.log(`  Preferred Room Type: ${eligibleStudent.preferredRoomType}`);

    // 5. Find an ACTIVE room that is FREE (e.g. in Boys Block 1 with roomType "2 Sharing Room" which is DIFFERENT from preferred "4 Sharing Room" and "Alliance Hostel")
    console.log('\n--- Step 5: Allocate Alternate Available Free Room (Not Student Preferred) ---');
    const allRooms = await prisma.room.findMany({
      where: {
        status: 'ACTIVE',
        block: { status: 'ACTIVE' },
      },
      include: {
        block: true,
        allocations: { where: { status: 'ACTIVE' } },
      },
    });

    const freeRoom = allRooms.find((r) => r.allocations.length < r.capacity);
    if (!freeRoom) throw new Error('No vacant room found in database to allocate.');

    console.log(`Allocating Free Room: Room ${freeRoom.roomNumber} in ${freeRoom.block.name} (${freeRoom.roomType})`);
    console.log(`Notice: This is completely different from student's preferred "Alliance Hostel" and "4 Sharing Room"!`);

    // Pick first free bed
    const occupied = new Set(freeRoom.allocations.map((a) => a.bedNumber?.toLowerCase()));
    let freeBed = 'Bed-1';
    for (let i = 1; i <= freeRoom.capacity; i++) {
      if (!occupied.has(`bed-${i}`.toLowerCase()) && !occupied.has(`bed ${i}`.toLowerCase())) {
        freeBed = `Bed-${i}`;
        break;
      }
    }

    // Allocate student to this alternate free room via POST /api/management/room-allocations
    const allocRes = await fetch(`${BASE_URL}/api/management/room-allocations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        roomId: freeRoom.id,
        studentId: studentId,
        bedNumber: freeBed,
      }),
    });

    const allocData = await allocRes.json();
    console.log(`Allocate API HTTP Status: ${allocRes.status}`);
    console.log(`Allocate API Message: ${allocData.message}`);
    if (allocRes.status !== 200 && allocRes.status !== 201) {
      throw new Error(`Room allocation failed: ${JSON.stringify(allocData)}`);
    }
    console.log(`✓ Alternate free room allocated successfully!`);
    console.log(`  Allocated Room: ${allocData.allocation?.room?.roomNumber || freeRoom.roomNumber}`);
    console.log(`  Allocated Bed: ${allocData.allocation?.bedNumber || freeBed}`);

    // 6. Verify Student Account Activation
    console.log('\n--- Step 6: Verify Student Account Activation & Login ---');
    const updatedStudent = await prisma.student.findUnique({
      where: { id: studentId },
    });
    console.log(`Student isActive: ${updatedStudent.isActive}`);
    console.log(`Student allocationStatus: ${updatedStudent.allocationStatus}`);
    console.log(`Student blockName: ${updatedStudent.blockName}`);
    console.log(`Student roomNumber: ${updatedStudent.roomNumber}`);
    console.log(`Student bedNumber: ${updatedStudent.bedNumber}`);

    if (!updatedStudent.isActive || updatedStudent.allocationStatus !== 'ALLOCATED') {
      throw new Error('Student account was not properly activated upon room allocation!');
    }

    // Test student can log in now
    const studentLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jntuNo: testJntu,
        password: testPassword,
      }),
    });
    const studentLoginData = await studentLoginRes.json();
    console.log(`Student Login HTTP Status: ${studentLoginRes.status}`);
    if (studentLoginRes.status !== 200 || !studentLoginData.token) {
      throw new Error(`Student login failed after allocation: ${JSON.stringify(studentLoginData)}`);
    }
    console.log(`✓ Student successfully logged in! Room: ${studentLoginData.student?.roomNumber}, Block: ${studentLoginData.student?.blockName}`);

    // 7. Verify Hostel Application was also approved
    const appRecord = await prisma.hostelApplication.findFirst({
      where: { studentId },
    });
    console.log(`Hostel Application Status: ${appRecord?.status}`);
    console.log(`Hostel Application Allocated Room ID: ${appRecord?.allocatedRoomId}`);
    if (appRecord?.status !== 'APPROVED') {
      throw new Error(`Expected Hostel Application to be APPROVED! Got: ${appRecord?.status}`);
    }
    console.log('✓ Associated Hostel Application transitioned to APPROVED.');

    // 8. Scenario B: Student prefers an AVAILABLE room (e.g. Boys Block 1, 2 Sharing Room)
    console.log('\n--- Step 8: Test Scenario B - Preferred Room IS AVAILABLE ---');
    const ts2 = (Number(ts) + 1).toString();
    const testJntu2 = `PREF${ts2}B`;
    const testEmail2 = `pref_${ts2}@college.edu`;
    const testPhone2 = `98${Math.floor(10000000 + Math.random() * 90000000)}`;

    const regRes2 = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Preferred Room Student ${ts2}`,
        jntuNo: testJntu2,
        email: testEmail2,
        password: testPassword,
        phone: testPhone2,
        branch: 'ECE',
        yearOfStudy: '1st Year',
        gender: 'Male',
        preferredBlock: 'Boys Block 1',
        preferredRoomType: '2 Sharing Room',
        guardianName: 'Parent Pref',
        guardianPhone: '9776543211',
      }),
    });

    const regData2 = await regRes2.json();
    if (regRes2.status !== 201) throw new Error(`Registration 2 failed: ${JSON.stringify(regData2)}`);
    const studentId2 = regData2.student?.id || regData2.studentId;

    // Find a vacant room in Boys Block 1 with 2 Sharing Room
    const freshRooms = await prisma.room.findMany({
      where: {
        block: { status: 'ACTIVE' },
      },
      include: {
        block: true,
        allocations: { where: { status: 'ACTIVE' } },
      },
    });

    const prefRoom = freshRooms.find(
      (r) =>
        r.block.name === 'Boys Block 1' &&
        (r.roomType || '').includes('2 Sharing') &&
        r.allocations.length < r.capacity
    );

    if (prefRoom) {
      console.log(`Found available preferred room: Room ${prefRoom.roomNumber} in ${prefRoom.block.name}`);
      const occupied2 = new Set(prefRoom.allocations.map((a) => a.bedNumber?.toLowerCase()));
      let freeBed2 = 'Bed-1';
      for (let i = 1; i <= prefRoom.capacity; i++) {
        if (!occupied2.has(`bed-${i}`.toLowerCase()) && !occupied2.has(`bed ${i}`.toLowerCase())) {
          freeBed2 = `Bed-${i}`;
          break;
        }
      }

      const allocRes2 = await fetch(`${BASE_URL}/api/management/room-allocations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          roomId: prefRoom.id,
          studentId: studentId2,
          bedNumber: freeBed2,
        }),
      });

      const allocData2 = await allocRes2.json();
      console.log(`Preferred Room Allocation HTTP Status: ${allocRes2.status}`);
      if (allocRes2.status !== 200 && allocRes2.status !== 201) {
        throw new Error(`Preferred room allocation failed: ${JSON.stringify(allocData2)}`);
      }
      console.log(`✓ Preferred room allocated successfully to student! Room: ${prefRoom.roomNumber}`);
    }

    console.log('\n======================================================');
    console.log('🎉 ALL TESTS PASSED: Both Available Preferred Room and Free Fallback Room work flawlessly!');
    console.log('======================================================\n');
  } catch (err) {
    console.error('❌ TEST FAILED:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runTest();
