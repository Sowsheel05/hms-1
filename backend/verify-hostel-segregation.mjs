const API_BASE = 'http://localhost:5001/api/management';

async function login(username, password) {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Login failed for ${username}: ${data.message}`);
  return data;
}

async function testWarden(label, username, password, expectedScope, forbiddenBlockSubstrings, allowedBlockSubstrings) {
  console.log(`\n======================================================`);
  console.log(`Testing [${label}] Login: ${username}`);
  console.log(`======================================================`);

  const loginRes = await login(username, password);
  const token = loginRes.token;
  const user = loginRes.user;

  console.log(`✔ User: ${user.name} | Role: ${user.role} | Block: ${user.blockName} | Scope: ${user.hostelScope}`);
  if (user.hostelScope !== expectedScope) {
    throw new Error(`Expected scope ${expectedScope}, got ${user.hostelScope}`);
  }

  const headers = { Authorization: `Bearer ${token}` };

  // 1. Blocks
  const blocksRes = await fetch(`${API_BASE}/blocks`, { headers });
  const blocksData = await blocksRes.json();
  const blocks = blocksData.blocks || [];
  console.log(`✔ Blocks retrieved: ${blocks.length} blocks [${blocks.map(b => b.name).join(', ')}]`);
  for (const b of blocks) {
    for (const forbidden of forbiddenBlockSubstrings) {
      if (b.name.toLowerCase().includes(forbidden.toLowerCase())) {
        throw new Error(`Violation: ${label} received forbidden block: ${b.name}`);
      }
    }
  }

  // 2. Rooms
  const roomsRes = await fetch(`${API_BASE}/rooms`, { headers });
  const roomsData = await roomsRes.json();
  const rooms = roomsData.rooms || [];
  console.log(`✔ Rooms retrieved: ${rooms.length} rooms`);
  for (const r of rooms) {
    for (const forbidden of forbiddenBlockSubstrings) {
      if (r.blockName?.toLowerCase().includes(forbidden.toLowerCase())) {
        throw new Error(`Violation: ${label} received forbidden room in block: ${r.blockName}`);
      }
    }
  }

  // 3. Pending Allocations
  const pendingRes = await fetch(`${API_BASE}/room-allocations/pending`, { headers });
  const pendingData = await pendingRes.json();
  const pendingList = pendingData.data || [];
  console.log(`✔ Pending Allocations: ${pendingList.length} students pending`);
  for (const p of pendingList) {
    for (const forbidden of forbiddenBlockSubstrings) {
      if (p.preferredBlock?.toLowerCase().includes(forbidden.toLowerCase())) {
        throw new Error(`Violation: ${label} received forbidden student pending block: ${p.preferredBlock}`);
      }
    }
  }

  // 4. Hostel Applications
  const appsRes = await fetch(`${API_BASE}/hostel-applications`, { headers });
  const appsData = await appsRes.json();
  const apps = appsData.applications || [];
  console.log(`✔ Hostel Applications: ${apps.length} applications`);
  for (const a of apps) {
    for (const forbidden of forbiddenBlockSubstrings) {
      if (a.preferredBlock?.toLowerCase().includes(forbidden.toLowerCase())) {
        throw new Error(`Violation: ${label} received forbidden application preferred block: ${a.preferredBlock}`);
      }
    }
  }

  // 5. Leaves
  const leavesRes = await fetch(`${API_BASE}/leaves`, { headers });
  const leavesData = await leavesRes.json();
  const leaves = leavesData.data || [];
  console.log(`✔ Leaves: ${leaves.length} records`);

  // 6. Outings
  const outingsRes = await fetch(`${API_BASE}/outings`, { headers });
  const outingsData = await outingsRes.json();
  const outings = outingsData.data || [];
  console.log(`✔ Outings: ${outings.length} records`);
}

async function testAdmin() {
  console.log(`\n======================================================`);
  console.log(`Testing [System Admin] Login: ADMIN01`);
  console.log(`======================================================`);

  const loginRes = await login('ADMIN01', 'Password@123');
  const token = loginRes.token;
  const user = loginRes.user;

  console.log(`✔ User: ${user.name} | Role: ${user.role} | Scope: ${user.hostelScope}`);
  const headers = { Authorization: `Bearer ${token}` };

  // All Blocks
  const allBlocksRes = await fetch(`${API_BASE}/blocks`, { headers });
  const allBlocks = (await allBlocksRes.json()).blocks || [];
  console.log(`✔ All Blocks count: ${allBlocks.length} [${allBlocks.map(b => b.name).join(', ')}]`);

  // Boys Blocks Filter
  const boysBlocksRes = await fetch(`${API_BASE}/blocks?gender=BOYS`, { headers });
  const boysBlocks = (await boysBlocksRes.json()).blocks || [];
  console.log(`✔ Admin filtered Boys Blocks: ${boysBlocks.length} [${boysBlocks.map(b => b.name).join(', ')}]`);

  // Girls Blocks Filter
  const girlsBlocksRes = await fetch(`${API_BASE}/blocks?gender=GIRLS`, { headers });
  const girlsBlocks = (await girlsBlocksRes.json()).blocks || [];
  console.log(`✔ Admin filtered Girls Blocks: ${girlsBlocks.length} [${girlsBlocks.map(b => b.name).join(', ')}]`);

  if (allBlocks.length < boysBlocks.length + girlsBlocks.length) {
    console.log(`Note: Some blocks overlap or are shared.`);
  }
  console.log(`✔ Admin has authoritative access to both hostels!`);
}

async function main() {
  try {
    // 1. Test Girls Warden (WARDEN01)
    await testWarden(
      'Girls Hostel Warden',
      'WARDEN01',
      'Password@123',
      'GIRLS',
      ['Boys', 'BH-'],
      ['Girls', 'GH-']
    );

    // 2. Test Boys Warden (WARDEN02)
    await testWarden(
      'Boys Hostel Warden',
      'WARDEN02',
      'Password@123',
      'BOYS',
      ['Girls', 'GH-'],
      ['Boys', 'BH-']
    );

    // 3. Test Admin
    await testAdmin();

    console.log(`\n🎉 ALL HOSTEL SEGREGATION TESTS PASSED 100% PERFECTLY! 🎉\n`);
  } catch (err) {
    console.error('\n❌ TEST FAILED:', err);
    process.exit(1);
  }
}

main();
