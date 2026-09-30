const { PrismaClient, Prisma } = require('@prisma/client');
const prisma = new PrismaClient();

async function run() {
  console.log('=== Setting Up 6,000 Monthly Hostel Fee & Cleaning Unnecessary Fees ===\n');

  // 1. Get current active academic year
  let currentYear = await prisma.academicYear.findFirst({
    where: { isCurrent: true },
  });
  if (!currentYear) {
    currentYear = await prisma.academicYear.findFirst({
      orderBy: { startDate: 'desc' },
    });
  }
  if (!currentYear) {
    throw new Error('No academic year found in database.');
  }
  console.log(`Current Academic Year: ${currentYear.name} (${currentYear.code})`);

  // 2. Remove all old fee items that are unnecessary
  const deletedItems = await prisma.feeItem.deleteMany({});
  console.log(`Deleted ${deletedItems.count} old unnecessary fee items.`);

  // 3. Inactivate or delete old unnecessary fee structures
  // Old structures: Annual College Tuition Fee, Special Institutional & Lab Amenities Fee, Annual Hostel Mess & Dining Charges, Hostel Accommodation & Room Rent
  const deletedOldStructures = await prisma.feeStructure.deleteMany({
    where: {
      name: {
        in: [
          'Annual College Tuition Fee',
          'Special Institutional & Lab Amenities Fee',
          'Annual Hostel Mess & Dining Charges',
          'Hostel Accommodation & Room Rent',
        ],
      },
    },
  });
  console.log(`Removed ${deletedOldStructures.count} old unnecessary fee structures.`);

  // 4. Create or update the active Monthly Hostel Fee structure (₹6,000)
  let monthlyStructure = await prisma.feeStructure.findFirst({
    where: {
      academicYearId: currentYear.id,
      name: 'Monthly Hostel Fee',
    },
  });

  if (!monthlyStructure) {
    monthlyStructure = await prisma.feeStructure.create({
      data: {
        academicYearId: currentYear.id,
        module: 'HOSTEL',
        category: 'REGULAR',
        feeKind: 'ROOM_RENT',
        name: 'Monthly Hostel Fee',
        amount: new Prisma.Decimal('6000.00'),
        status: 'ACTIVE',
        applicability: JSON.stringify({
          billingCycle: 'MONTHLY',
          chargeDay: 1,
          description: 'Charged by default at the 1st of every month for hostel residents',
        }),
      },
    });
    console.log(`Created Monthly Hostel Fee structure (₹6,000.00): ID ${monthlyStructure.id}`);
  } else {
    monthlyStructure = await prisma.feeStructure.update({
      where: { id: monthlyStructure.id },
      data: {
        amount: new Prisma.Decimal('6000.00'),
        status: 'ACTIVE',
        module: 'HOSTEL',
      },
    });
    console.log(`Updated Monthly Hostel Fee structure to ₹6,000.00: ID ${monthlyStructure.id}`);
  }

  // Also inactivate any other fee structures that are not Monthly Hostel Fee
  await prisma.feeStructure.updateMany({
    where: {
      id: { not: monthlyStructure.id },
      status: 'ACTIVE',
    },
    data: {
      status: 'INACTIVE',
    },
  });

  // 5. Find all students who are in the hostel
  // A student is in the hostel if allocationStatus === 'ALLOCATED' or has active roomAllocations
  const hostelStudents = await prisma.student.findMany({
    where: {
      role: 'STUDENT',
      isActive: true,
      OR: [
        { allocationStatus: 'ALLOCATED' },
        { roomAllocations: { some: { status: 'ACTIVE' } } },
      ],
    },
    select: {
      id: true,
      name: true,
      jntuNo: true,
      roomNumber: true,
      blockName: true,
    },
  });

  console.log(`\nFound ${hostelStudents.length} active students currently in hostel.`);

  // Determine current month label, e.g. "September 2026"
  const now = new Date();
  const monthName = now.toLocaleString('en-US', { month: 'long' });
  const yearNum = now.getFullYear();
  const feeLabel = `Monthly Hostel Fee - ${monthName} ${yearNum}`;

  let createdCount = 0;
  for (const st of hostelStudents) {
    await prisma.feeItem.create({
      data: {
        studentId: st.id,
        academicYearId: currentYear.id,
        feeStructureId: monthlyStructure.id,
        feeType: feeLabel,
        module: 'HOSTEL',
        totalFee: new Prisma.Decimal('6000.00'),
        paidAmount: new Prisma.Decimal('0.00'),
        concessionAmount: new Prisma.Decimal('0.00'),
        dueAmount: new Prisma.Decimal('6000.00'),
        excessPaid: new Prisma.Decimal('0.00'),
        refundedAmount: new Prisma.Decimal('0.00'),
        status: 'UNPAID',
        createdBy: 'MONTHLY_BILLING_SYSTEM',
        extraFeeDetails: JSON.stringify({
          billingMonth: `${monthName} ${yearNum}`,
          billingCycle: 'MONTHLY',
          chargedOnDay: 1,
        }),
      },
    });
    createdCount++;
  }

  console.log(`\n✓ Added ₹6,000 Monthly Hostel Fee due for all ${createdCount} students in hostel.`);

  // 6. Verify non-hostel students have ₹0 dues
  const nonHostelStudents = await prisma.student.findMany({
    where: {
      role: 'STUDENT',
      NOT: {
        OR: [
          { allocationStatus: 'ALLOCATED' },
          { roomAllocations: { some: { status: 'ACTIVE' } } },
        ],
      },
    },
    include: {
      feeItems: true,
    },
  });

  console.log(`Non-hostel students count: ${nonHostelStudents.length}`);
  const nonHostelWithDues = nonHostelStudents.filter(s => s.feeItems.length > 0);
  console.log(`Non-hostel students with fee items: ${nonHostelWithDues.length} (must be 0)`);

  // Summary aggregation
  const feeSummary = await prisma.feeItem.aggregate({
    _sum: { totalFee: true, dueAmount: true, paidAmount: true },
    _count: { id: true },
  });

  console.log('\n=== Authoritative Fee Summary ===');
  console.log(`Total Fee Items: ${feeSummary._count.id}`);
  console.log(`Total Fees Billed: ₹${Number(feeSummary._sum.totalFee).toLocaleString('en-IN')}`);
  console.log(`Total Fees Due: ₹${Number(feeSummary._sum.dueAmount).toLocaleString('en-IN')} (Expected: ${hostelStudents.length} * 6000 = ₹${(hostelStudents.length * 6000).toLocaleString('en-IN')})`);
}

run()
  .catch((e) => {
    console.error('Setup failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
