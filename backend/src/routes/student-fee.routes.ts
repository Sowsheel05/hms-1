import { Router, Response } from 'express';
import { prisma } from '../services/prisma.service';
import { authenticateStudent, AuthenticatedRequest } from '../middleware/auth.middleware';

const router = Router();

/**
 * GET /api/student/my-fees
 * Returns the authenticated student's fee summary, fee items, payment history, and active reminders.
 */
router.get('/my-fees', authenticateStudent, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const studentId = req.student!.id;

    // Resolve current academic year
    let year = await prisma.academicYear.findFirst({ where: { isCurrent: true } });
    if (!year) {
      year = await prisma.academicYear.findFirst({ orderBy: { startDate: 'desc' } });
    }

    if (!year) {
      res.json({
        success: true,
        academicYear: null,
        summary: { totalFee: 0, paidAmount: 0, dueAmount: 0, fineAmount: 0, totalDue: 0, status: 'UNPAID' },
        feeItems: [],
        payments: [],
        reminders: [],
      });
      return;
    }

    const [feeItems, payments, reminders] = await Promise.all([
      prisma.feeItem.findMany({
        where: { studentId, academicYearId: year.id },
        orderBy: [{ createdAt: 'asc' }],
      }),
      prisma.feePayment.findMany({
        where: { studentId, academicYearId: year.id },
        orderBy: [{ createdAt: 'desc' }],
        include: {
          bankAccount: true,
          allocations: { include: { feeItem: true } },
          receipt: true,
        },
        take: 50,
      }),
      // Active fee-related notifications / reminders
      prisma.notification.findMany({
        where: {
          studentId,
          isRead: false,
          OR: [
            { title: { contains: 'Fee', mode: 'insensitive' } },
            { title: { contains: 'Reminder', mode: 'insensitive' } },
            { title: { contains: 'Fine', mode: 'insensitive' } },
            { title: { contains: 'Due', mode: 'insensitive' } },
          ],
        },
        orderBy: [{ createdAt: 'desc' }],
        take: 10,
      }),
    ]);

    // Aggregate summary
    const totalFee = feeItems.reduce((s, i) => s + Number(i.totalFee), 0);
    const paidAmount = feeItems.reduce((s, i) => s + Number(i.paidAmount), 0);
    const concessionAmount = feeItems.reduce((s, i) => s + Number(i.concessionAmount), 0);
    const dueAmount = feeItems.reduce((s, i) => s + Number(i.dueAmount), 0);
    const refundedAmount = feeItems.reduce((s, i) => s + Number(i.refundedAmount), 0);

    // Fine items (fee type matches "Fine" or "Penalty")
    const fineAmount = feeItems
      .filter(i => /fine|penalty/i.test(i.feeType))
      .reduce((s, i) => s + Number(i.dueAmount), 0);

    let status: string;
    if (dueAmount <= 0) status = 'PAID';
    else if (paidAmount > 0) status = 'PARTIAL';
    else status = 'UNPAID';

    res.json({
      success: true,
      academicYear: { id: year.id, code: year.code, name: year.name },
      summary: {
        totalFee,
        paidAmount,
        concessionAmount,
        dueAmount,
        fineAmount,
        totalDue: dueAmount,
        refundedAmount,
        status,
      },
      feeItems: feeItems.map(i => ({
        id: i.id,
        feeType: i.feeType,
        module: i.module,
        totalFee: Number(i.totalFee),
        paidAmount: Number(i.paidAmount),
        concessionAmount: Number(i.concessionAmount),
        dueAmount: Number(i.dueAmount),
        excessPaid: Number(i.excessPaid),
        refundedAmount: Number(i.refundedAmount),
        status: i.status,
        isExtraFee: i.isExtraFee,
        createdAt: i.createdAt,
      })),
      payments: payments.map(p => ({
        id: p.id,
        amount: Number(p.amount),
        paymentMethod: p.paymentMethod,
        receiptNumber: p.receiptNumber,
        status: p.status,
        createdAt: p.createdAt,
        bankAccountLabel: p.bankAccount?.displayLabel || null,
        methodDetails: p.methodDetails ? JSON.parse(p.methodDetails) : null,
        allocations: p.allocations.map(a => ({
          feeType: a.feeItem.feeType,
          amount: Number(a.amount),
        })),
      })),
      reminders: reminders.map(n => ({
        id: n.id,
        title: n.title,
        message: n.message,
        type: n.type,
        createdAt: n.createdAt,
      })),
    });
  } catch (error: any) {
    console.error('[student/my-fees] Error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to load fee details.' });
  }
});

export default router;
