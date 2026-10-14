import { Router, Response } from 'express';
import multer from 'multer';
import { Prisma } from '@prisma/client';
import {
  authenticateManagement,
  AuthenticatedManagementRequest,
  requireRoles,
} from '../middleware/management.middleware';
import { feeCollectionService } from '../services/fee-collection.service';
import { monthlyFeeService } from '../services/monthly-fee.service';
import { prisma } from '../services/prisma.service';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
});

router.use(authenticateManagement);

const FINANCIAL_VIEW_ROLES = [
  'ADMIN',
  'SUPPORT_ADMIN',
  'HOSTEL_ADMIN',
  'CHIEF_WARDEN',
  'CHIEF_WARDEN_BOYS',
  'CHIEF_WARDEN_GIRLS',
  'WARDEN',
  'WARDEN_BOYS',
  'WARDEN_GIRLS',
  'OFFICE_STAFF',
  'FINANCE_OFFICER',
  'ADMISSION_OFFICER',
  'COLLEGE_DIRECTOR',
];
const FINANCIAL_COLLECT_ROLES = [
  'ADMIN',
  'SUPPORT_ADMIN',
  'HOSTEL_ADMIN',
  'CHIEF_WARDEN',
  'CHIEF_WARDEN_BOYS',
  'CHIEF_WARDEN_GIRLS',
  'WARDEN',
  'WARDEN_BOYS',
  'WARDEN_GIRLS',
  'OFFICE_STAFF',
  'FINANCE_OFFICER',
  'ADMISSION_OFFICER',
  'COLLEGE_DIRECTOR',
];
const FINANCIAL_ADMIN_ROLES = [
  'ADMIN',
  'SUPPORT_ADMIN',
  'HOSTEL_ADMIN',
  'CHIEF_WARDEN',
  'CHIEF_WARDEN_BOYS',
  'CHIEF_WARDEN_GIRLS',
  'WARDEN',
  'WARDEN_BOYS',
  'WARDEN_GIRLS',
  'OFFICE_STAFF',
  'FINANCE_OFFICER',
  'ADMISSION_OFFICER',
  'COLLEGE_DIRECTOR',
];

// =========================================================================
// 1. STUDENT FEE LIST & DETAILS
// =========================================================================
router.get('/students', requireRoles(...FINANCIAL_VIEW_ROLES), async (req, res): Promise<void> => {
  try {
    const { academicYearId, search, module, paymentStatus, dueStatus, page, limit } = req.query as Record<string, string>;
    const result = await feeCollectionService.getStudentsWithFees({
      academicYearId,
      search,
      module,
      paymentStatus,
      dueStatus,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
    res.json({ success: true, ...result });
  } catch (error: any) {
    console.error('Fee collection students error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to fetch student fee records.' });
  }
});

router.get('/students/:studentId', requireRoles(...FINANCIAL_VIEW_ROLES), async (req, res): Promise<void> => {
  try {
    const { studentId } = req.params;
    const { academicYearId } = req.query as Record<string, string>;
    const details = await feeCollectionService.getStudentFeeDetails(studentId, academicYearId);
    res.json({ success: true, ...details });
  } catch (error: any) {
    res.status(404).json({ success: false, message: error.message || 'Failed to fetch student details.' });
  }
});

// =========================================================================
// 2. PAYMENT COLLECTION (POSTGRESQL TRANSACTION)
// =========================================================================
router.post(
  '/payments',
  requireRoles(...FINANCIAL_COLLECT_ROLES),
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const {
        studentId,
        academicYearId,
        feeItemId,
        allocations,
        amount,
        paymentMethod,
        bankAccountId,
        upiApp,
        upiReference,
        chequeNumber,
        bankName,
        receivedBy,
        sbiCollectReference,
        verifiedBy,
        cashReceivedBy,
      } = req.body;

      if (!studentId || !academicYearId || amount === undefined || !paymentMethod) {
        res.status(400).json({
          success: false,
          message: 'studentId, academicYearId, amount, and paymentMethod are required.',
        });
        return;
      }

      // For CASH: bankAccountId is optional (default to first active account for record-keeping)
      let resolvedBankAccountId = bankAccountId;
      if (!resolvedBankAccountId) {
        if (paymentMethod === 'CASH') {
          const firstActive = await prisma.bankAccount.findFirst({ where: { status: 'ACTIVE' } });
          if (firstActive) resolvedBankAccountId = firstActive.id;
        }
        if (!resolvedBankAccountId) {
          res.status(400).json({ success: false, message: 'bankAccountId is required.' });
          return;
        }
      }

      const result = await feeCollectionService.recordPayment({
        studentId,
        academicYearId,
        feeItemId,
        allocations,
        amount,
        paymentMethod,
        bankAccountId: resolvedBankAccountId,
        upiApp,
        upiReference,
        chequeNumber,
        bankName,
        receivedBy,
        sbiCollectReference,
        verifiedBy,
        cashReceivedBy,
        actorId: req.managementUser!.id,
        actorRole: req.managementUser!.role,
      });

      res.status(201).json({
        success: true,
        payment: result.payment,
        receipt: result.receipt,
        receiptDetails: result.receiptDetails,
        message: `Payment of ₹${Number(amount).toLocaleString('en-IN')} recorded successfully. Receipt: ${result.payment.receiptNumber}`,
      });
    } catch (error: any) {
      console.error('Record payment error:', error);
      res.status(400).json({ success: false, message: error.message || 'Payment processing failed.' });
    }
  }
);

// =========================================================================
// 3. RECEIPTS & PAYMENT HISTORY
// =========================================================================
router.get('/receipts/:receiptNumber', requireRoles(...FINANCIAL_VIEW_ROLES), async (req, res): Promise<void> => {
  try {
    const { receiptNumber } = req.params;
    const details = await feeCollectionService.getReceiptDetails(receiptNumber);
    res.json({ success: true, ...details });
  } catch (error: any) {
    res.status(404).json({ success: false, message: error.message || 'Receipt not found.' });
  }
});

router.get('/students/:studentId/payment-history', requireRoles(...FINANCIAL_VIEW_ROLES), async (req, res): Promise<void> => {
  try {
    const { studentId } = req.params;
    const { academicYearId } = req.query as Record<string, string>;
    const history = await feeCollectionService.getPaymentHistory(studentId, academicYearId);
    res.json({ success: true, payments: history });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message || 'Failed to fetch payment history.' });
  }
});

// =========================================================================
// 4. REFUNDS
// =========================================================================
router.post(
  '/refunds',
  requireRoles(...FINANCIAL_ADMIN_ROLES),
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const { feeItemId, paymentId, amount, reason } = req.body;
      if (!feeItemId || amount === undefined || !reason) {
        res.status(400).json({ success: false, message: 'feeItemId, amount, and reason are required.' });
        return;
      }

      const result = await feeCollectionService.processRefund({
        feeItemId,
        paymentId,
        amount,
        reason,
        actorId: req.managementUser!.id,
        actorRole: req.managementUser!.role,
      });

      res.status(201).json({
        success: true,
        refund: result.refund,
        updatedFeeItem: result.updatedItem,
        message: `Refund of ₹${Number(amount).toFixed(2)} processed successfully.`,
      });
    } catch (error: any) {
      res.status(400).json({ success: false, message: error.message || 'Refund failed.' });
    }
  }
);

// =========================================================================
// 5. ADD EXTRA FEE (BIOMETRIC ATTENDANCE OPTION)
// =========================================================================
router.post(
  '/extra-fee',
  requireRoles(...FINANCIAL_ADMIN_ROLES),
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const {
        studentId,
        studentIds,
        academicYearId,
        feeType,
        module,
        amount,
        isBiometricAttendance,
        startDate,
        endDate,
        workingDays,
        dailyRate,
        markAsPaid,
        paymentMethod,
        bankAccountId,
        upiApp,
        upiReference,
        chequeNumber,
        bankName,
        sbiCollectReference,
        receivedBy,
        verifiedBy,
      } = req.body;

      // Extract target student IDs
      const targetIds: string[] = [];
      if (Array.isArray(studentIds) && studentIds.length > 0) {
        studentIds.forEach((id: any) => {
          if (typeof id === 'string' && id.trim()) targetIds.push(id.trim());
        });
      } else if (studentId && typeof studentId === 'string' && studentId.trim()) {
        targetIds.push(studentId.trim());
      }

      if (targetIds.length === 0 || !academicYearId || !feeType) {
        res.status(400).json({ success: false, message: 'At least one student, academicYearId, and feeType are required.' });
        return;
      }

      const results = [];
      const errors = [];

      for (const sId of targetIds) {
        try {
          const item = await feeCollectionService.addExtraFee({
            studentId: sId,
            academicYearId,
            feeType,
            module,
            amount,
            isBiometricAttendance: !!isBiometricAttendance,
            startDate,
            endDate,
            workingDays,
            dailyRate,
            actorId: req.managementUser!.id,
            actorRole: req.managementUser!.role,
          });

          // Optional: automatically record payment if markAsPaid is true
          if (markAsPaid && bankAccountId && paymentMethod) {
            try {
              const paymentAmount = Number(item.totalFee);
              await feeCollectionService.recordPayment({
                studentId: sId,
                academicYearId,
                feeItemId: item.id,
                amount: paymentAmount,
                paymentMethod: paymentMethod as any,
                bankAccountId,
                upiApp,
                upiReference: upiReference || `EXT-${Date.now()}-${sId.slice(-4)}`,
                chequeNumber,
                bankName,
                receivedBy: receivedBy || req.managementUser?.name || 'Admin',
                sbiCollectReference,
                verifiedBy: verifiedBy || req.managementUser?.name || 'Admin',
                actorId: req.managementUser!.id,
                actorRole: req.managementUser!.role,
              });
            } catch (payErr: any) {
              console.error(`Auto-payment for extra fee failed for student ${sId}:`, payErr);
            }
          }

          results.push(item);
        } catch (err: any) {
          errors.push({ studentId: sId, error: err.message });
        }
      }

      if (results.length === 0 && errors.length > 0) {
        res.status(400).json({ success: false, message: errors[0].error || 'Failed to add extra fee.' });
        return;
      }

      const feeTypeName = results[0]?.feeType || feeType;
      const paidMsg = markAsPaid ? ' and marked as PAID' : '';
      const countMsg = results.length === 1 ? '1 student' : `${results.length} students`;

      res.status(201).json({
        success: true,
        count: results.length,
        feeItem: results[0],
        feeItems: results,
        message: `Extra fee '${feeTypeName}' successfully added to ${countMsg}${paidMsg}.`,
        errors: errors.length > 0 ? errors : undefined,
      });
    } catch (error: any) {
      res.status(400).json({ success: false, message: error.message || 'Failed to add extra fee.' });
    }
  }
);

// =========================================================================
// 5b. ADD FINE (TRANSACTIONAL PERSISTENCE)
// =========================================================================
router.post(
  '/fine',
  requireRoles(...FINANCIAL_COLLECT_ROLES),
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const { studentId, academicYearId, amount, reason, module } = req.body;
      if (!studentId || amount === undefined || !reason) {
        res.status(400).json({ success: false, message: 'studentId, amount, and reason are required.' });
        return;
      }

      const fineItem = await feeCollectionService.addFine({
        studentId,
        academicYearId,
        amount: Number(amount),
        reason,
        module,
        actorId: req.managementUser!.id,
        actorRole: req.managementUser!.role,
      });

      res.status(201).json({
        success: true,
        feeItem: fineItem,
        message: 'Fine added successfully.',
      });
    } catch (error: any) {
      res.status(400).json({ success: false, message: error.message || 'Failed to add fine.' });
    }
  }
);

// =========================================================================
// 6. PROMOTE STUDENTS
// =========================================================================
router.post(
  '/promote',
  requireRoles(...FINANCIAL_ADMIN_ROLES),
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const { studentIds, currentAcademicYearId, targetAcademicYearId, promotionType } = req.body;
      if (!studentIds || !targetAcademicYearId) {
        res.status(400).json({ success: false, message: 'studentIds and targetAcademicYearId are required.' });
        return;
      }

      const result = await feeCollectionService.promoteStudents({
        studentIds,
        currentAcademicYearId,
        targetAcademicYearId,
        promotionType: promotionType || 'ACADEMIC_YEAR',
        actorId: req.managementUser!.id,
        actorRole: req.managementUser!.role,
      });

      res.json({ success: true, ...result, message: `Promotion completed for ${result.promotedCount} students.` });
    } catch (error: any) {
      res.status(400).json({ success: false, message: error.message || 'Promotion failed.' });
    }
  }
);

// =========================================================================
// 7. SYNC FEE ITEMS (IDEMPOTENT)
// =========================================================================
router.post(
  '/sync-fees',
  requireRoles(...FINANCIAL_ADMIN_ROLES),
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const { academicYearId } = req.body;
      if (!academicYearId) {
        res.status(400).json({ success: false, message: 'academicYearId is required.' });
        return;
      }

      const result = await feeCollectionService.syncFeeItems(
        academicYearId,
        req.managementUser!.id,
        req.managementUser!.role
      );

      res.json({
        success: true,
        ...result,
        message: `Synced fees: ${result.createdCount} new assessments created, ${result.preservedCount} existing preserved.`,
      });
    } catch (error: any) {
      res.status(400).json({ success: false, message: error.message || 'Fee synchronization failed.' });
    }
  }
);

// =========================================================================
// 7b. CHARGE MONTHLY HOSTEL FEES (₹6,000 DEFAULT FOR HOSTEL RESIDENTS)
// =========================================================================
router.post(
  '/charge-monthly-fees',
  requireRoles(...FINANCIAL_ADMIN_ROLES),
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const result = await monthlyFeeService.chargeMonthlyHostelFees(
        new Date(),
        req.managementUser!.id,
        req.managementUser!.role
      );

      res.json(result);
    } catch (error: any) {
      res.status(400).json({ success: false, message: error.message || 'Monthly fee billing failed.' });
    }
  }
);

// =========================================================================
// 7c. 25TH MONTHLY FEE DUE REMINDERS
// =========================================================================
router.post(
  '/send-monthly-reminders',
  requireRoles(...FINANCIAL_COLLECT_ROLES),
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const { targetDate } = req.body || {};
      const result = await monthlyFeeService.send25thReminders(targetDate ? new Date(targetDate) : undefined);
      res.json({
        ...result,
        message: `Sent ${result.sentCount} monthly reminder(s) for ${result.billingPeriod}.`,
      });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message || 'Failed to send monthly fee reminders.' });
    }
  }
);

// =========================================================================
// 8. SEND NOTIFICATIONS TO STUDENTS WITH DUES
// =========================================================================
router.post(
  '/send-notifications',
  requireRoles(...FINANCIAL_COLLECT_ROLES),
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const { academicYearId, studentIds, customMessage } = req.body;
      if (!academicYearId) {
        res.status(400).json({ success: false, message: 'academicYearId is required.' });
        return;
      }

      const whereStudent: Prisma.StudentWhereInput = {
        role: 'STUDENT',
        isActive: true,
        feeItems: {
          some: { academicYearId, dueAmount: { gt: 0 } },
        },
      };

      if (studentIds && Array.isArray(studentIds) && studentIds.length > 0) {
        whereStudent.id = { in: studentIds };
      }

      const studentsWithDues = await prisma.student.findMany({
        where: whereStudent,
        include: {
          feeItems: {
            where: { academicYearId, dueAmount: { gt: 0 } },
          },
        },
      });

      let sentCount = 0;
      for (const st of studentsWithDues) {
        const totalDue = st.feeItems.reduce((acc, it) => acc + Number(it.dueAmount), 0);
        await prisma.notification.create({
          data: {
            studentId: st.id,
            title: 'Pending Fee Due Reminder',
            message:
              customMessage ||
              `Dear ${st.name}, you have an outstanding fee due of ₹${totalDue.toLocaleString('en-IN')}. Please settle your dues at the administrative office or online.`,
            type: 'WARNING',
            category: 'SYSTEM',
          },
        });
        sentCount++;
      }

      res.json({
        success: true,
        sentCount,
        message: `Fee due notification sent to ${sentCount} student(s).`,
      });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message || 'Failed to send notifications.' });
    }
  }
);

// =========================================================================
// 9. EXCEL EXPORT & IMPORT
// =========================================================================
router.get('/export-excel', requireRoles(...FINANCIAL_VIEW_ROLES), async (req, res): Promise<void> => {
  try {
    const { academicYearId } = req.query as Record<string, string>;
    const buffer = await feeCollectionService.exportFeeCollectionExcel(academicYearId);

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=fee-collection-${Date.now()}.xlsx`);
    res.send(buffer);
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message || 'Failed to export Excel report.' });
  }
});

router.post(
  '/import-excel',
  requireRoles(...FINANCIAL_ADMIN_ROLES),
  upload.single('file'),
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      if (!req.file) {
        res.status(400).json({ success: false, message: 'Please upload an Excel (.xlsx or .xls) file.' });
        return;
      }

      const result = await feeCollectionService.importFeeExcel(
        req.file.buffer,
        req.file.originalname,
        req.managementUser!.id,
        req.managementUser!.role
      );

      res.json({
        success: true,
        ...result,
        message: `Processed ${result.totalRows} rows: ${result.successRows} imported successfully, ${result.failedRows} failed.`,
      });
    } catch (error: any) {
      res.status(400).json({ success: false, message: error.message || 'Excel import failed.' });
    }
  }
);

// =========================================================================
// 10. BULK ADJUST & BULK REMOVE
// =========================================================================
router.post(
  '/bulk-adjust',
  requireRoles(...FINANCIAL_ADMIN_ROLES),
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const { feeItemIds, adjustmentType, amount, reason } = req.body;
      if (!feeItemIds || !Array.isArray(feeItemIds) || feeItemIds.length === 0 || amount === undefined || !reason) {
        res.status(400).json({ success: false, message: 'feeItemIds, adjustmentType, amount, and reason are required.' });
        return;
      }

      const result = await feeCollectionService.bulkFeeAdjustment({
        feeItemIds,
        adjustmentType: adjustmentType || 'DISCOUNT',
        amount,
        reason,
        actorId: req.managementUser!.id,
        actorRole: req.managementUser!.role,
      });

      res.json({ success: true, ...result, message: `Adjusted ${result.adjustedCount} fee items.` });
    } catch (error: any) {
      res.status(400).json({ success: false, message: error.message || 'Bulk fee adjustment failed.' });
    }
  }
);

router.post(
  '/bulk-remove',
  requireRoles(...FINANCIAL_ADMIN_ROLES),
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const { feeItemIds, reason } = req.body;
      if (!feeItemIds || !Array.isArray(feeItemIds) || feeItemIds.length === 0 || !reason) {
        res.status(400).json({ success: false, message: 'feeItemIds and reason are required.' });
        return;
      }

      const result = await feeCollectionService.bulkRemoveFee({
        feeItemIds,
        reason,
        actorId: req.managementUser!.id,
        actorRole: req.managementUser!.role,
      });

      res.json({ success: true, ...result, message: `Removed ${result.removedCount} fee items.` });
    } catch (error: any) {
      res.status(400).json({ success: false, message: error.message || 'Bulk fee removal failed.' });
    }
  }
);

export default router;
