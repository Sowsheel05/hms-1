import { Router, Response } from 'express';
import { prisma } from '../services/prisma.service';
import {
  authenticateManagement,
  AuthenticatedManagementRequest,
} from '../middleware/management.middleware';
import { complaintEventsService } from '../services/events.service';
import { notificationService } from '../services/notification.service';
import { decodeAcademicInfo } from './mess-management.routes';
import {
  resolveEffectiveScope,
  buildStudentScopeCondition,
} from '../utils/hostel-scope.utils';

const router = Router();

// All management outing endpoints require management authentication (RBAC enforced)
router.use(authenticateManagement);

/**
 * GET /api/management/outings/stats
 * Authoritative KPI metrics calculated live from PostgreSQL
 */
router.get('/stats', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const { gender } = req.query;

    const effectiveScope = resolveEffectiveScope(req.managementUser?.hostelScope, gender as string);
    const scopeStudentCond = buildStudentScopeCondition(effectiveScope);
    const scopeWhere = scopeStudentCond ? { student: scopeStudentCond } : {};

    const [
      total,
      pending,
      approved,
      activeOutings,
      overdue,
      returned,
      rejected,
      todayOutgoing,
      todayIncoming,
    ] = await Promise.all([
      prisma.outingRequest.count({ where: scopeWhere }),
      prisma.outingRequest.count({ where: { ...scopeWhere, status: 'PENDING' } }),
      prisma.outingRequest.count({ where: { ...scopeWhere, status: 'APPROVED' } }),
      prisma.outingRequest.count({ where: { ...scopeWhere, status: { in: ['OUT', 'ACTIVE'] } } }),
      prisma.outingRequest.count({
        where: {
          ...scopeWhere,
          status: { in: ['OUT', 'ACTIVE'] },
          actualReturnTime: null,
          returnDate: { lt: now },
        },
      }),
      prisma.outingRequest.count({ where: { ...scopeWhere, status: 'RETURNED' } }),
      prisma.outingRequest.count({ where: { ...scopeWhere, status: 'REJECTED' } }),
      prisma.outingRequest.count({
        where: {
          ...scopeWhere,
          outDate: {
            gte: startOfToday,
            lte: endOfToday,
          },
        },
      }),
      prisma.outingRequest.count({
        where: {
          ...scopeWhere,
          returnDate: {
            gte: startOfToday,
            lte: endOfToday,
          },
        },
      }),
    ]);

    res.json({
      success: true,
      data: {
        total,
        pending,
        approved,
        approvedToday: approved,
        active: activeOutings,
        activeOutings,
        overdue,
        returned,
        rejected,
        todayOutgoing,
        todayIncoming,
      },
    });
  } catch (error: any) {
    console.error('Error fetching management outing stats:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve authoritative outing metrics.',
      error: error.message,
    });
  }
});

/**
 * GET /api/management/outings
 * Paginated and filterable list of outing requests with student and room details
 */
router.get('/', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const {
      status,
      search,
      passType,
      blockId,
      gender,
      year,
      date,
      page = '1',
      limit = '25',
    } = req.query as Record<string, string>;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 25));
    const skip = (pageNum - 1) * limitNum;

    // Build Prisma query filter
    const where: any = {};

    // Status filter
    if (status && status !== 'ALL') {
      const upperStatus = status.toUpperCase();
      if (upperStatus === 'OVERDUE') {
        where.status = { in: ['OUT', 'ACTIVE'] };
        where.actualReturnTime = null;
        where.returnDate = { lt: new Date() };
      } else if (upperStatus === 'ACTIVE' || upperStatus === 'OUT') {
        where.status = { in: ['OUT', 'ACTIVE'] };
      } else {
        where.status = upperStatus;
      }
    }

    // Pass Type filter
    if (passType && passType !== 'ALL') {
      where.passType = passType;
    }

    // Date filter (matches either outDate or returnDate on that calendar day)
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const parts = date.split('-').map(Number);
      const dayStart = new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0);
      const dayEnd = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999);

      where.OR = [
        { outDate: { gte: dayStart, lte: dayEnd } },
        { returnDate: { gte: dayStart, lte: dayEnd } },
      ];
    }

    // Search filter
    if (search && search.trim().length > 0) {
      const term = search.trim();
      const searchConditions = [
        { requestNumber: { contains: term, mode: 'insensitive' } },
        { destination: { contains: term, mode: 'insensitive' } },
        { purpose: { contains: term, mode: 'insensitive' } },
        { student: { name: { contains: term, mode: 'insensitive' } } },
        { student: { jntuNo: { contains: term, mode: 'insensitive' } } },
      ];

      if (where.OR) {
        where.AND = [{ OR: where.OR }, { OR: searchConditions }];
        delete where.OR;
      } else {
        where.OR = searchConditions;
      }
    }

    // Student composite conditions (Block, Gender, Academic Year)
    const studentConditions: any[] = [];

    // Authoritative Hostel Scoping (Boys vs Girls segregation)
    const effectiveScope = resolveEffectiveScope(req.managementUser?.hostelScope, gender as string);
    const scopeStudentCond = buildStudentScopeCondition(effectiveScope);
    if (scopeStudentCond) {
      studentConditions.push(scopeStudentCond);
    }

    // Block ID filter
    if (blockId && blockId !== 'ALL') {
      studentConditions.push({
        roomAllocations: {
          some: {
            status: 'ACTIVE',
            room: {
              blockId: blockId,
            },
          },
        },
      });
    }

    // Academic Year filter
    if (year && year !== 'ALL') {
      let prefix = '';
      if (year.includes('1')) prefix = '25';
      else if (year.includes('2')) prefix = '24';
      else if (year.includes('3')) prefix = '22';
      else if (year.includes('4')) prefix = '21';

      if (prefix) {
        studentConditions.push({
          jntuNo: { startsWith: prefix, mode: 'insensitive' },
        });
      }
    }

    if (studentConditions.length > 0) {
      where.student = {
        AND: studentConditions,
      };
    }

    const [totalCount, outings] = await Promise.all([
      prisma.outingRequest.count({ where }),
      prisma.outingRequest.findMany({
        where,
        skip,
        take: limitNum,
        orderBy: [
          { createdAt: 'desc' },
        ],
        include: {
          student: {
            include: {
              roomAllocations: {
                where: { status: 'ACTIVE' },
                include: {
                  room: {
                    include: {
                      block: true,
                    },
                  },
                },
                take: 1,
              },
              hostelApplications: {
                orderBy: { createdAt: 'desc' },
                take: 1,
              },
            },
          },
        },
      }),
    ]);

    // Format outings with student room context
    const now = new Date();
    const items = outings.map((outing) => {
      const activeAllocation = outing.student?.roomAllocations?.[0];
      const blockName = activeAllocation?.room?.block?.name || outing.student?.blockName || null;
      const roomNumber = activeAllocation?.room?.roomNumber || outing.student?.roomNumber || null;
      const bedNumber = activeAllocation?.bedNumber || outing.student?.bedNumber || null;
      const academic = decodeAcademicInfo(outing.student?.jntuNo || '');
      const initials = (outing.student?.name || 'ST')
        .split(' ')
        .filter(Boolean)
        .map((part: string) => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();
      const derivedGender = (blockName || '').toLowerCase().includes('girl') ? 'FEMALE' : (blockName || '').toLowerCase().includes('boy') ? 'MALE' : null;

      const app = outing.student?.hostelApplications?.[0];
      const parentName = app?.guardianName || 'Parent / Guardian';
      const parentRelation = app?.guardianRelation || 'Father';
      const parentPhone = app?.guardianPhone || outing.emergencyContact || '+91 98765 43210';
      const emergencyContact = outing.emergencyContact || app?.emergencyContact || app?.guardianPhone || '+91 98765 43210';
      const guardianAddress = app?.address || null;
      const studentPhone = app?.phone || outing.emergencyContact || null;
      const section = app?.section || 'A';

      const isOverdue =
        (outing.status === 'OUT' || outing.status === 'ACTIVE') &&
        !outing.actualReturnTime &&
        outing.returnDate < now;
      const overdueMinutes = isOverdue
        ? Math.max(1, Math.floor((now.getTime() - outing.returnDate.getTime()) / 60000))
        : 0;

      return {
        id: outing.id,
        requestNumber: outing.requestNumber,
        passType: outing.passType,
        destination: outing.destination,
        purpose: outing.purpose,
        emergencyContact,
        remarks: outing.remarks,
        outDate: outing.outDate.toISOString(),
        returnDate: outing.returnDate.toISOString(),
        actualExitTime: outing.actualExitTime?.toISOString() || null,
        actualReturnTime: outing.actualReturnTime?.toISOString() || null,
        rejectionReason: outing.rejectionReason || null,
        approvedAt: outing.approvedAt?.toISOString() || null,
        approvedBy: outing.approvedBy || null,
        rejectedAt: outing.rejectedAt?.toISOString() || null,
        rejectedBy: outing.rejectedBy || null,
        status: outing.status === 'OUT' ? 'ACTIVE' : outing.status,
        rawStatus: outing.status,
        isOverdue,
        overdueMinutes,
        createdAt: outing.createdAt.toISOString(),
        updatedAt: outing.updatedAt.toISOString(),
        avatar: initials,
        student: outing.student
          ? {
              id: outing.student.id,
              name: outing.student.name,
              jntuNo: outing.student.jntuNo,
              email: outing.student.email,
              phone: studentPhone,
              gender: derivedGender,
              avatar: initials,
              blockName,
              roomNumber,
              bedNumber,
              academic: {
                ...academic,
                department: app?.branch || academic.department,
                year: app?.yearOfStudy || academic.year,
                semester: app?.semester || academic.semester,
              },
              section,
              parentName,
              parentRelation,
              parentPhone,
              emergencyContact,
              guardianAddress,
            }
          : null,
      };
    });

    res.json({
      success: true,
      data: items,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: totalCount,
        totalPages: Math.ceil(totalCount / limitNum),
      },
    });
  } catch (error: any) {
    console.error('Error fetching management outings:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve outing requests.',
      error: error.message,
    });
  }
});

/**
 * GET /api/management/outings/:id
 * Authoritative single outing detail with complete context
 */
router.get('/:id', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const outing = await prisma.outingRequest.findUnique({
      where: { id },
      include: {
        student: {
          include: {
            roomAllocations: {
              where: { status: 'ACTIVE' },
              include: {
                room: {
                  include: {
                    block: true,
                  },
                },
              },
              take: 1,
            },
            hostelApplications: {
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        },
      },
    });

    if (!outing) {
      res.status(404).json({
        success: false,
        message: 'Outing request not found.',
      });
      return;
    }

    // Monthly outing usage for this student (outings taken in current calendar month)
    const outDateObj = new Date(outing.outDate);
    const startOfMonth = new Date(outDateObj.getFullYear(), outDateObj.getMonth(), 1);
    const endOfMonth = new Date(outDateObj.getFullYear(), outDateObj.getMonth() + 1, 0, 23, 59, 59, 999);

    const [monthlyCount, biometricEvents] = await Promise.all([
      prisma.outingRequest.count({
        where: {
          studentId: outing.studentId,
          status: { in: ['APPROVED', 'OUT', 'RETURNED'] },
          outDate: {
            gte: startOfMonth,
            lte: endOfMonth,
          },
        },
      }),
      prisma.biometricEvent.findMany({
        where: {
          studentId: outing.studentId,
          eventTimestamp: {
            gte: new Date(outDateObj.getTime() - 24 * 60 * 60 * 1000),
            lte: new Date(outing.returnDate.getTime() + 24 * 60 * 60 * 1000),
          },
        },
        orderBy: { eventTimestamp: 'desc' },
        take: 10,
      }),
    ]);

    const activeAlloc = outing.student?.roomAllocations?.[0];
    const blockName = activeAlloc?.room?.block?.name || outing.student?.blockName || null;
    const derivedGender = (blockName || '').toLowerCase().includes('girl') ? 'FEMALE' : (blockName || '').toLowerCase().includes('boy') ? 'MALE' : null;
    const initials = (outing.student?.name || 'ST').split(' ').filter(Boolean).map((p: string) => p[0]).join('').slice(0, 2).toUpperCase();

    const app = outing.student?.hostelApplications?.[0];
    const parentName = app?.guardianName || 'Parent / Guardian';
    const parentRelation = app?.guardianRelation || 'Father';
    const parentPhone = app?.guardianPhone || outing.emergencyContact || '+91 98765 43210';
    const emergencyContact = outing.emergencyContact || app?.emergencyContact || app?.guardianPhone || '+91 98765 43210';
    const guardianAddress = app?.address || null;
    const studentPhone = app?.phone || outing.emergencyContact || null;
    const section = app?.section || 'A';
    const academic = decodeAcademicInfo(outing.student?.jntuNo || '');

    res.json({
      success: true,
      data: {
        id: outing.id,
        requestNumber: outing.requestNumber,
        passType: outing.passType,
        destination: outing.destination,
        purpose: outing.purpose,
        emergencyContact,
        remarks: outing.remarks,
        outDate: outing.outDate.toISOString(),
        returnDate: outing.returnDate.toISOString(),
        actualExitTime: outing.actualExitTime?.toISOString() || null,
        actualReturnTime: outing.actualReturnTime?.toISOString() || null,
        rejectionReason: outing.rejectionReason || null,
        approvedAt: outing.approvedAt?.toISOString() || null,
        approvedBy: outing.approvedBy || null,
        rejectedAt: outing.rejectedAt?.toISOString() || null,
        rejectedBy: outing.rejectedBy || null,
        status: outing.status === 'OUT' ? 'ACTIVE' : outing.status,
        rawStatus: outing.status,
        createdAt: outing.createdAt.toISOString(),
        updatedAt: outing.updatedAt.toISOString(),
        avatar: initials,
        student: outing.student
          ? {
              id: outing.student.id,
              name: outing.student.name,
              jntuNo: outing.student.jntuNo,
              email: outing.student.email,
              phone: studentPhone,
              gender: derivedGender,
              avatar: initials,
              blockName,
              roomNumber: activeAlloc?.room?.roomNumber || outing.student.roomNumber || null,
              bedNumber: activeAlloc?.bedNumber || outing.student.bedNumber || null,
              roomType: activeAlloc?.room?.roomType || outing.student.roomType || null,
              academic: {
                ...academic,
                department: app?.branch || academic.department,
                year: app?.yearOfStudy || academic.year,
                semester: app?.semester || academic.semester,
              },
              section,
              parentName,
              parentRelation,
              parentPhone,
              emergencyContact,
              guardianAddress,
            }
          : null,
        monthlyUsageCount: monthlyCount,
        biometricEvents: biometricEvents.map((ev) => ({
          id: ev.id,
          eventType: ev.eventType,
          verificationStatus: ev.verificationStatus,
          gate: ev.gate,
          eventTimestamp: ev.eventTimestamp.toISOString(),
        })),
      },
    });
  } catch (error: any) {
    console.error('Error fetching single outing:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve outing detail.',
      error: error.message,
    });
  }
});

/**
 * POST /api/management/outings/bulk-approve
 * Bulk approve multiple PENDING outing requests within warden scope
 */
router.post('/bulk-approve', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { ids, consentMode, notes } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      res.status(400).json({ success: false, message: 'Select at least one pending outing request.' });
      return;
    }

    const uniqueIds = Array.from(new Set(ids.filter((id: unknown) => typeof id === 'string' && id.trim()))).slice(0, 50);
    if (uniqueIds.length === 0) {
      res.status(400).json({ success: false, message: 'No valid outing request IDs provided.' });
      return;
    }

    const manager = req.managementUser!;
    const approverName = manager.name || manager.jntuNo || 'Hostel Warden';
    const effectiveScope = resolveEffectiveScope(manager.hostelScope);
    const scopeStudentCond = buildStudentScopeCondition(effectiveScope);

    const eligible = await prisma.outingRequest.findMany({
      where: {
        id: { in: uniqueIds },
        status: 'PENDING',
        ...(scopeStudentCond ? { student: scopeStudentCond } : {}),
      },
      include: { student: true },
    });

    if (eligible.length === 0) {
      res.status(400).json({
        success: false,
        message: 'No eligible pending outing requests found in your hostel scope.',
      });
      return;
    }

    const now = new Date();
    const consentLogStr = consentMode
      ? ` (Bulk Parent Consent: ${String(consentMode).replace(/_/g, ' ')}${notes ? ` - ${String(notes).trim()}` : ''})`
      : notes
      ? ` (${String(notes).trim()})`
      : '';

    await prisma.$transaction(async (tx) => {
      await tx.outingRequest.updateMany({
        where: { id: { in: eligible.map((o) => o.id) }, status: 'PENDING' },
        data: {
          status: 'APPROVED',
          approvedAt: now,
          approvedBy: approverName,
        },
      });

      for (const item of eligible) {
        await tx.activityLog.create({
          data: {
            studentId: item.studentId,
            actionType: 'OUTING',
            action: 'APPROVE',
            actorRole: manager.role,
            entity: 'OutingRequest',
            entityId: item.id,
            previousState: 'PENDING',
            newState: 'APPROVED',
            description: `Outing request #${item.requestNumber || item.id} bulk-approved by ${approverName}${consentLogStr}.`,
          },
        });

        await notificationService.createNotification(
          {
            studentId: item.studentId,
            title: 'Outing Request Approved',
            message: `Your outing request #${item.requestNumber || item.id} to ${item.destination || 'destination'} has been approved. You may proceed through the hostel exit gate during the designated hours.`,
            type: 'SUCCESS',
            category: 'OUTING',
            entityId: item.id,
          },
          tx
        );
      }
    });

    for (const item of eligible) {
      complaintEventsService.emitOutingEventToStudent(item.studentId, {
        type: 'OUTING_APPROVED',
        outingId: item.id,
        studentId: item.studentId,
        status: 'APPROVED',
        passType: item.passType,
        timestamp: now.toISOString(),
        details: {
          requestNumber: item.requestNumber,
          approvedBy: approverName,
          destination: item.destination,
        },
      });
    }

    res.json({
      success: true,
      message: `Approved ${eligible.length} outing request${eligible.length === 1 ? '' : 's'}.`,
      data: {
        processedCount: eligible.length,
        skippedCount: uniqueIds.length - eligible.length,
        processedIds: eligible.map((o) => o.id),
      },
    });
  } catch (error: any) {
    console.error('Error bulk-approving outing requests:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to bulk-approve outing requests.',
      error: error.message,
    });
  }
});

/**
 * POST /api/management/outings/bulk-reject
 * Bulk reject multiple PENDING outing requests within warden scope
 */
router.post('/bulk-reject', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { ids, reason } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      res.status(400).json({ success: false, message: 'Select at least one pending outing request.' });
      return;
    }

    if (!reason || typeof reason !== 'string' || reason.trim().length < 3) {
      res.status(400).json({
        success: false,
        message: 'A valid rejection reason is required (minimum 3 characters).',
      });
      return;
    }

    const uniqueIds = Array.from(new Set(ids.filter((id: unknown) => typeof id === 'string' && id.trim()))).slice(0, 50);
    if (uniqueIds.length === 0) {
      res.status(400).json({ success: false, message: 'No valid outing request IDs provided.' });
      return;
    }

    const trimmedReason = reason.trim();
    const manager = req.managementUser!;
    const rejectorName = manager.name || manager.jntuNo || 'Hostel Warden';
    const effectiveScope = resolveEffectiveScope(manager.hostelScope);
    const scopeStudentCond = buildStudentScopeCondition(effectiveScope);

    const eligible = await prisma.outingRequest.findMany({
      where: {
        id: { in: uniqueIds },
        status: 'PENDING',
        ...(scopeStudentCond ? { student: scopeStudentCond } : {}),
      },
      include: { student: true },
    });

    if (eligible.length === 0) {
      res.status(400).json({
        success: false,
        message: 'No eligible pending outing requests found in your hostel scope.',
      });
      return;
    }

    const now = new Date();

    await prisma.$transaction(async (tx) => {
      await tx.outingRequest.updateMany({
        where: { id: { in: eligible.map((o) => o.id) }, status: 'PENDING' },
        data: {
          status: 'REJECTED',
          rejectedAt: now,
          rejectedBy: rejectorName,
          rejectionReason: trimmedReason,
        },
      });

      for (const item of eligible) {
        await tx.activityLog.create({
          data: {
            studentId: item.studentId,
            actionType: 'OUTING',
            action: 'REJECT',
            actorRole: manager.role,
            entity: 'OutingRequest',
            entityId: item.id,
            previousState: 'PENDING',
            newState: 'REJECTED',
            description: `Outing request #${item.requestNumber || item.id} bulk-rejected by ${rejectorName}. Reason: ${trimmedReason}`,
          },
        });

        await notificationService.createNotification(
          {
            studentId: item.studentId,
            title: 'Outing Request Rejected',
            message: `Your outing request #${item.requestNumber || item.id} was rejected by ${rejectorName}. Reason: ${trimmedReason}`,
            type: 'WARNING',
            category: 'OUTING',
            entityId: item.id,
          },
          tx
        );
      }
    });

    for (const item of eligible) {
      complaintEventsService.emitOutingEventToStudent(item.studentId, {
        type: 'OUTING_REJECTED',
        outingId: item.id,
        studentId: item.studentId,
        status: 'REJECTED',
        passType: item.passType,
        timestamp: now.toISOString(),
        details: {
          requestNumber: item.requestNumber,
          rejectedBy: rejectorName,
          reason: trimmedReason,
        },
      });
    }

    res.json({
      success: true,
      message: `Rejected ${eligible.length} outing request${eligible.length === 1 ? '' : 's'}.`,
      data: {
        processedCount: eligible.length,
        skippedCount: uniqueIds.length - eligible.length,
        processedIds: eligible.map((o) => o.id),
      },
    });
  } catch (error: any) {
    console.error('Error bulk-rejecting outing requests:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to bulk-reject outing requests.',
      error: error.message,
    });
  }
});

/**
 * POST /api/management/outings/:id/approve
 * Authoritative Warden approval for pending outing request
 * Enforces strict transactional state transition: ONLY PENDING -> APPROVED
 */
router.post('/:id/approve', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { parentName, parentPhone, consentMode, notes } = req.body || {};
    const manager = req.managementUser!;
    const approverName = manager.name || manager.jntuNo || 'Hostel Warden';

    // Execute in transaction
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.outingRequest.findUnique({
        where: { id },
        include: { student: true },
      });

      if (!existing) {
        throw new Error('OUTING_NOT_FOUND');
      }

      // State machine validation: Only PENDING can be approved
      if (existing.status !== 'PENDING') {
        const error = new Error(`INVALID_STATE_TRANSITION: Cannot approve outing with status "${existing.status}". Only PENDING requests can be approved.`);
        (error as any).status = existing.status;
        throw error;
      }

      const now = new Date();

      // 1. Update outing request
      const updated = await tx.outingRequest.update({
        where: { id },
        data: {
          status: 'APPROVED',
          approvedAt: now,
          approvedBy: approverName,
        },
      });

      const consentLogStr = consentMode
        ? ` (Parent Consent Verified via ${consentMode.replace(/_/g, ' ')}${parentPhone ? `: ${parentPhone}` : ''}${notes ? ` - ${notes}` : ''})`
        : '';

      // 2. Create authoritative ActivityLog
      await tx.activityLog.create({
        data: {
          studentId: existing.studentId,
          actionType: 'OUTING',
          action: 'APPROVE',
          actorRole: req.managementUser!.role,
          entity: 'OutingRequest',
          entityId: existing.id,
          previousState: existing.status,
          newState: 'APPROVED',
          description: `Outing request #${existing.requestNumber || existing.id} approved by ${approverName}${consentLogStr}.`,
        },
      });

      // 3. Create persistent student Notification
      await notificationService.createNotification(
        {
          studentId: existing.studentId,
          title: 'Outing Request Approved',
          message: `Your outing request #${existing.requestNumber || existing.id} to ${existing.destination || 'destination'} has been approved. You may proceed through the hostel exit gate during the designated hours.`,
          type: 'SUCCESS',
          category: 'OUTING',
          entityId: existing.id,
        },
        tx
      );

      return { updated, student: existing.student };
    });

    // 4. Emit SSE domain event AFTER transaction commits
    complaintEventsService.emitOutingEventToStudent(result.student.id, {
      type: 'OUTING_APPROVED',
      outingId: result.updated.id,
      studentId: result.student.id,
      status: 'APPROVED',
      passType: result.updated.passType,
      timestamp: new Date().toISOString(),
      details: {
        requestNumber: result.updated.requestNumber,
        approvedBy: approverName,
        destination: result.updated.destination,
      },
    });

    res.json({
      success: true,
      message: `Outing request #${result.updated.requestNumber || result.updated.id} successfully approved.`,
      data: {
        id: result.updated.id,
        requestNumber: result.updated.requestNumber,
        status: 'APPROVED',
        approvedAt: result.updated.approvedAt?.toISOString(),
        approvedBy: result.updated.approvedBy,
      },
    });
  } catch (error: any) {
    if (error.message === 'OUTING_NOT_FOUND') {
      res.status(404).json({
        success: false,
        message: 'Outing request not found.',
      });
      return;
    }

    if (error.message?.startsWith('INVALID_STATE_TRANSITION')) {
      res.status(400).json({
        success: false,
        message: error.message.replace('INVALID_STATE_TRANSITION: ', ''),
      });
      return;
    }

    console.error('Error approving outing request:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to approve outing request.',
      error: error.message,
    });
  }
});

/**
 * POST /api/management/outings/:id/reject
 * Authoritative Warden rejection for pending outing request
 * Requires mandatory reason (min 3 chars). ONLY PENDING -> REJECTED
 */
router.post('/:id/reject', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const manager = req.managementUser!;
    const rejectorName = manager.name || manager.jntuNo || 'Hostel Warden';

    // Validation: Rejection reason is strictly required
    if (!reason || typeof reason !== 'string' || reason.trim().length < 3) {
      res.status(400).json({
        success: false,
        message: 'A valid rejection reason is required (minimum 3 characters).',
      });
      return;
    }

    const trimmedReason = reason.trim();

    // Execute in transaction
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.outingRequest.findUnique({
        where: { id },
        include: { student: true },
      });

      if (!existing) {
        throw new Error('OUTING_NOT_FOUND');
      }

      // State machine validation: Only PENDING can be rejected
      if (existing.status !== 'PENDING') {
        const error = new Error(`INVALID_STATE_TRANSITION: Cannot reject outing with status "${existing.status}". Only PENDING requests can be rejected.`);
        (error as any).status = existing.status;
        throw error;
      }

      const now = new Date();

      // 1. Update outing request
      const updated = await tx.outingRequest.update({
        where: { id },
        data: {
          status: 'REJECTED',
          rejectedAt: now,
          rejectedBy: rejectorName,
          rejectionReason: trimmedReason,
        },
      });

      // 2. Create authoritative ActivityLog
      await tx.activityLog.create({
        data: {
          studentId: existing.studentId,
          actionType: 'OUTING',
          action: 'REJECT',
          actorRole: req.managementUser!.role,
          entity: 'OutingRequest',
          entityId: existing.id,
          previousState: existing.status,
          newState: 'REJECTED',
          description: `Outing request #${existing.requestNumber || existing.id} rejected by ${rejectorName}. Reason: ${trimmedReason}`,
        },
      });

      // 3. Create persistent student Notification
      await notificationService.createNotification(
        {
          studentId: existing.studentId,
          title: 'Outing Request Rejected',
          message: `Your outing request #${existing.requestNumber || existing.id} was rejected by ${rejectorName}. Reason: ${trimmedReason}`,
          type: 'WARNING',
          category: 'OUTING',
          entityId: existing.id,
        },
        tx
      );

      return { updated, student: existing.student };
    });

    // 4. Emit SSE domain event AFTER transaction commits
    complaintEventsService.emitOutingEventToStudent(result.student.id, {
      type: 'OUTING_REJECTED',
      outingId: result.updated.id,
      studentId: result.student.id,
      status: 'REJECTED',
      passType: result.updated.passType,
      timestamp: new Date().toISOString(),
      details: {
        requestNumber: result.updated.requestNumber,
        rejectedBy: rejectorName,
        reason: trimmedReason,
      },
    });

    res.json({
      success: true,
      message: `Outing request #${result.updated.requestNumber || result.updated.id} was rejected.`,
      data: {
        id: result.updated.id,
        requestNumber: result.updated.requestNumber,
        status: 'REJECTED',
        rejectedAt: result.updated.rejectedAt?.toISOString(),
        rejectedBy: result.updated.rejectedBy,
        rejectionReason: result.updated.rejectionReason,
      },
    });
  } catch (error: any) {
    if (error.message === 'OUTING_NOT_FOUND') {
      res.status(404).json({
        success: false,
        message: 'Outing request not found.',
      });
      return;
    }

    if (error.message?.startsWith('INVALID_STATE_TRANSITION')) {
      res.status(400).json({
        success: false,
        message: error.message.replace('INVALID_STATE_TRANSITION: ', ''),
      });
      return;
    }

    console.error('Error rejecting outing request:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to reject outing request.',
      error: error.message,
    });
  }
});

/**
 * POST /api/management/outings/:id/checkout
 * Record student physical Gate Check-Out (Out Time) when departing hostel
 */
const handleManagementCheckout = async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { exitTime, gateName, notes } = req.body || {};
    const manager = req.managementUser!;
    const recordedByName = manager.name || manager.jntuNo || 'Gate Security';
    const exitTimestamp = exitTime ? new Date(exitTime) : new Date();

    const result = await prisma.$transaction(async (tx) => {
      const outing = await tx.outingRequest.findUnique({
        where: { id },
        include: { student: true },
      });

      if (!outing) {
        throw new Error('OUTING_NOT_FOUND');
      }

      if (outing.status !== 'APPROVED') {
        throw new Error(`INVALID_STATE_TRANSITION: Cannot record check-out for outing with status "${outing.status}". Outing must be APPROVED.`);
      }

      // 1. Update outing request to OUT with actualExitTime
      const updated = await tx.outingRequest.update({
        where: { id },
        data: {
          status: 'OUT',
          actualExitTime: exitTimestamp,
        },
      });

      // 2. Create Audit ActivityLog
      await tx.activityLog.create({
        data: {
          studentId: outing.studentId,
          actionType: 'OUTING',
          action: 'CHECKOUT',
          actorRole: manager.role,
          entity: 'OutingRequest',
          entityId: outing.id,
          previousState: 'APPROVED',
          newState: 'OUT',
          description: `Gate Check-Out (Out Time) recorded for Outing #${outing.requestNumber || outing.id} at ${exitTimestamp.toLocaleTimeString('en-IN')} by ${recordedByName}${notes ? ` (${notes})` : ''}.`,
        },
      });

      // 3. Record Biometric / Gate Event
      await tx.biometricEvent.create({
        data: {
          studentId: outing.studentId,
          eventType: 'EXIT',
          direction: 'OUT',
          verificationStatus: 'VERIFIED',
          source: 'MANUAL_GATE',
          gate: gateName || 'Main Hostel Gate',
          eventTimestamp: exitTimestamp,
          metadata: JSON.stringify({
            outingId: outing.id,
            requestNumber: outing.requestNumber,
            recordedBy: recordedByName,
          }),
        },
      });

      // 4. Create persistent Notification
      const notif = await notificationService.createNotification(
        {
          studentId: outing.studentId,
          title: 'Hostel Gate Check-Out Recorded',
          message: `Your check-out (Out Time) has been verified and recorded at ${exitTimestamp.toLocaleTimeString('en-IN')} on ${exitTimestamp.toLocaleDateString('en-IN')}. Scheduled return: ${new Date(outing.returnDate).toLocaleTimeString('en-IN')}. Stay safe!`,
          type: 'INFO',
          category: 'OUTING',
          entityId: outing.id,
        },
        tx
      );

      return { updated, student: outing.student, notif };
    });

    // 5. Emit Real-time SSE Events
    complaintEventsService.emitOutingEventToStudent(result.student.id, {
      type: 'OUTING_EXIT_CONFIRMED',
      outingId: result.updated.id,
      studentId: result.student.id,
      status: 'OUT',
      passType: result.updated.passType,
      timestamp: exitTimestamp.toISOString(),
      details: {
        requestNumber: result.updated.requestNumber,
        actualExitTime: exitTimestamp.toISOString(),
        recordedBy: recordedByName,
      },
    });

    const unreadCount = await prisma.notification.count({
      where: { studentId: result.student.id, isRead: false },
    });
    complaintEventsService.emitNotificationEventToStudent(result.student.id, {
      type: 'NOTIFICATION_CREATED',
      notificationId: result.notif.id,
      unreadCount,
      timestamp: exitTimestamp.toISOString(),
    });

    complaintEventsService.emitManagementDashboardUpdate({
      type: 'OUTING_EXIT_RECORDED',
      timestamp: exitTimestamp.toISOString(),
      details: {
        outingId: result.updated.id,
        studentId: result.student.id,
        status: 'OUT',
        actualExitTime: exitTimestamp.toISOString(),
      },
    });

    res.status(200).json({
      success: true,
      message: `Gate Check-Out (Out Time) successfully recorded for ${result.student.name}.`,
      outing: {
        id: result.updated.id,
        status: 'OUT',
        actualExitTime: exitTimestamp.toISOString(),
      },
    });
  } catch (error: any) {
    if (error.message === 'OUTING_NOT_FOUND') {
      res.status(404).json({ success: false, message: 'Outing request not found.' });
      return;
    }
    if (error.message?.startsWith('INVALID_STATE_TRANSITION')) {
      res.status(400).json({ success: false, message: error.message.replace('INVALID_STATE_TRANSITION: ', '') });
      return;
    }
    console.error('Error recording outing check-out:', error);
    res.status(500).json({ success: false, message: 'Failed to record check-out.', error: error.message });
  }
};

router.post('/:id/checkout', handleManagementCheckout);
router.post('/:id/record-exit', handleManagementCheckout);

/**
 * POST /api/management/outings/:id/checkin
 * Record student physical Gate Check-In (In Time) upon returning to hostel
 */
const handleManagementCheckin = async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { returnTime, gateName, notes } = req.body || {};
    const manager = req.managementUser!;
    const recordedByName = manager.name || manager.jntuNo || 'Gate Security';
    const returnTimestamp = returnTime ? new Date(returnTime) : new Date();

    const result = await prisma.$transaction(async (tx) => {
      const outing = await tx.outingRequest.findUnique({
        where: { id },
        include: { student: true },
      });

      if (!outing) {
        throw new Error('OUTING_NOT_FOUND');
      }

      if (outing.status !== 'OUT') {
        throw new Error(`INVALID_STATE_TRANSITION: Cannot record check-in for outing with status "${outing.status}". Student must be currently marked OUT.`);
      }

      // 1. Update outing request to RETURNED with actualReturnTime
      const updated = await tx.outingRequest.update({
        where: { id },
        data: {
          status: 'RETURNED',
          actualReturnTime: returnTimestamp,
        },
      });

      // 2. Create Audit ActivityLog
      await tx.activityLog.create({
        data: {
          studentId: outing.studentId,
          actionType: 'OUTING',
          action: 'CHECKIN',
          actorRole: manager.role,
          entity: 'OutingRequest',
          entityId: outing.id,
          previousState: 'OUT',
          newState: 'RETURNED',
          description: `Gate Check-In (In Time) recorded for Outing #${outing.requestNumber || outing.id} at ${returnTimestamp.toLocaleTimeString('en-IN')} by ${recordedByName}${notes ? ` (${notes})` : ''}.`,
        },
      });

      // 3. Record Biometric / Gate Event
      await tx.biometricEvent.create({
        data: {
          studentId: outing.studentId,
          eventType: 'ENTRY',
          direction: 'IN',
          verificationStatus: 'VERIFIED',
          source: 'MANUAL_GATE',
          gate: gateName || 'Main Hostel Gate',
          eventTimestamp: returnTimestamp,
          metadata: JSON.stringify({
            outingId: outing.id,
            requestNumber: outing.requestNumber,
            recordedBy: recordedByName,
          }),
        },
      });

      // 4. Create persistent Notification
      const notif = await notificationService.createNotification(
        {
          studentId: outing.studentId,
          title: 'Hostel Gate Check-In Recorded',
          message: `Welcome back! Your check-in (In Time) has been verified and recorded at ${returnTimestamp.toLocaleTimeString('en-IN')} on ${returnTimestamp.toLocaleDateString('en-IN')}. Outing pass completed.`,
          type: 'SUCCESS',
          category: 'OUTING',
          entityId: outing.id,
        },
        tx
      );

      return { updated, student: outing.student, notif };
    });

    // 5. Emit Real-time SSE Events
    complaintEventsService.emitOutingEventToStudent(result.student.id, {
      type: 'OUTING_RETURN_CONFIRMED',
      outingId: result.updated.id,
      studentId: result.student.id,
      status: 'RETURNED',
      passType: result.updated.passType,
      timestamp: returnTimestamp.toISOString(),
      details: {
        requestNumber: result.updated.requestNumber,
        actualReturnTime: returnTimestamp.toISOString(),
        recordedBy: recordedByName,
      },
    });

    const unreadCount = await prisma.notification.count({
      where: { studentId: result.student.id, isRead: false },
    });
    complaintEventsService.emitNotificationEventToStudent(result.student.id, {
      type: 'NOTIFICATION_CREATED',
      notificationId: result.notif.id,
      unreadCount,
      timestamp: returnTimestamp.toISOString(),
    });

    complaintEventsService.emitManagementDashboardUpdate({
      type: 'OUTING_RETURN_RECORDED',
      timestamp: returnTimestamp.toISOString(),
      details: {
        outingId: result.updated.id,
        studentId: result.student.id,
        status: 'RETURNED',
        actualReturnTime: returnTimestamp.toISOString(),
      },
    });

    res.status(200).json({
      success: true,
      message: `Gate Check-In (In Time) successfully recorded for ${result.student.name}.`,
      outing: {
        id: result.updated.id,
        status: 'RETURNED',
        actualReturnTime: returnTimestamp.toISOString(),
      },
    });
  } catch (error: any) {
    if (error.message === 'OUTING_NOT_FOUND') {
      res.status(404).json({ success: false, message: 'Outing request not found.' });
      return;
    }
    if (error.message?.startsWith('INVALID_STATE_TRANSITION')) {
      res.status(400).json({ success: false, message: error.message.replace('INVALID_STATE_TRANSITION: ', '') });
      return;
    }
    console.error('Error recording outing check-in:', error);
    res.status(500).json({ success: false, message: 'Failed to record check-in.', error: error.message });
  }
};

router.post('/:id/checkin', handleManagementCheckin);
router.post('/:id/record-return', handleManagementCheckin);

export default router;
