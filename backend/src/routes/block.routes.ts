import { Router, Response } from 'express';
import { prisma } from '../services/prisma.service';
import {
  authenticateManagement,
  AuthenticatedManagementRequest,
  requireRoles,
} from '../middleware/management.middleware';
import { complaintEventsService } from '../services/events.service';
import { auditService } from '../services/audit.service';
import multer from 'multer';
import { facilityImporterService } from '../services/facility-importer.service';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const router = Router();

// All block management routes require authoritative management access
router.use(authenticateManagement);

// Only Admin & Chief/Main Warden roles may mutate blocks, floors, or rooms.
// Resident Wardens (WARDEN) have read-only access.
const requireBlockWriteAccess = requireRoles(
  'ADMIN',
  'SUPER_ADMIN',
  'HOSTEL_ADMIN',
  'CHIEF_WARDEN'
);

function getDefaultFloorName(floorNumber: number): string {
  if (floorNumber === 0) return 'Ground Floor';
  if (floorNumber === 1) return 'First Floor';
  if (floorNumber === 2) return 'Second Floor';
  if (floorNumber === 3) return 'Third Floor';
  return `Floor ${floorNumber}`;
}

function inferFloorNumberFromName(name: string, fallback: number): number {
  const lower = name.trim().toLowerCase();
  if (lower.includes('ground') || lower === 'g' || lower === 'gf') return 0;
  if (lower.includes('first') || lower === '1st') return 1;
  if (lower.includes('second') || lower === '2nd') return 2;
  if (lower.includes('third') || lower === '3rd') return 3;
  if (lower.includes('fourth') || lower === '4th') return 4;
  if (lower.includes('fifth') || lower === '5th') return 5;
  const match = lower.match(/(\d+)/);
  if (match) return Number(match[1]);
  return fallback;
}

function inferCapacityFromRoomType(roomType?: string | null): number {
  if (!roomType) return 2;
  const match = roomType.match(/(\d+)\s*sharing/i);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 10) return parsed;
  }
  if (/single/i.test(roomType)) return 1;
  if (/double/i.test(roomType)) return 2;
  if (/triple/i.test(roomType)) return 3;
  if (/quad/i.test(roomType)) return 4;
  return 2;
}

/**
 * Authoritatively computes statistics for a given block from PostgreSQL Room,
 * RoomAllocation, and Student records.
 *
 * Formula:
 * vacant = total capacity - occupied - maintenance
 * vacancy rate = total capacity > 0 ? (vacant / total capacity) * 100 : 0%
 */
async function getBlockStatistics(block: { id: string; name: string; code: string; status: string }) {
  // Query all rooms linked to this block in PostgreSQL
  const dbRooms = await prisma.room.findMany({
    where: { blockId: block.id },
    include: {
      allocations: {
        where: { status: 'ACTIVE' },
      },
    },
  });

  // Query all active allocated students associated with this block
  const allocatedStudents = await prisma.student.findMany({
    where: {
      OR: [
        { blockName: block.name },
        { blockName: block.code },
      ],
      allocationStatus: 'ALLOCATED',
      isActive: true,
    },
    select: {
      id: true,
      roomNumber: true,
      roomCapacity: true,
    },
  });

  let totalRooms = 0;
  let totalCapacity = 0;
  let occupied = 0;
  let maintenance = 0;

  if (dbRooms.length > 0) {
    totalRooms = dbRooms.length;
    for (const room of dbRooms) {
      const cap = room.capacity || 2;
      totalCapacity += cap;

      if (room.status === 'UNDER_MAINTENANCE') {
        maintenance += cap;
      } else {
        occupied += room.allocations.length;
      }
    }
    // If student table has allocated residents not tracked in allocations, ensure occupied is accurate
    if (allocatedStudents.length > occupied) {
      occupied = allocatedStudents.length;
    }
  } else if (allocatedStudents.length > 0) {
    // If block has student allocations before explicit room records
    const distinctRooms = new Set<string>();
    for (const s of allocatedStudents) {
      if (s.roomNumber) distinctRooms.add(s.roomNumber);
      totalCapacity += s.roomCapacity || 2;
    }
    totalRooms = distinctRooms.size || allocatedStudents.length;
    occupied = allocatedStudents.length;
  }

  const vacant = Math.max(0, totalCapacity - occupied - maintenance);

  let vacancyRate = '0%';
  if (totalCapacity > 0) {
    const rate = (vacant / totalCapacity) * 100;
    if (rate % 1 === 0) {
      vacancyRate = `${Math.round(rate)}%`;
    } else {
      vacancyRate = `${(Math.round(rate * 10) / 10).toFixed(1)}%`;
    }
  }

  return {
    activeResidents: allocatedStudents.length,
    totalRooms,
    totalCapacity,
    occupied,
    vacant,
    maintenance,
    vacancyRate,
  };
}

/**
 * GET /api/management/blocks
 * Retrieves all blocks with authoritative PostgreSQL computed statistics and filtering
 */
router.get('/', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { search, status } = req.query;

    const whereClause: any = {};

    if (typeof status === 'string' && status.trim()) {
      const normalizedStatus = status.trim().toUpperCase();
      if (['ACTIVE', 'INACTIVE'].includes(normalizedStatus)) {
        whereClause.status = normalizedStatus;
      }
    }

    if (typeof search === 'string' && search.trim()) {
      const term = search.trim();
      whereClause.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { code: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
      ];
    }

    const blocks = await prisma.block.findMany({
      where: whereClause,
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
    });

    // Authoritative aggregation per block
    const blocksWithStats = await Promise.all(
      blocks.map(async (block) => {
        const stats = await getBlockStatistics(block);
        return {
          ...block,
          ...stats,
        };
      })
    );

    res.status(200).json({
      success: true,
      count: blocksWithStats.length,
      blocks: blocksWithStats,
    });
  } catch (error) {
    console.error('Error retrieving blocks:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve hostel blocks. Please try again.',
    });
  }
});

/**
 * GET /api/management/blocks/:id
 * Retrieves a single block by ID with authoritative PostgreSQL computed statistics
 */
router.get('/:id', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const block = await prisma.block.findUnique({
      where: { id },
    });

    if (!block) {
      res.status(404).json({
        success: false,
        message: 'Hostel block not found.',
      });
      return;
    }

    const stats = await getBlockStatistics(block);

    res.status(200).json({
      success: true,
      block: {
        ...block,
        ...stats,
      },
    });
  } catch (error) {
    console.error('Error retrieving block:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve block details.',
    });
  }
});

/**
 * POST /api/management/blocks
 * Creates a new authoritative hostel block with validation and audit logging
 */
router.post('/', requireBlockWriteAccess, async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { name, code, description, status = 'ACTIVE' } = req.body;

    // 1. Validation
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({
        success: false,
        message: 'Block name must be at least 2 characters.',
      });
      return;
    }

    if (!code || typeof code !== 'string' || code.trim().length < 2) {
      res.status(400).json({
        success: false,
        message: 'Block code must be at least 2 characters.',
      });
      return;
    }

    const normalizedCode = code.trim().toUpperCase();
    const normalizedName = name.trim();
    const normalizedStatus = (status || 'ACTIVE').toUpperCase();

    if (!['ACTIVE', 'INACTIVE'].includes(normalizedStatus)) {
      res.status(400).json({
        success: false,
        message: "Status must be either 'ACTIVE' or 'INACTIVE'.",
      });
      return;
    }

    // 2. Uniqueness check
    const existingBlock = await prisma.block.findUnique({
      where: { code: normalizedCode },
    });

    if (existingBlock) {
      res.status(409).json({
        success: false,
        message: `A block with code '${normalizedCode}' already exists (${existingBlock.name}).`,
      });
      return;
    }

    // 3. Create block and audit log in transaction
    const newBlock = await prisma.$transaction(async (tx) => {
      const created = await tx.block.create({
        data: {
          name: normalizedName,
          code: normalizedCode,
          description: typeof description === 'string' ? description.trim() : null,
          status: normalizedStatus,
        },
      });

      await auditService.recordLog(
        {
          actorId: req.managementUser!.id,
          actorRole: req.managementUser!.role,
          action: 'BLOCK_CREATED',
          actionType: 'BLOCK_MANAGEMENT',
          entity: 'Block',
          entityId: created.id,
          newState: {
            name: normalizedName,
            code: normalizedCode,
            status: normalizedStatus,
          },
          description: `Created block '${normalizedName}' (${normalizedCode}) with status ${normalizedStatus}`,
        },
        tx as any,
        false
      );

      return created;
    });

    // 4. Real-time SSE dispatch
    complaintEventsService.emitManagementDashboardUpdate({
      type: 'BLOCK_CREATED',
      timestamp: new Date().toISOString(),
      details: {
        blockId: newBlock.id,
        name: newBlock.name,
        code: newBlock.code,
        status: newBlock.status,
      },
    });

    res.status(201).json({
      success: true,
      message: `Block '${newBlock.name}' created successfully.`,
      block: {
        ...newBlock,
        activeResidents: 0,
        totalRooms: 0,
        totalCapacity: 0,
        occupied: 0,
        vacant: 0,
        maintenance: 0,
        vacancyRate: '0%',
      },
    });
  } catch (error) {
    console.error('Error creating block:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create block. Please try again.',
    });
  }
});

/**
 * PUT /api/management/blocks/:id
 * Updates an existing block with validation, uniqueness checks, and audit logging
 */
router.put('/:id', requireBlockWriteAccess, async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { name, code, description, status } = req.body;

    const existingBlock = await prisma.block.findUnique({
      where: { id },
    });

    if (!existingBlock) {
      res.status(404).json({
        success: false,
        message: 'Hostel block not found.',
      });
      return;
    }

    const updateData: any = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2) {
        res.status(400).json({
          success: false,
          message: 'Block name must be at least 2 characters.',
        });
        return;
      }
      updateData.name = name.trim();
    }

    if (code !== undefined) {
      if (typeof code !== 'string' || code.trim().length < 2) {
        res.status(400).json({
          success: false,
          message: 'Block code must be at least 2 characters.',
        });
        return;
      }
      const normalizedCode = code.trim().toUpperCase();
      if (normalizedCode !== existingBlock.code) {
        const codeConflict = await prisma.block.findUnique({
          where: { code: normalizedCode },
        });
        if (codeConflict) {
          res.status(409).json({
            success: false,
            message: `A block with code '${normalizedCode}' already exists (${codeConflict.name}).`,
          });
          return;
        }
        updateData.code = normalizedCode;
      }
    }

    if (status !== undefined) {
      const normalizedStatus = status.toString().trim().toUpperCase();
      if (!['ACTIVE', 'INACTIVE'].includes(normalizedStatus)) {
        res.status(400).json({
          success: false,
          message: "Status must be either 'ACTIVE' or 'INACTIVE'.",
        });
        return;
      }
      updateData.status = normalizedStatus;
    }

    if (description !== undefined) {
      updateData.description = typeof description === 'string' ? description.trim() : null;
    }

    const isStatusChanged = updateData.status && updateData.status !== existingBlock.status;
    const auditDesc = isStatusChanged
      ? `Changed status of block '${updateData.name || existingBlock.name}' from ${existingBlock.status} to ${updateData.status}`
      : `Updated block '${updateData.name || existingBlock.name}' (${updateData.code || existingBlock.code})`;

    const updatedBlock = await prisma.$transaction(async (tx) => {
      const updated = await tx.block.update({
        where: { id },
        data: updateData,
      });

      await auditService.recordLog(
        {
          actorId: req.managementUser!.id,
          actorRole: req.managementUser!.role,
          action: isStatusChanged ? 'BLOCK_STATUS_CHANGED' : 'BLOCK_UPDATED',
          actionType: 'BLOCK_MANAGEMENT',
          entity: 'Block',
          entityId: updated.id,
          previousState: {
            name: existingBlock.name,
            code: existingBlock.code,
            status: existingBlock.status,
          },
          newState: updateData,
          description: auditDesc,
        },
        tx as any,
        false
      );

      return updated;
    });

    // Real-time SSE dispatch
    complaintEventsService.emitManagementDashboardUpdate({
      type: isStatusChanged ? 'BLOCK_STATUS_CHANGED' : 'BLOCK_UPDATED',
      timestamp: new Date().toISOString(),
      details: {
        blockId: updatedBlock.id,
        code: updatedBlock.code,
        status: updatedBlock.status,
      },
    });

    const stats = await getBlockStatistics(updatedBlock);

    res.status(200).json({
      success: true,
      message: `Block '${updatedBlock.name}' updated successfully.`,
      block: {
        ...updatedBlock,
        ...stats,
      },
    });
  } catch (error) {
    console.error('Error updating block:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update block.',
    });
  }
});

/**
 * DELETE /api/management/blocks/:id
 * Safe deletion: enforces dependency checks against student allocations and configured rooms
 */
router.delete('/:id', requireBlockWriteAccess, async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const existingBlock = await prisma.block.findUnique({
      where: { id },
    });

    if (!existingBlock) {
      res.status(404).json({
        success: false,
        message: 'Hostel block not found.',
      });
      return;
    }

    // Dependency check 1: Ensure no student records are allocated to this block
    const dependentStudentCount = await prisma.student.count({
      where: {
        OR: [
          { blockName: existingBlock.name },
          { blockName: existingBlock.code },
        ],
      },
    });

    // Dependency check 2: Ensure no rooms are configured for this block
    const dependentRoomCount = await prisma.room.count({
      where: { blockId: existingBlock.id },
    });

    if (dependentStudentCount > 0 || dependentRoomCount > 0) {
      const reasons: string[] = [];
      if (dependentStudentCount > 0) {
        reasons.push(`${dependentStudentCount} student record(s)`);
      }
      if (dependentRoomCount > 0) {
        reasons.push(`${dependentRoomCount} configured room(s)`);
      }

      // Record attempted deletion audit
      await auditService.recordLog({
        actorId: req.managementUser!.id,
        actorRole: req.managementUser!.role,
        action: 'BLOCK_DELETION_ATTEMPTED',
        actionType: 'BLOCK_MANAGEMENT',
        entity: 'Block',
        entityId: existingBlock.id,
        description: `Blocked deletion of '${existingBlock.name}' (${existingBlock.code}): ${reasons.join(' and ')} linked`,
      }).catch(() => {});

      res.status(409).json({
        success: false,
        message: `Cannot delete block '${existingBlock.name}' (${existingBlock.code}) because ${reasons.join(' and ')} are assigned to it. Reassign or remove dependent records before deleting.`,
        dependentCount: dependentStudentCount + dependentRoomCount,
        dependentStudentCount,
        dependentRoomCount,
      });
      return;
    }

    // Safe deletion in transaction with audit log
    await prisma.$transaction(async (tx) => {
      await tx.block.delete({
        where: { id },
      });

      await auditService.recordLog(
        {
          actorId: req.managementUser!.id,
          actorRole: req.managementUser!.role,
          action: 'BLOCK_DELETED',
          actionType: 'BLOCK_MANAGEMENT',
          entity: 'Block',
          entityId: existingBlock.id,
          previousState: {
            name: existingBlock.name,
            code: existingBlock.code,
            status: existingBlock.status,
          },
          description: `Deleted block '${existingBlock.name}' (${existingBlock.code})`,
        },
        tx as any,
        false
      );
    });

    // Real-time SSE dispatch
    complaintEventsService.emitManagementDashboardUpdate({
      type: 'BLOCK_DELETED',
      timestamp: new Date().toISOString(),
      details: {
        blockId: existingBlock.id,
        code: existingBlock.code,
        name: existingBlock.name,
      },
    });

    res.status(200).json({
      success: true,
      message: `Block '${existingBlock.name}' (${existingBlock.code}) deleted successfully.`,
      deletedId: id,
    });
  } catch (error) {
    console.error('Error deleting block:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete block.',
    });
  }
});

/**
 * POST /api/management/blocks/import-excel
 * Bulk imports blocks, rooms, and bed capacities from the Excel setup template
 */
router.post(
  '/import-excel',
  requireBlockWriteAccess,
  upload.single('file'),
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      if (!req.file) {
        res.status(400).json({ success: false, message: 'Please upload an Excel (.xlsx or .xls) file.' });
        return;
      }

      const actor = {
        id: req.managementUser?.id || 'system',
        username: req.managementUser?.name || req.managementUser?.jntuNo || 'Admin',
        role: req.managementUser?.role || 'ADMIN',
      };

      const result = await facilityImporterService.importFacilityExcel(
        req.file.buffer,
        req.file.originalname,
        actor
      );

      res.status(200).json(result);
    } catch (err: any) {
      console.error('Facility Excel import error:', err);
      res.status(400).json({
        success: false,
        message: err.message || 'Failed to import facility Excel template.',
      });
    }
  }
);

/**
 * GET /api/management/blocks/:id/floors
 * Returns floors (persisted Floor records merged with room.floor groups),
 * each floor's rooms with active occupants and maintenance/complaint history.
 */
router.get('/:id/floors', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const block = await prisma.block.findUnique({ where: { id } });
    if (!block) {
      res.status(404).json({ success: false, message: 'Hostel block not found.' });
      return;
    }

    const [dbFloors, dbRooms, complaints] = await Promise.all([
      prisma.floor.findMany({
        where: { blockId: id },
        orderBy: { floorNumber: 'asc' },
      }),
      prisma.room.findMany({
        where: { blockId: id },
        include: {
          allocations: {
            where: { status: 'ACTIVE' },
            include: {
              student: {
                select: {
                  id: true,
                  name: true,
                  jntuNo: true,
                  email: true,
                },
              },
            },
            orderBy: { bedNumber: 'asc' },
          },
        },
        orderBy: [{ floor: 'asc' }, { roomNumber: 'asc' }],
      }),
      prisma.complaint.findMany({
        where: {
          OR: [
            { location: { contains: block.name, mode: 'insensitive' } },
            { location: { contains: block.code, mode: 'insensitive' } },
            { student: { blockName: { equals: block.name, mode: 'insensitive' } } },
          ],
        },
        include: {
          student: {
            select: { name: true, jntuNo: true, roomNumber: true, blockName: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 250,
      }),
    ]);

    const floorMap = new Map<
      number,
      {
        id: string;
        blockId: string;
        name: string;
        floorNumber: number;
        areaSqft: number | null;
        emergencyExits: number | null;
        status: string;
        lastInspectedAt: Date | null;
        floorPlanImage: string | null;
        cctvCount: number | null;
        isPersisted: boolean;
        rooms: any[];
      }
    >();

    for (const f of dbFloors) {
      floorMap.set(f.floorNumber, {
        id: f.id,
        blockId: f.blockId,
        name: f.name,
        floorNumber: f.floorNumber,
        areaSqft: f.areaSqft,
        emergencyExits: f.emergencyExits,
        status: f.status,
        lastInspectedAt: f.lastInspectedAt,
        floorPlanImage: f.floorPlanImage,
        cctvCount: f.cctvCount,
        isPersisted: true,
        rooms: [],
      });
    }

    for (const room of dbRooms) {
      const floorNum = room.floor ?? 1;
      if (!floorMap.has(floorNum)) {
        floorMap.set(floorNum, {
          id: `virtual-floor-${floorNum}`,
          blockId: id,
          name: getDefaultFloorName(floorNum),
          floorNumber: floorNum,
          areaSqft: null,
          emergencyExits: null,
          status: 'ACTIVE',
          lastInspectedAt: null,
          floorPlanImage: null,
          cctvCount: null,
          isPersisted: false,
          rooms: [],
        });
      }

      const activeOccupants = room.allocations.map((alloc) => ({
        allocationId: alloc.id,
        studentId: alloc.student.id,
        name: alloc.student.name,
        jntuNo: alloc.student.jntuNo,
        email: alloc.student.email,
        bedNumber: alloc.bedNumber,
        allocatedAt: alloc.allocatedAt,
      }));

      const roomNumLower = room.roomNumber.toLowerCase();
      const roomComplaints = complaints.filter((c) => {
        const loc = (c.location || '').toLowerCase();
        const studentRoom = (c.student?.roomNumber || '').toLowerCase();
        return studentRoom === roomNumLower || loc.includes(roomNumLower);
      });

      const hasOpenIssue = roomComplaints.some((c) =>
        ['OPEN', 'ASSIGNED', 'IN_PROGRESS'].includes(c.status)
      );

      const occupancy = activeOccupants.length;
      const availableBeds = Math.max(0, room.capacity - occupancy);

      floorMap.get(floorNum)!.rooms.push({
        id: room.id,
        blockId: room.blockId,
        roomNumber: room.roomNumber,
        floor: floorNum,
        roomType: room.roomType || 'Non-AC Room (2 Sharing)',
        capacity: room.capacity,
        status: room.status,
        occupancy,
        availableBeds,
        hasOpenIssue,
        activeOccupants,
        maintenanceHistory: roomComplaints.slice(0, 15).map((c) => ({
          id: c.id,
          ticketNumber: c.ticketNumber,
          title: c.title,
          category: c.category,
          priority: c.priority,
          status: c.status,
          createdAt: c.createdAt,
          resolvedAt: c.resolvedAt,
          reportedBy: c.student?.name || null,
        })),
      });
    }

    const floors = Array.from(floorMap.values()).sort((a, b) => a.floorNumber - b.floorNumber);

    res.status(200).json({
      success: true,
      block,
      floors,
    });
  } catch (error) {
    console.error('Error retrieving block floors:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve block floors and rooms.',
    });
  }
});

/**
 * POST /api/management/blocks/:id/floors
 * Creates a new floor in a block (Admin / Main Warden only).
 */
router.post(
  '/:id/floors',
  requireBlockWriteAccess,
  upload.single('floorPlan'),
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const {
        name,
        floorNumber,
        areaSqft,
        emergencyExits,
        status = 'ACTIVE',
        lastInspectedAt,
        cctvCount,
        floorPlanImage,
      } = req.body;

      const block = await prisma.block.findUnique({ where: { id } });
      if (!block) {
        res.status(404).json({ success: false, message: 'Hostel block not found.' });
        return;
      }

      if (!name || typeof name !== 'string' || name.trim().length < 1) {
        res.status(400).json({ success: false, message: 'Floor name is required.' });
        return;
      }

      const existingFloors = await prisma.floor.findMany({
        where: { blockId: id },
        select: { floorNumber: true },
      });
      const existingRooms = await prisma.room.findMany({
        where: { blockId: id },
        select: { floor: true },
      });
      const usedNumbers = new Set<number>([
        ...existingFloors.map((f) => f.floorNumber),
        ...existingRooms.map((r) => r.floor ?? 1),
      ]);

      let resolvedFloorNumber =
        floorNumber !== undefined && floorNumber !== '' && !Number.isNaN(Number(floorNumber))
          ? Number(floorNumber)
          : inferFloorNumberFromName(name, usedNumbers.size > 0 ? Math.max(...usedNumbers) + 1 : 0);

      while (usedNumbers.has(resolvedFloorNumber)) {
        resolvedFloorNumber += 1;
      }

      const normalizedStatus = status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
      const resolvedImage = req.file
        ? `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`
        : typeof floorPlanImage === 'string' && floorPlanImage.trim()
        ? floorPlanImage.trim()
        : null;

      const created = await prisma.floor.create({
        data: {
          blockId: id,
          name: name.trim(),
          floorNumber: resolvedFloorNumber,
          areaSqft: areaSqft !== undefined && areaSqft !== '' ? Number(areaSqft) : null,
          emergencyExits: emergencyExits !== undefined && emergencyExits !== '' ? Number(emergencyExits) : null,
          status: normalizedStatus,
          lastInspectedAt: lastInspectedAt ? new Date(lastInspectedAt) : null,
          floorPlanImage: resolvedImage,
          cctvCount: cctvCount !== undefined && cctvCount !== '' ? Number(cctvCount) : null,
        },
      });

      complaintEventsService.emitManagementDashboardUpdate({
        type: 'BLOCK_UPDATED',
        timestamp: new Date().toISOString(),
        details: { blockId: id },
      });

      res.status(201).json({
        success: true,
        message: `Floor '${created.name}' created successfully.`,
        floor: created,
      });
    } catch (error: any) {
      console.error('Error creating floor:', error);
      res.status(500).json({
        success: false,
        message: error?.message || 'Failed to create floor.',
      });
    }
  }
);

/**
 * PUT /api/management/blocks/:id/floors/:floorId
 * Updates a persisted floor (Admin / Main Warden only).
 */
router.put(
  '/:id/floors/:floorId',
  requireBlockWriteAccess,
  upload.single('floorPlan'),
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const { id, floorId } = req.params;
      const { name, areaSqft, emergencyExits, status, lastInspectedAt, cctvCount } = req.body;

      const existing = await prisma.floor.findFirst({
        where: { id: floorId, blockId: id },
      });
      if (!existing) {
        res.status(404).json({ success: false, message: 'Floor not found.' });
        return;
      }

      const resolvedImage = req.file
        ? `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`
        : undefined;

      const updated = await prisma.floor.update({
        where: { id: floorId },
        data: {
          name: typeof name === 'string' && name.trim() ? name.trim() : undefined,
          areaSqft: areaSqft !== undefined ? (areaSqft === '' ? null : Number(areaSqft)) : undefined,
          emergencyExits:
            emergencyExits !== undefined ? (emergencyExits === '' ? null : Number(emergencyExits)) : undefined,
          status: status === 'INACTIVE' ? 'INACTIVE' : status === 'ACTIVE' ? 'ACTIVE' : undefined,
          lastInspectedAt:
            lastInspectedAt !== undefined ? (lastInspectedAt ? new Date(lastInspectedAt) : null) : undefined,
          cctvCount: cctvCount !== undefined ? (cctvCount === '' ? null : Number(cctvCount)) : undefined,
          floorPlanImage: resolvedImage,
        },
      });

      complaintEventsService.emitManagementDashboardUpdate({
        type: 'BLOCK_UPDATED',
        timestamp: new Date().toISOString(),
        details: { blockId: id },
      });

      res.status(200).json({
        success: true,
        message: `Floor '${updated.name}' updated.`,
        floor: updated,
      });
    } catch (error) {
      console.error('Error updating floor:', error);
      res.status(500).json({ success: false, message: 'Failed to update floor.' });
    }
  }
);

/**
 * DELETE /api/management/blocks/:id/floors/:floorId
 * Deletes a persisted floor if it has no rooms (Admin / Main Warden only).
 */
router.delete(
  '/:id/floors/:floorId',
  requireBlockWriteAccess,
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const { id, floorId } = req.params;
      const existing = await prisma.floor.findFirst({
        where: { id: floorId, blockId: id },
      });
      if (!existing) {
        res.status(404).json({ success: false, message: 'Floor not found.' });
        return;
      }

      const roomCount = await prisma.room.count({
        where: { blockId: id, floor: existing.floorNumber },
      });
      if (roomCount > 0) {
        res.status(409).json({
          success: false,
          message: `Cannot delete '${existing.name}' because it contains ${roomCount} room(s).`,
        });
        return;
      }

      await prisma.floor.delete({ where: { id: floorId } });

      complaintEventsService.emitManagementDashboardUpdate({
        type: 'BLOCK_UPDATED',
        timestamp: new Date().toISOString(),
        details: { blockId: id },
      });

      res.status(200).json({
        success: true,
        message: `Floor '${existing.name}' deleted.`,
      });
    } catch (error) {
      console.error('Error deleting floor:', error);
      res.status(500).json({ success: false, message: 'Failed to delete floor.' });
    }
  }
);

/**
 * POST /api/management/blocks/:id/floors/:floorNumber/rooms
 * Batch-creates one or more rooms on a floor (Admin / Main Warden only).
 */
router.post(
  '/:id/floors/:floorNumber/rooms',
  requireBlockWriteAccess,
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const { id, floorNumber } = req.params;
      const { roomPrefix = '', startNumber, endNumber, roomType, capacity } = req.body;

      const block = await prisma.block.findUnique({ where: { id } });
      if (!block) {
        res.status(404).json({ success: false, message: 'Hostel block not found.' });
        return;
      }

      const parsedFloor = Number(floorNumber);
      if (!Number.isInteger(parsedFloor) || parsedFloor < 0) {
        res.status(400).json({ success: false, message: 'Invalid floor number.' });
        return;
      }

      const startStr = String(startNumber ?? '').trim();
      if (!startStr || !/^\d+$/.test(startStr)) {
        res.status(400).json({ success: false, message: 'Start Number must be a valid non-negative integer.' });
        return;
      }

      const endStr = endNumber !== undefined && String(endNumber).trim() !== '' ? String(endNumber).trim() : startStr;
      if (!/^\d+$/.test(endStr)) {
        res.status(400).json({ success: false, message: 'End Number must be a valid non-negative integer.' });
        return;
      }

      const start = Number(startStr);
      const end = Number(endStr);
      if (end < start) {
        res.status(400).json({ success: false, message: 'End Number cannot be less than Start Number.' });
        return;
      }
      if (end - start + 1 > 100) {
        res.status(400).json({ success: false, message: 'Cannot create more than 100 rooms in a single batch.' });
        return;
      }
      if (!roomType || typeof roomType !== 'string' || !roomType.trim()) {
        res.status(400).json({ success: false, message: 'Room Type is required.' });
        return;
      }

      const resolvedCapacity =
        capacity !== undefined && Number.isInteger(Number(capacity)) && Number(capacity) >= 1
          ? Number(capacity)
          : inferCapacityFromRoomType(roomType);

      const padWidth = startStr.length;
      const prefix = String(roomPrefix || '').trim().toUpperCase();
      const candidateNumbers: string[] = [];
      for (let n = start; n <= end; n++) {
        candidateNumbers.push(`${prefix}${String(n).padStart(padWidth, '0')}`);
      }

      const existing = await prisma.room.findMany({
        where: { blockId: id, roomNumber: { in: candidateNumbers } },
        select: { roomNumber: true },
      });
      const existingSet = new Set(existing.map((r) => r.roomNumber.toUpperCase()));
      const toCreate = candidateNumbers.filter((rn) => !existingSet.has(rn.toUpperCase()));

      if (toCreate.length === 0) {
        res.status(409).json({
          success: false,
          message: 'All specified room numbers already exist in this block.',
        });
        return;
      }

      await prisma.$transaction(
        toCreate.map((rn) =>
          prisma.room.create({
            data: {
              blockId: id,
              roomNumber: rn,
              floor: parsedFloor,
              roomType: roomType.trim(),
              capacity: resolvedCapacity,
              status: 'ACTIVE',
            },
          })
        )
      );

      complaintEventsService.emitManagementDashboardUpdate({
        type: 'BLOCK_UPDATED',
        timestamp: new Date().toISOString(),
        details: { blockId: id },
      });

      res.status(201).json({
        success: true,
        message: `Created ${toCreate.length} room(s)${existingSet.size > 0 ? ` (${existingSet.size} skipped as duplicates)` : ''}.`,
        createdCount: toCreate.length,
        skippedCount: existingSet.size,
      });
    } catch (error: any) {
      console.error('Error batch-creating rooms:', error);
      res.status(500).json({
        success: false,
        message: error?.message || 'Failed to create rooms.',
      });
    }
  }
);

/**
 * PUT /api/management/blocks/:id/rooms/bulk-update
 * Bulk updates roomType (and inferred capacity) for selected rooms (Admin / Main Warden only).
 */
router.put(
  '/:id/rooms/bulk-update',
  requireBlockWriteAccess,
  async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const { roomIds, roomType, capacity } = req.body;

      if (!Array.isArray(roomIds) || roomIds.length === 0) {
        res.status(400).json({ success: false, message: 'Please select at least one room to update.' });
        return;
      }
      if (!roomType || typeof roomType !== 'string' || !roomType.trim()) {
        res.status(400).json({ success: false, message: 'Please select a new Room Type.' });
        return;
      }

      const resolvedCapacity =
        capacity !== undefined && Number.isInteger(Number(capacity)) && Number(capacity) >= 1
          ? Number(capacity)
          : inferCapacityFromRoomType(roomType);

      const rooms = await prisma.room.findMany({
        where: { id: { in: roomIds }, blockId: id },
        include: { allocations: { where: { status: 'ACTIVE' } } },
      });

      if (rooms.length === 0) {
        res.status(404).json({ success: false, message: 'No matching rooms found in this block.' });
        return;
      }

      const conflicting = rooms.find((r) => r.allocations.length > resolvedCapacity);
      if (conflicting) {
        res.status(400).json({
          success: false,
          message: `Room ${conflicting.roomNumber} has ${conflicting.allocations.length} active residents, which exceeds capacity ${resolvedCapacity}.`,
        });
        return;
      }

      await prisma.$transaction(
        rooms.map((r) =>
          prisma.room.update({
            where: { id: r.id },
            data: {
              roomType: roomType.trim(),
              capacity: resolvedCapacity,
            },
          })
        )
      );

      complaintEventsService.emitManagementDashboardUpdate({
        type: 'BLOCK_UPDATED',
        timestamp: new Date().toISOString(),
        details: { blockId: id },
      });

      res.status(200).json({
        success: true,
        message: `Updated ${rooms.length} room(s) to '${roomType.trim()}'.`,
        updatedCount: rooms.length,
      });
    } catch (error) {
      console.error('Error bulk-updating rooms:', error);
      res.status(500).json({ success: false, message: 'Failed to bulk update rooms.' });
    }
  }
);

export default router;
