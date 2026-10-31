import { Router, Response } from 'express';
import { authenticateStudent, AuthenticatedRequest } from '../middleware/auth.middleware';
import { prisma } from '../services/prisma.service';
import { notificationService } from '../services/notification.service';
import { complaintEventsService } from '../services/events.service';
import { getActiveSuspension } from './leave.routes';

const router = Router();

const VALID_PASS_TYPES = ['LOCAL_OUTING', 'EMERGENCY', 'NIGHT_OUT'] as const;
type PassType = (typeof VALID_PASS_TYPES)[number];

function generateRequestNumber(jntuNo: string, outDate: Date, passType: string): string {
  const cleanJntu = (jntuNo || 'STU').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const dateStr = outDate.toISOString().split('T')[0].replace(/-/g, '');
  const typeTag = passType.substring(0, 3).toUpperCase();
  const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `OUT-${cleanJntu}-${dateStr}-${typeTag}-${randomSuffix}`;
}

/**
 * GET /api/student/outing-requests
 * Returns student's active status, quotas, and complete chronological list of outing requests
 */
router.get('/outing-requests', authenticateStudent, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!req.student) {
      res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
      return;
    }

    const studentId = req.student.id;

    // 1. Fetch current student record
    const student = await prisma.student.findUnique({
      where: { id: studentId },
    });

    if (!student || !student.isActive) {
      res.status(404).json({
        success: false,
        message: 'This account is currently unavailable. Please contact the administrator.',
      });
      return;
    }

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    // 2. Fetch all outing requests for this student (with student details)
    const requests = await prisma.outingRequest.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
      include: {
        student: {
          select: {
            id: true,
            name: true,
            jntuNo: true,
            phone: true,
            email: true,
            blockName: true,
            roomNumber: true,
            bedNumber: true,
          },
        },
      },
    });

    // 3. Compute counts and status
    const activeOuting = requests.find((r) => r.status === 'OUT');
    const approvedOuting = requests.find((r) => r.status === 'APPROVED');
    const pendingOuting = requests.find((r) => r.status === 'PENDING');

    const activeCount = requests.filter((r) => r.status === 'OUT' || r.status === 'APPROVED').length;
    const pendingCount = requests.filter((r) => r.status === 'PENDING').length;

    const usedThisMonth = requests.filter((r) => r.status === 'RETURNED' && r.createdAt >= startOfMonth).length;
    const monthlyLimit = student.monthlyOutingMax || 5;
    const remainingThisMonth = Math.max(0, monthlyLimit - usedThisMonth);

    let currentStatus = 'In Hostel';
    if (activeOuting) {
      currentStatus = 'Currently Out';
    } else if (approvedOuting) {
      currentStatus = 'Outing Approved';
    } else if (pendingOuting) {
      currentStatus = 'Request Pending';
    }

    res.status(200).json({
      success: true,
      student: {
        id: student.id,
        name: student.name,
        jntuNo: student.jntuNo,
        phone: student.phone,
        allocationStatus: student.allocationStatus,
        blockName: student.blockName,
        roomNumber: student.roomNumber,
      },
      summary: {
        currentStatus,
        activeCount,
        pendingCount,
        usedThisMonth,
        monthlyLimit,
        remainingThisMonth,
      },
      requests,
    });
  } catch (error) {
    console.error('Error fetching outing requests:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to load outing requests. Please try again.',
    });
  }
});

/**
 * POST /api/student/outing-requests
 * Submits a new outing request with strict server-side validation and business rules
 */
router.post('/outing-requests', authenticateStudent, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!req.student) {
      res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
      return;
    }

    const studentId = req.student.id;

    // 1. Fetch current student record
    const student = await prisma.student.findUnique({
      where: { id: studentId },
    });

    if (!student || !student.isActive) {
      res.status(404).json({
        success: false,
        message: 'This account is currently unavailable.',
      });
      return;
    }

    // 2. Business rule: Must have an active room allocation
    const activeAllocation = await prisma.roomAllocation.findFirst({
      where: {
        studentId,
        status: 'ACTIVE',
      },
      include: {
        room: {
          include: { block: true },
        },
      },
    });

    const isAllocated =
      Boolean(activeAllocation) ||
      (student.allocationStatus === 'ALLOCATED' && Boolean(student.roomNumber));

    if (!isAllocated) {
      res.status(403).json({
        success: false,
        message: 'Hostel room allocation required to submit outing requests.',
      });
      return;
    }

    // Auto-sync student record if desynced
    if (activeAllocation && (student.allocationStatus !== 'ALLOCATED' || !student.roomNumber)) {
      await prisma.student
        .update({
          where: { id: studentId },
          data: {
            allocationStatus: 'ALLOCATED',
            blockName: activeAllocation.room.block.name,
            roomNumber: activeAllocation.room.roomNumber,
            floorName: String(activeAllocation.room.floor || 1),
            roomType: activeAllocation.room.roomType,
            bedNumber: activeAllocation.bedNumber || student.bedNumber || 'Bed-1',
          },
        })
        .catch((syncErr) => console.warn('Student room sync warning in outings:', syncErr));
    }

    // 3. Suspension Check: Block suspended students
    const activeSuspension = await getActiveSuspension(studentId);
    if (activeSuspension) {
      res.status(403).json({
        success: false,
        code: 'ACCOUNT_SUSPENDED',
        message: `Outing request prohibited: Your account is currently suspended until ${new Date(
          activeSuspension.endDate
        ).toLocaleDateString()} (${activeSuspension.reason}).`,
      });
      return;
    }

    // 4. Business rule: Check monthly quota
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const usedThisMonth = await prisma.outingRequest.count({
      where: {
        studentId,
        status: 'RETURNED',
        createdAt: { gte: startOfMonth },
      },
    });

    if (usedThisMonth >= (student.monthlyOutingMax || 5)) {
      res.status(403).json({
        success: false,
        message: `You have reached your monthly limit of ${student.monthlyOutingMax} outings for this month.`,
      });
      return;
    }

    // 4. Business rule: Prevent conflicting active or pending outings
    const conflictingRequest = await prisma.outingRequest.findFirst({
      where: {
        studentId,
        status: { in: ['PENDING', 'APPROVED', 'OUT'] },
      },
    });

    if (conflictingRequest) {
      res.status(409).json({
        success: false,
        message: `You already have an ongoing outing request (${conflictingRequest.status}). Please resolve or cancel it before submitting a new one.`,
      });
      return;
    }

    // 5. Validate input fields
    const {
      passType = 'LOCAL_OUTING',
      destination,
      purpose,
      outDate,
      returnDate,
      emergencyContact,
      remarks,
    } = req.body;

    if (!destination || typeof destination !== 'string' || destination.trim().length < 2) {
      res.status(400).json({
        success: false,
        message: 'Please provide a valid destination (at least 2 characters).',
      });
      return;
    }

    if (!purpose || typeof purpose !== 'string' || purpose.trim().length < 5) {
      res.status(400).json({
        success: false,
        message: 'Please provide a clear purpose for your outing (at least 5 characters).',
      });
      return;
    }

    const normalizedPassType = (passType || '').toUpperCase() as PassType;
    if (!VALID_PASS_TYPES.includes(normalizedPassType)) {
      res.status(400).json({
        success: false,
        message: `Invalid passType. Supported types: ${VALID_PASS_TYPES.join(', ')}`,
      });
      return;
    }

    if (!outDate || !returnDate) {
      res.status(400).json({
        success: false,
        message: 'Both expected exit time and expected return time are required.',
      });
      return;
    }

    const parsedOutDate = new Date(outDate);
    const parsedReturnDate = new Date(returnDate);

    if (isNaN(parsedOutDate.getTime()) || isNaN(parsedReturnDate.getTime())) {
      res.status(400).json({
        success: false,
        message: 'Invalid date or time format provided.',
      });
      return;
    }

    // Time relationship: Return time must be strictly after exit time
    if (parsedReturnDate.getTime() <= parsedOutDate.getTime()) {
      res.status(400).json({
        success: false,
        message: 'Expected return time must be strictly after the exit time.',
      });
      return;
    }

    // Same-Day Hourly Pass Constraint: Outings are hourly passes (max 14 hours).
    const durationMs = parsedReturnDate.getTime() - parsedOutDate.getTime();
    const durationHours = durationMs / (1000 * 60 * 60);
    const isSameCalendarDay = parsedOutDate.toDateString() === parsedReturnDate.toDateString();

    if (!isSameCalendarDay && durationHours > 14) {
      res.status(400).json({
        success: false,
        message: 'Outings are strictly same-day hourly passes (maximum 14 hours). For multi-day trips home, please submit a Leave request.',
      });
      return;
    }

    // Outing date cannot be in the past (allow 15-minute grace period for network delays)
    const fifteenMinutesAgo = new Date(now.getTime() - 15 * 60 * 1000);
    if (parsedOutDate < fifteenMinutesAgo) {
      res.status(400).json({
        success: false,
        message: 'Outing exit time cannot be in the past.',
      });
      return;
    }

    // 6. Generate request number containing student JNTU number and create request
    const requestNumber = generateRequestNumber(req.student.jntuNo, parsedOutDate, normalizedPassType);

    const [newRequest] = await prisma.$transaction([
      prisma.outingRequest.create({
        data: {
          requestNumber,
          studentId,
          passType: normalizedPassType,
          destination: destination.trim(),
          purpose: purpose.trim(),
          studentPhone: student.phone || (typeof emergencyContact === 'string' ? emergencyContact.trim() : null),
          emergencyContact: typeof emergencyContact === 'string' ? emergencyContact.trim() : null,
          remarks: typeof remarks === 'string' ? remarks.trim() : null,
          outDate: parsedOutDate,
          returnDate: parsedReturnDate,
          status: 'PENDING',
        },
        include: {
          student: {
            select: {
              id: true,
              name: true,
              jntuNo: true,
              phone: true,
              blockName: true,
              roomNumber: true,
              bedNumber: true,
            },
          },
        },
      }),
      prisma.activityLog.create({
        data: {
          studentId,
          actionType: 'OUTING',
          description: `Submitted ${normalizedPassType} request (${requestNumber}) for ${destination.trim()}`,
        },
      }),
    ]);

    // Persistent Notification
    await notificationService.createNotification({
      studentId,
      title: 'Outing Pass Requested',
      message: `Outing pass ${requestNumber} (${normalizedPassType.replace('_', ' ')}) submitted for ${destination.trim()}.`,
      type: 'INFO',
      category: 'OUTING',
      entityId: newRequest.id,
      link: '/outing-requests',
    }).catch((err) => console.error('Error creating outing notification:', err));

    // Real-time notification to management dashboard
    complaintEventsService.emitManagementDashboardUpdate({
      type: 'OUTING_CREATED',
      timestamp: new Date().toISOString(),
      details: { outingId: newRequest.id, studentId },
    });

    res.status(201).json({
      success: true,
      message: 'Outing request submitted successfully.',
      request: newRequest,
    });
  } catch (error) {
    console.error('Error creating outing request:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to submit outing request. Please try again.',
    });
  }
});

/**
 * POST /api/student/outing-requests/:id/cancel
 * Allows a student to cancel their own PENDING outing request
 */
router.post('/outing-requests/:id/cancel', authenticateStudent, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!req.student) {
      res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
      return;
    }

    const studentId = req.student.id;
    const { id } = req.params;

    // 1. Fetch the request
    const outing = await prisma.outingRequest.findUnique({
      where: { id },
    });

    if (!outing) {
      res.status(404).json({
        success: false,
        message: 'Outing request not found.',
      });
      return;
    }

    // 2. Strict authorization: Must belong to current student
    if (outing.studentId !== studentId) {
      res.status(403).json({
        success: false,
        message: 'You are not authorized to cancel this outing request.',
      });
      return;
    }

    // 3. Status rule: Only PENDING requests can be cancelled
    if (outing.status !== 'PENDING') {
      res.status(400).json({
        success: false,
        message: `Only pending requests can be cancelled. Current status is ${outing.status}.`,
      });
      return;
    }

    // 4. Update status and log activity
    const [updated] = await prisma.$transaction([
      prisma.outingRequest.update({
        where: { id },
        data: { status: 'CANCELLED' },
      }),
      prisma.activityLog.create({
        data: {
          studentId,
          actionType: 'OUTING',
          description: `Cancelled outing request (${outing.requestNumber || outing.id})`,
        },
      }),
    ]);

    // Persistent Notification
    await notificationService.createNotification({
      studentId,
      title: 'Outing Request Cancelled',
      message: `Outing pass ${outing.requestNumber || outing.id} has been cancelled.`,
      type: 'INFO',
      category: 'OUTING',
      entityId: updated.id,
      link: '/outing-requests',
    }).catch((err) => console.error('Error creating outing cancel notification:', err));

    // Real-time notification to management dashboard
    complaintEventsService.emitManagementDashboardUpdate({
      type: 'OUTING_CANCELLED',
      timestamp: new Date().toISOString(),
      details: { outingId: updated.id, studentId },
    });

    res.status(200).json({
      success: true,
      message: 'Outing request cancelled successfully.',
      request: updated,
    });
  } catch (error) {
    console.error('Error cancelling outing request:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to cancel outing request. Please try again.',
    });
  }
});

/**
 * POST /api/student/outing-requests/:id/checkout
 * Student self-confirms gate check-out (exit time) when leaving hostel on approved pass
 */
router.post('/outing-requests/:id/checkout', authenticateStudent, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!req.student) {
      res.status(401).json({ success: false, message: 'Authentication required.' });
      return;
    }

    const { id } = req.params;
    const studentId = req.student.id;
    const exitTimestamp = new Date();

    const outing = await prisma.outingRequest.findUnique({
      where: { id },
      include: { student: true },
    });

    if (!outing) {
      res.status(404).json({ success: false, message: 'Outing request not found.' });
      return;
    }

    if (outing.studentId !== studentId) {
      res.status(403).json({ success: false, message: 'Unauthorized: Outing request belongs to another student.' });
      return;
    }

    if (outing.status !== 'APPROVED') {
      res.status(400).json({ success: false, message: `Cannot check out outing with status "${outing.status}". Pass must be APPROVED.` });
      return;
    }

    const updated = await prisma.outingRequest.update({
      where: { id },
      data: {
        status: 'OUT',
        actualExitTime: exitTimestamp,
      },
    });

    await prisma.activityLog.create({
      data: {
        studentId,
        actionType: 'OUTING',
        action: 'CHECKOUT',
        actorRole: 'STUDENT',
        entity: 'OutingRequest',
        entityId: outing.id,
        previousState: 'APPROVED',
        newState: 'OUT',
        description: `Student checked out through gate (Out Time: ${exitTimestamp.toLocaleTimeString('en-IN')}).`,
      },
    });

    await prisma.biometricEvent.create({
      data: {
        studentId,
        eventType: 'EXIT',
        direction: 'OUT',
        verificationStatus: 'VERIFIED',
        source: 'STUDENT_PORTAL',
        gate: 'Main Hostel Gate',
        eventTimestamp: exitTimestamp,
      },
    });

    // Notify student & management
    complaintEventsService.emitOutingEventToStudent(studentId, {
      type: 'OUTING_EXIT_CONFIRMED',
      outingId: updated.id,
      studentId,
      status: 'OUT',
      passType: updated.passType,
      timestamp: exitTimestamp.toISOString(),
    });

    complaintEventsService.emitManagementDashboardUpdate({
      type: 'OUTING_EXIT_RECORDED',
      timestamp: exitTimestamp.toISOString(),
      details: { outingId: updated.id, studentId, status: 'OUT', actualExitTime: exitTimestamp.toISOString() },
    });

    res.status(200).json({
      success: true,
      message: 'Gate check-out (Out Time) recorded successfully. Have a safe trip!',
      request: updated,
    });
  } catch (error) {
    console.error('Error in student checkout:', error);
    res.status(500).json({ success: false, message: 'Failed to record check-out.' });
  }
});

/**
 * POST /api/student/outing-requests/:id/checkin
 * Student self-confirms gate check-in (return time) upon arrival back at hostel
 */
router.post('/outing-requests/:id/checkin', authenticateStudent, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!req.student) {
      res.status(401).json({ success: false, message: 'Authentication required.' });
      return;
    }

    const { id } = req.params;
    const studentId = req.student.id;
    const returnTimestamp = new Date();

    const outing = await prisma.outingRequest.findUnique({
      where: { id },
      include: { student: true },
    });

    if (!outing) {
      res.status(404).json({ success: false, message: 'Outing request not found.' });
      return;
    }

    if (outing.studentId !== studentId) {
      res.status(403).json({ success: false, message: 'Unauthorized: Outing request belongs to another student.' });
      return;
    }

    if (outing.status !== 'OUT') {
      res.status(400).json({ success: false, message: `Cannot check in outing with status "${outing.status}". Student must be currently marked OUT.` });
      return;
    }

    const updated = await prisma.outingRequest.update({
      where: { id },
      data: {
        status: 'RETURNED',
        actualReturnTime: returnTimestamp,
      },
    });

    await prisma.activityLog.create({
      data: {
        studentId,
        actionType: 'OUTING',
        action: 'CHECKIN',
        actorRole: 'STUDENT',
        entity: 'OutingRequest',
        entityId: outing.id,
        previousState: 'OUT',
        newState: 'RETURNED',
        description: `Student checked in through gate (In Time: ${returnTimestamp.toLocaleTimeString('en-IN')}).`,
      },
    });

    await prisma.biometricEvent.create({
      data: {
        studentId,
        eventType: 'ENTRY',
        direction: 'IN',
        verificationStatus: 'VERIFIED',
        source: 'STUDENT_PORTAL',
        gate: 'Main Hostel Gate',
        eventTimestamp: returnTimestamp,
      },
    });

    // Notify student & management
    complaintEventsService.emitOutingEventToStudent(studentId, {
      type: 'OUTING_RETURN_CONFIRMED',
      outingId: updated.id,
      studentId,
      status: 'RETURNED',
      passType: updated.passType,
      timestamp: returnTimestamp.toISOString(),
    });

    complaintEventsService.emitManagementDashboardUpdate({
      type: 'OUTING_RETURN_RECORDED',
      timestamp: returnTimestamp.toISOString(),
      details: { outingId: updated.id, studentId, status: 'RETURNED', actualReturnTime: returnTimestamp.toISOString() },
    });

    res.status(200).json({
      success: true,
      message: 'Gate check-in (In Time) recorded successfully. Welcome back to the hostel!',
      request: updated,
    });
  } catch (error) {
    console.error('Error in student checkin:', error);
    res.status(500).json({ success: false, message: 'Failed to record check-in.' });
  }
});

export default router;
