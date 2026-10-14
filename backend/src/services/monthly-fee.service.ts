import { Prisma } from '@prisma/client';
import { prisma } from './prisma.service';
import { auditService } from './audit.service';
import { complaintEventsService } from './events.service';

export interface MonthlyBillingResult {
  success: boolean;
  billingMonth: string;
  billedCount: number;
  alreadyBilledCount: number;
  totalBilledAmount: number;
  message: string;
}

export class MonthlyFeeService {
  public static readonly DEFAULT_MONTHLY_FEE = 6000.00;
  public static readonly FEE_STRUCTURE_NAME = 'Monthly Hostel Fee';

  /**
   * Resolves or ensures the active Monthly Hostel Fee structure (₹6,000)
   */
  public async getOrCreateMonthlyFeeStructure(academicYearId?: string) {
    let year = null;
    if (academicYearId) {
      year = await prisma.academicYear.findUnique({ where: { id: academicYearId } });
    }
    if (!year) {
      year = await prisma.academicYear.findFirst({ where: { isCurrent: true } });
    }
    if (!year) {
      year = await prisma.academicYear.findFirst({ orderBy: { startDate: 'desc' } });
    }
    if (!year) {
      throw new Error('No active academic year found in database.');
    }

    let structure = await prisma.feeStructure.findFirst({
      where: {
        academicYearId: year.id,
        name: MonthlyFeeService.FEE_STRUCTURE_NAME,
      },
    });

    if (!structure) {
      structure = await prisma.feeStructure.create({
        data: {
          academicYearId: year.id,
          module: 'HOSTEL',
          category: 'REGULAR',
          feeKind: 'ROOM_RENT',
          name: MonthlyFeeService.FEE_STRUCTURE_NAME,
          amount: new Prisma.Decimal(MonthlyFeeService.DEFAULT_MONTHLY_FEE.toFixed(2)),
          status: 'ACTIVE',
          applicability: JSON.stringify({
            billingCycle: 'MONTHLY',
            chargeDay: 1,
            description: 'Default ₹6,000 charged at the 1st of every month for hostel residents',
          }),
        },
      });
    } else if (Number(structure.amount) !== MonthlyFeeService.DEFAULT_MONTHLY_FEE || structure.status !== 'ACTIVE') {
      structure = await prisma.feeStructure.update({
        where: { id: structure.id },
        data: {
          amount: new Prisma.Decimal(MonthlyFeeService.DEFAULT_MONTHLY_FEE.toFixed(2)),
          status: 'ACTIVE',
        },
      });
    }

    return { structure, year };
  }

  /**
   * By default all students in the hostel are charged 6,000 at the 1st of the month.
   * Can be executed automatically on the 1st of the month or manually via management portal.
   */
  public async chargeMonthlyHostelFees(
    targetDate: Date = new Date(),
    actorId = 'SYSTEM',
    actorRole = 'SYSTEM'
  ): Promise<MonthlyBillingResult> {
    const { structure, year } = await this.getOrCreateMonthlyFeeStructure();

    const monthName = targetDate.toLocaleString('en-US', { month: 'long' });
    const yearNum = targetDate.getFullYear();
    const billingMonth = `${monthName} ${yearNum}`;
    const feeTypeLabel = `Monthly Hostel Fee - ${billingMonth}`;

    // Find all active students who are in the hostel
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
        email: true,
        roomNumber: true,
        blockName: true,
      },
    });

    let billedCount = 0;
    let alreadyBilledCount = 0;

    for (const student of hostelStudents) {
      // Check if student already has a fee item for this month
      const existing = await prisma.feeItem.findFirst({
        where: {
          studentId: student.id,
          academicYearId: year.id,
          feeStructureId: structure.id,
          OR: [
            { feeType: feeTypeLabel },
            { extraFeeDetails: { contains: billingMonth } },
          ],
        },
      });

      if (existing) {
        alreadyBilledCount++;
        continue;
      }

      await prisma.$transaction(async (tx) => {
        await tx.feeItem.create({
          data: {
            studentId: student.id,
            academicYearId: year.id,
            feeStructureId: structure.id,
            feeType: feeTypeLabel,
            module: 'HOSTEL',
            totalFee: new Prisma.Decimal(MonthlyFeeService.DEFAULT_MONTHLY_FEE.toFixed(2)),
            paidAmount: new Prisma.Decimal('0.00'),
            concessionAmount: new Prisma.Decimal('0.00'),
            dueAmount: new Prisma.Decimal(MonthlyFeeService.DEFAULT_MONTHLY_FEE.toFixed(2)),
            excessPaid: new Prisma.Decimal('0.00'),
            refundedAmount: new Prisma.Decimal('0.00'),
            status: 'UNPAID',
            createdBy: actorRole,
            extraFeeDetails: JSON.stringify({
              billingMonth,
              billingCycle: 'MONTHLY',
              chargedOnDay: 1,
              studentRoom: student.roomNumber,
              studentBlock: student.blockName,
            }),
          },
        });

        // Send student notification
        await tx.notification.create({
          data: {
            studentId: student.id,
            title: `Monthly Hostel Fee: ₹${MonthlyFeeService.DEFAULT_MONTHLY_FEE.toLocaleString('en-IN')}`,
            message: `Your monthly hostel fee of ₹${MonthlyFeeService.DEFAULT_MONTHLY_FEE.toLocaleString('en-IN')} for ${billingMonth} has been added to your dues. Please clear before the due date.`,
            type: 'INFO',
            category: 'FEE',
            priority: 'NORMAL',
            source: 'SYSTEM',
          },
        });
      });

      billedCount++;
    }

    if (billedCount > 0) {
      await auditService.recordLog({
        actorId,
        actorRole,
        action: 'CHARGE_MONTHLY_HOSTEL_FEE',
        actionType: 'FEE_ITEM',
        entity: 'FeeStructure',
        entityId: structure.id,
        metadata: {
          billingMonth,
          billedCount,
          alreadyBilledCount,
          totalAmount: billedCount * MonthlyFeeService.DEFAULT_MONTHLY_FEE,
        },
        description: `Billed ₹6,000 monthly hostel fee for ${billingMonth}: ${billedCount} students charged, ${alreadyBilledCount} already billed.`,
      });

      complaintEventsService.emitFeeEvent({
        type: 'FEE_ITEMS_SYNCED',
        academicYearId: year.id,
        createdCount: billedCount,
        timestamp: new Date().toISOString(),
      });
    }

    return {
      success: true,
      billingMonth,
      billedCount,
      alreadyBilledCount,
      totalBilledAmount: billedCount * MonthlyFeeService.DEFAULT_MONTHLY_FEE,
      message: `Monthly hostel fee billing for ${billingMonth} completed: ${billedCount} students billed, ${alreadyBilledCount} already up to date.`,
    };
  }

  /**
   * Ensures that a newly allocated student has the current month's ₹6,000 hostel fee item
   */
  public async ensureStudentCurrentMonthFee(studentId: string, tx?: Prisma.TransactionClient): Promise<boolean> {
    const client = tx || prisma;
    const { structure, year } = await this.getOrCreateMonthlyFeeStructure();

    const now = new Date();
    const monthName = now.toLocaleString('en-US', { month: 'long' });
    const yearNum = now.getFullYear();
    const billingMonth = `${monthName} ${yearNum}`;
    const feeTypeLabel = `Monthly Hostel Fee - ${billingMonth}`;

    const existing = await client.feeItem.findFirst({
      where: {
        studentId,
        academicYearId: year.id,
        feeStructureId: structure.id,
        OR: [
          { feeType: feeTypeLabel },
          { extraFeeDetails: { contains: billingMonth } },
        ],
      },
    });

    if (existing) {
      return false; // already billed
    }

    await client.feeItem.create({
      data: {
        studentId,
        academicYearId: year.id,
        feeStructureId: structure.id,
        feeType: feeTypeLabel,
        module: 'HOSTEL',
        totalFee: new Prisma.Decimal(MonthlyFeeService.DEFAULT_MONTHLY_FEE.toFixed(2)),
        paidAmount: new Prisma.Decimal('0.00'),
        concessionAmount: new Prisma.Decimal('0.00'),
        dueAmount: new Prisma.Decimal(MonthlyFeeService.DEFAULT_MONTHLY_FEE.toFixed(2)),
        excessPaid: new Prisma.Decimal('0.00'),
        refundedAmount: new Prisma.Decimal('0.00'),
        status: 'UNPAID',
        createdBy: 'ROOM_ALLOCATION_FLOW',
        extraFeeDetails: JSON.stringify({
          billingMonth,
          billingCycle: 'MONTHLY',
          chargedOnDay: 1,
        }),
      },
    });

    return true;
  }

  /**
   * Send 25th-of-month fee due reminders to active hostel residents with outstanding balances.
   * Target billing month is current month + 1 (e.g. 25 Dec 2026 -> January 2027).
   * Prevents duplicate reminders for the same Student + Billing Month.
   */
  public async send25thReminders(targetDate?: Date): Promise<{
    success: boolean;
    billingPeriod: string;
    sentCount: number;
    skippedAlreadySent: number;
    skippedAlreadyPaid: number;
  }> {
    const currentDate = targetDate ? new Date(targetDate) : new Date();
    const nextBillingDate = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1);
    const billingMonthName = nextBillingDate.toLocaleString('en-US', { month: 'long' });
    const billingYear = nextBillingDate.getFullYear();
    const billingPeriod = `${billingMonthName} ${billingYear}`;

    console.log(`[MonthlyFeeScheduler] Evaluating 25th-of-month reminders for upcoming billing period: ${billingPeriod}...`);

    try {
      const year = await prisma.academicYear.findFirst({ where: { isCurrent: true } })
        || await prisma.academicYear.findFirst({ orderBy: { startDate: 'desc' } });
      if (!year) {
        return { success: false, billingPeriod, sentCount: 0, skippedAlreadySent: 0, skippedAlreadyPaid: 0 };
      }

      // Find active hostel students
      const hostelStudents = await prisma.student.findMany({
        where: {
          role: 'STUDENT',
          isActive: true,
          OR: [
            { allocationStatus: 'ALLOCATED' },
            { roomAllocations: { some: { status: 'ACTIVE' } } },
          ],
        },
        include: {
          feeItems: {
            where: { academicYearId: year.id },
          },
        },
      });

      let sentCount = 0;
      let skippedAlreadySent = 0;
      let skippedAlreadyPaid = 0;

      for (const student of hostelStudents) {
        // Check if upcoming month's fee is already completely paid (or student has 0 due)
        const upcomingMonthFeeItem = student.feeItems.find(
          (i) => i.feeType.includes(billingPeriod) || (i.extraFeeDetails && i.extraFeeDetails.includes(billingPeriod))
        );

        if (upcomingMonthFeeItem && Number(upcomingMonthFeeItem.dueAmount) <= 0) {
          skippedAlreadyPaid++;
          continue;
        }

        // Check if total outstanding dues are 0
        const totalDue = student.feeItems.reduce((acc, it) => acc + Number(it.dueAmount), 0);
        if (student.feeItems.length > 0 && totalDue <= 0 && !upcomingMonthFeeItem) {
          skippedAlreadyPaid++;
          continue;
        }

        // Deduplication: Do NOT show a duplicate reminder for the same Student + Billing Month
        const alreadySent = await prisma.notification.findFirst({
          where: {
            studentId: student.id,
            title: 'Upcoming Hostel Fee Reminder',
            message: { contains: billingPeriod },
          },
        });

        if (alreadySent) {
          skippedAlreadySent++;
          continue;
        }

        // Create standard upcoming fee reminder notification
        await prisma.notification.create({
          data: {
            studentId: student.id,
            title: 'Upcoming Hostel Fee Reminder',
            message: `Your hostel fee for ${billingPeriod} is due. Please contact the Fee Administrator to complete your payment.`,
            type: 'WARNING',
            category: 'FEE',
            priority: 'HIGH',
            source: 'AUTOMATED',
            entityId: billingPeriod,
          },
        });
        sentCount++;
      }

      console.log(
        `[MonthlyFeeScheduler] Reminders for ${billingPeriod}: ${sentCount} sent, ${skippedAlreadySent} skipped (already notified), ${skippedAlreadyPaid} skipped (already paid).`
      );

      return {
        success: true,
        billingPeriod,
        sentCount,
        skippedAlreadySent,
        skippedAlreadyPaid,
      };
    } catch (err: any) {
      console.warn('[MonthlyFeeScheduler] 25th reminder error:', err?.message || err);
      return { success: false, billingPeriod, sentCount: 0, skippedAlreadySent: 0, skippedAlreadyPaid: 0 };
    }
  }

  /**
   * Background scheduler to run checks and bill on the 1st of every month
   * AND send fee due reminders on the 25th of every month.
   */
  public startMonthlyFeeScheduler(): NodeJS.Timeout {
    console.log('[MonthlyFeeScheduler] Initializing monthly hostel billing engine (₹6,000 default at the 1st of every month)...');

    // Run an initial check for current month on startup
    this.chargeMonthlyHostelFees().catch((err) => {
      console.warn('[MonthlyFeeScheduler] Initial monthly fee check error:', err?.message || err);
    });

    // Run hourly check:
    //  - If 1st of month → charge monthly hostel fees
    //  - If 25th of month → send fee due reminders for next month's fee
    const interval = setInterval(() => {
      const now = new Date();
      if (now.getDate() === 1) {
        this.chargeMonthlyHostelFees().catch((err) => {
          console.warn('[MonthlyFeeScheduler] Automated 1st-of-month billing check error:', err?.message || err);
        });
      }
      if (now.getDate() === 25) {
        this.send25thReminders().catch((err) => {
          console.warn('[MonthlyFeeScheduler] 25th reminder error:', err?.message || err);
        });
      }
    }, 60 * 60 * 1000); // every 1 hour

    return interval;
  }

}

export const monthlyFeeService = new MonthlyFeeService();
