import { Router, Response } from 'express';
import { authenticateStudent, AuthenticatedRequest } from '../middleware/auth.middleware';
import { prisma } from '../services/prisma.service';
import { complaintEventsService } from '../services/events.service';

const router = Router();

/**
 * GET /api/student/dashboard
 * Fetch authenticated student's real hostel dashboard dossier
 */
router.get('/dashboard', authenticateStudent, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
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
    const todayStr = now.toISOString().split('T')[0];
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    // 2. Fetch real active outings & month usage
    const activeOutingsCount = await prisma.outingRequest.count({
      where: {
        studentId,
        status: { in: ['OUT', 'APPROVED'] },
      },
    });

    const usedOutingsThisMonth = await prisma.outingRequest.count({
      where: {
        studentId,
        status: 'RETURNED',
        createdAt: { gte: startOfMonth },
      },
    });

    // 3. Fetch real mess tokens booked for today
    const messTokensToday = await prisma.messToken.findMany({
      where: {
        studentId,
        date: todayStr,
        status: 'BOOKED',
      },
      select: {
        mealType: true,
      },
    });

    // 4. Fetch real active leaves
    const activeLeavesCount = await prisma.leaveRequest.count({
      where: {
        studentId,
        status: 'APPROVED',
        startDate: { lte: now },
        endDate: { gte: now },
      },
    });

    // 5. Fetch recent notifications
    const notifications = await prisma.notification.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        title: true,
        message: true,
        type: true,
        isRead: true,
        createdAt: true,
      },
    });

    // 6. Fetch recent activity logs
    const recentActivity = await prisma.activityLog.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        actionType: true,
        description: true,
        createdAt: true,
      },
    });

    // 6.5 Query authoritative active RoomAllocation for this student
    const activeAllocation = await prisma.roomAllocation.findFirst({
      where: {
        studentId,
        status: 'ACTIVE',
      },
      include: {
        room: {
          include: {
            block: true,
          },
        },
      },
    });

    const roomDetails = activeAllocation
      ? {
          status: 'ALLOCATED',
          block: activeAllocation.room.block.name,
          roomNumber: activeAllocation.room.roomNumber,
          floor: String(activeAllocation.room.floor || 1),
          bedNumber: activeAllocation.bedNumber || student.bedNumber || 'Bed-1',
          roomType: activeAllocation.room.roomType || student.roomType || 'Standard Room',
        }
      : {
          status: student.allocationStatus || (student.roomNumber ? 'ALLOCATED' : 'NOT_ALLOCATED'),
          block: student.blockName,
          roomNumber: student.roomNumber,
          floor: student.floorName,
          bedNumber: student.bedNumber,
          roomType: student.roomType,
        };

    // Response structure
    const dashboardData = {
      success: true,
      student: {
        id: student.id,
        jntuNo: student.jntuNo,
        name: student.name,
        email: student.email,
        phone: student.phone,
        profilePicture: (student as any).profilePicture || null,
        role: student.role,
      },
      room: roomDetails,
      outings: {
        active: activeOutingsCount,
        usedThisMonth: usedOutingsThisMonth,
        limit: student.monthlyOutingMax,
      },
      mess: {
        bookedToday: messTokensToday.length,
        meals: messTokensToday.map((t) => t.mealType),
      },
      leaves: {
        active: activeLeavesCount,
      },
      notifications,
      recentActivity,
    };

    res.status(200).json(dashboardData);
  } catch (error) {
    console.error('Error fetching student dashboard:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to load your hostel dashboard. Please try again.',
    });
  }
});

/**
 * GET /api/student/events
 * Unified Authoritative Multiplexed SSE Stream for all Student Portal domains
 * Scoped to authenticated student with automatic keep-alive
 */
router.get('/events', authenticateStudent, (req: AuthenticatedRequest, res: Response): void => {
  if (!req.student) {
    res.status(401).json({
      success: false,
      message: 'Authentication required for live events stream.',
    });
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  res.flushHeaders?.();
  complaintEventsService.registerClient(req.student.id, res);
});

/**
 * GET /api/student/profile
 * Authoritative Student Profile dossier with allocation, room, contact and photo
 */
router.get('/profile', authenticateStudent, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!req.student) {
      res.status(401).json({ success: false, message: 'Authentication required.' });
      return;
    }

    const student = await prisma.student.findUnique({
      where: { id: req.student.id },
      include: {
        roomAllocations: {
          where: { status: 'ACTIVE' },
          include: { room: { include: { block: true } } },
          take: 1,
        },
      },
    });

    if (!student || !student.isActive) {
      res.status(404).json({ success: false, message: 'Student account not found or inactive.' });
      return;
    }

    const activeAlloc = student.roomAllocations[0];
    const blockName = activeAlloc?.room?.block?.name || student.blockName;
    const floorName = activeAlloc?.room?.floor
      ? `${activeAlloc.room.floor}${activeAlloc.room.floor === 1 ? 'st' : activeAlloc.room.floor === 2 ? 'nd' : activeAlloc.room.floor === 3 ? 'rd' : 'th'} Floor`
      : student.floorName;
    const roomNumber = activeAlloc?.room?.roomNumber || student.roomNumber;
    const bedNumber = activeAlloc?.bedNumber || student.bedNumber;
    const roomType = activeAlloc?.room?.roomType || student.roomType;
    const allocationStatus = activeAlloc ? 'ALLOCATED' : (student.allocationStatus || 'NOT_ALLOCATED');

    res.status(200).json({
      success: true,
      profile: {
        id: student.id,
        jntuNo: student.jntuNo,
        name: student.name,
        email: student.email,
        phone: student.phone,
        profilePicture: (student as any).profilePicture || null,
        role: student.role,
        allocationStatus,
        blockName,
        floorName,
        roomNumber,
        bedNumber,
        roomType,
        monthlyOutingMax: student.monthlyOutingMax,
        createdAt: student.createdAt,
      },
    });
  } catch (error: any) {
    console.error('Error fetching student profile:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve profile dossier.' });
  }
});

/**
 * POST /api/student/profile/picture & PUT /api/student/profile/picture
 * Upload or update student profile picture / logo
 */
const handleProfilePictureUpload = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!req.student) {
      res.status(401).json({ success: false, message: 'Authentication required.' });
      return;
    }

    const { profilePicture, phone } = req.body || {};

    if (profilePicture !== undefined && typeof profilePicture !== 'string' && profilePicture !== null) {
      res.status(400).json({ success: false, message: 'Invalid profile picture format.' });
      return;
    }

    const updateData: any = {};
    if (profilePicture !== undefined) {
      updateData.profilePicture = profilePicture;
    }
    if (phone !== undefined) {
      updateData.phone = typeof phone === 'string' ? phone.trim() : null;
    }

    const updated = await prisma.student.update({
      where: { id: req.student.id },
      data: updateData,
    });

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully.',
      profilePicture: (updated as any).profilePicture,
      phone: updated.phone,
    });
  } catch (error: any) {
    console.error('Error saving profile picture:', error);
    res.status(500).json({ success: false, message: 'Failed to update profile picture.' });
  }
};

router.post('/profile/picture', authenticateStudent, handleProfilePictureUpload);
router.put('/profile/picture', authenticateStudent, handleProfilePictureUpload);

/**
 * DELETE /api/student/profile/picture
 * Remove student profile picture
 */
router.delete('/profile/picture', authenticateStudent, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!req.student) {
      res.status(401).json({ success: false, message: 'Authentication required.' });
      return;
    }

    await prisma.student.update({
      where: { id: req.student.id },
      data: { profilePicture: null } as any,
    });

    res.status(200).json({
      success: true,
      message: 'Profile picture removed successfully.',
    });
  } catch (error: any) {
    console.error('Error removing profile picture:', error);
    res.status(500).json({ success: false, message: 'Failed to remove profile picture.' });
  }
});

export default router;
