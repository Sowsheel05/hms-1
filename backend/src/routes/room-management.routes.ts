import { Router, Response } from 'express';
import * as XLSX from 'xlsx';
import { prisma } from '../services/prisma.service';
import {
  authenticateManagement,
  AuthenticatedManagementRequest,
} from '../middleware/management.middleware';
import { complaintEventsService } from '../services/events.service';
import { monthlyFeeService } from '../services/monthly-fee.service';

import {
  resolveEffectiveScope,
  buildBlockScopeCondition,
  buildRoomScopeCondition,
  buildRoomAllocationScopeCondition,
  buildStudentScopeCondition,
} from '../utils/hostel-scope.utils';

const roomManagementRouter = Router();
const roomAllocationRouter = Router();

// All room management routes require authoritative management access
roomManagementRouter.use(authenticateManagement);
roomAllocationRouter.use(authenticateManagement);

export const formatRoomTypeClean = (roomType?: string | null): string => {
  if (!roomType) return 'Standard Room';
  return roomType.trim();
};

/**
 * Extract numeric member sharing capacity from roomType string (BUG-101).
 * e.g., '6 Sharing Room', '6 Sharing', '6 Members', '6 Seater' -> 6
 * 'Single Room' -> 1, 'Double Room' -> 2, etc.
 */
export const extractSharingCapacityFromRoomType = (roomType?: string | null): number | null => {
  if (!roomType || typeof roomType !== 'string') return null;
  const str = roomType.trim().toLowerCase();
  if (/\bsingle\b/i.test(str)) return 1;
  if (/\bdouble\b/i.test(str)) return 2;
  if (/\btriple\b/i.test(str)) return 3;
  if (/\bquad(?:ruple)?\b/i.test(str)) return 4;

  const match = str.match(/(\d+)\s*(?:-|–)?\s*(?:sharing|share|seater|seat|member|person|occupant|bed)/i)
    || str.match(/^(\d+)\s*sharing/i)
    || str.match(/sharing\s*[:=-]?\s*(\d+)/i)
    || str.match(/^(\d+)\s*room/i);
  if (match && match[1]) {
    const parsed = parseInt(match[1], 10);
    if (!isNaN(parsed) && parsed > 0) return parsed;
  }
  return null;
};

// =========================================================================
//                          ROOM MANAGEMENT ROUTES
// =========================================================================

/**
 * GET /api/management/rooms
 * Retrieves all rooms with computed occupancy, available beds, occupant lists, and filtering
 */
roomManagementRouter.get('/', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { blockId, block, status, occupancy, search, roomNumber, gender } = req.query;

    const whereClause: any = {};

    // Authoritative Hostel Scoping (Boys vs Girls segregation)
    const effectiveScope = resolveEffectiveScope(req.managementUser?.hostelScope, gender as string);
    const scopeBlockCond = buildBlockScopeCondition(effectiveScope);
    if (scopeBlockCond) {
      whereClause.block = scopeBlockCond;
    }

    // Block filter (by ID or code/name)
    if (typeof blockId === 'string' && blockId.trim()) {
      whereClause.blockId = blockId.trim();
    } else if (typeof block === 'string' && block.trim() && block.trim().toUpperCase() !== 'ALL') {
      const bTerm = block.trim();
      const explicitBlockFilter = {
        OR: [
          { id: bTerm },
          { code: { equals: bTerm, mode: 'insensitive' } },
          { name: { equals: bTerm, mode: 'insensitive' } },
        ],
      };
      whereClause.block = scopeBlockCond
        ? { AND: [scopeBlockCond, explicitBlockFilter] }
        : explicitBlockFilter;
    }

    // Status filter
    if (typeof status === 'string' && status.trim() && status.trim().toUpperCase() !== 'ALL') {
      const normalizedStatus = status.trim().toUpperCase();
      if (['ACTIVE', 'INACTIVE', 'UNDER_MAINTENANCE'].includes(normalizedStatus)) {
        whereClause.status = normalizedStatus;
      }
    }

    // Room number or search
    const searchTerm = typeof roomNumber === 'string' && roomNumber.trim()
      ? roomNumber.trim()
      : typeof search === 'string' && search.trim()
      ? search.trim()
      : null;

    if (searchTerm) {
      whereClause.OR = [
        { roomNumber: { contains: searchTerm, mode: 'insensitive' } },
        { block: { name: { contains: searchTerm, mode: 'insensitive' } } },
        { block: { code: { contains: searchTerm, mode: 'insensitive' } } },
        { roomType: { contains: searchTerm, mode: 'insensitive' } },
      ];
    }

    const rooms = await prisma.room.findMany({
      where: whereClause,
      include: {
        block: {
          select: {
            id: true,
            name: true,
            code: true,
            status: true,
          },
        },
        allocations: {
          where: { status: 'ACTIVE' },
          include: {
            student: {
          select: {
            id: true,
            name: true,
            jntuNo: true,
            email: true,
            isActive: true,
            roomNumber: true,
            blockName: true,
            bedNumber: true,
            allocationStatus: true,
          },
            },
          },
          orderBy: { bedNumber: 'asc' },
        },
      },
      orderBy: [
        { block: { name: 'asc' } },
        { floor: 'asc' },
        { roomNumber: 'asc' },
      ],
    });

    // Compute occupancy & available beds (deduplicate by studentId and filter stale allocations)
    const formattedRooms = rooms.map((room) => {
      const seenStudentIds = new Set<string>();
      const consistentAllocations = room.allocations.filter((alloc) => {
        if (seenStudentIds.has(alloc.student.id)) return false;
        if (alloc.student.roomNumber && alloc.student.roomNumber !== room.roomNumber) return false;
        seenStudentIds.add(alloc.student.id);
        return true;
      });

      const activeOccupants = consistentAllocations.map((alloc) => ({
        allocationId: alloc.id,
        studentId: alloc.student.id,
        name: alloc.student.name,
        jntuNo: alloc.student.jntuNo,
        email: alloc.student.email,
        bedNumber: alloc.bedNumber,
        allocatedAt: alloc.allocatedAt,
      }));

      const activeCount = Math.min(activeOccupants.length, room.capacity);
      const availableBeds = Math.max(0, room.capacity - activeCount);
      const occupancyStatus =
        activeCount >= room.capacity
          ? 'Occupied'
          : activeCount > 0
          ? 'Partially Occupied'
          : 'Vacant';

      return {
        id: room.id,
        blockId: room.blockId,
        block: room.block,
        roomNumber: room.roomNumber,
        floor: room.floor,
        roomType: formatRoomTypeClean(room.roomType),
        capacity: room.capacity,
        status: room.status,
        occupancy: activeCount,
        availableBeds,
        occupancyStatus,
        activeOccupants,
        allocations: consistentAllocations.map((alloc) => ({
          id: alloc.id,
          bedNumber: alloc.bedNumber,
          status: alloc.status,
          allocatedAt: alloc.allocatedAt,
          student: {
            id: alloc.student.id,
            name: alloc.student.name,
            jntuNo: alloc.student.jntuNo,
            email: alloc.student.email,
            isActive: alloc.student.isActive,
          },
        })),
        createdAt: room.createdAt,
        updatedAt: room.updatedAt,
      };
    });

    // Filter by occupancy status if requested
    let finalRooms = formattedRooms;
    if (typeof occupancy === 'string' && occupancy.trim() && occupancy.trim().toUpperCase() !== 'ALL') {
      const occFilter = occupancy.trim().toUpperCase();
      if (occFilter === 'OCCUPIED') {
        finalRooms = formattedRooms.filter((r) => r.occupancy >= r.capacity);
      } else if (occFilter === 'PARTIALLY_OCCUPIED') {
        finalRooms = formattedRooms.filter((r) => r.occupancy > 0 && r.occupancy < r.capacity);
      } else if (occFilter === 'VACANT') {
        finalRooms = formattedRooms.filter((r) => r.occupancy === 0);
      }
    }

    // Summary statistics from PostgreSQL data
    const totalRooms = formattedRooms.length;
    const occupiedRooms = formattedRooms.filter((r) => r.occupancy >= r.capacity).length;
    const partiallyOccupiedRooms = formattedRooms.filter((r) => r.occupancy > 0 && r.occupancy < r.capacity).length;
    const vacantRooms = formattedRooms.filter((r) => r.occupancy === 0).length;
    const totalCapacity = formattedRooms.reduce((acc, r) => acc + r.capacity, 0);
    const allocatedBeds = formattedRooms.reduce((acc, r) => acc + r.occupancy, 0);

    res.status(200).json({
      success: true,
      count: finalRooms.length,
      summary: {
        totalRooms,
        occupiedRooms,
        partiallyOccupiedRooms,
        vacantRooms,
        totalCapacity,
        allocatedBeds,
      },
      rooms: finalRooms,
    });
  } catch (error) {
    console.error('Error retrieving rooms:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve rooms. Please try again.',
    });
  }
});

/**
 * GET /api/management/rooms/export-excel
 * Exports the entire hostel floor plan to an authoritative multi-sheet Excel spreadsheet
 */
roomManagementRouter.get('/export-excel', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const rooms = await prisma.room.findMany({
      include: {
        block: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
        allocations: {
          where: { status: 'ACTIVE' },
          include: {
            student: {
              select: {
                id: true,
                name: true,
                jntuNo: true,
                email: true,
                role: true,
                allocationStatus: true,
                blockName: true,
                floorName: true,
                roomNumber: true,
                bedNumber: true,
                roomType: true,
                isActive: true,
              },
            },
          },
          orderBy: { bedNumber: 'asc' },
        },
      },
      orderBy: [
        { floor: 'asc' },
        { roomNumber: 'asc' },
      ],
    });

    const getFloorLabel = (floor: number | null, roomNum: string): string => {
      if (floor === 1 || (floor == null && roomNum.startsWith('1') && roomNum !== '109')) return 'First Floor';
      if (floor === 2 || (floor == null && roomNum.startsWith('2') && roomNum !== '208')) return 'Second Floor';
      if (floor === 3 || (floor == null && (roomNum.startsWith('3') || roomNum === '109' || roomNum === '208'))) return 'Third Floor';
      return floor ? `Floor ${floor}` : 'First Floor';
    };

    const formatRoomTypeClean = (roomType?: string | null): string => {
      if (!roomType) return 'Standard Room';
      let clean = roomType
        .replace(/\bNon-AC\s*/gi, '')
        .replace(/\bAC\s*/gi, '')
        .trim();
      const m = clean.match(/^Room\s*\(([^)]+)\)$/i);
      if (m) return `${m[1]} Room`;
      return clean || 'Standard Room';
    };

    // Sheet 1: Floor Plan Summary
    const summaryRows = rooms.map((r, idx) => {
      const activeAllocations = r.allocations || [];
      const occupantsCount = activeAllocations.length;
      const availableBeds = Math.max(0, r.capacity - occupantsCount);
      const occupancyStatus =
        occupantsCount >= r.capacity
          ? `Full (${occupantsCount}/${r.capacity})`
          : occupantsCount > 0
          ? `Partially Occupied (${occupantsCount}/${r.capacity})`
          : `Vacant (0/${r.capacity})`;

      const residentNames = activeAllocations
        .map((a, i) => `${a.student.name} (${a.bedNumber || `Bed-${i + 1}`})`)
        .join(', ');

      const residentRolls = activeAllocations
        .map((a) => a.student.jntuNo)
        .join(', ');

      return {
        'S.No': idx + 1,
        'Block': r.block?.name || 'Campusly Hostel',
        'Floor': getFloorLabel(r.floor, r.roomNumber),
        'Floor Number': r.floor ?? 1,
        'Room Number': r.roomNumber,
        'Room Type': formatRoomTypeClean(r.roomType),
        'Bed Capacity': r.capacity,
        'Allocated Beds': occupantsCount,
        'Available Beds': availableBeds,
        'Occupancy Status': occupancyStatus,
        'Allocated Residents': residentNames || 'None (Vacant)',
        'Roll / JNTU Numbers': residentRolls || '—',
      };
    });

    // Sheet 2: All Allocated Students (Bed-by-Bed Directory)
    let studentIndex = 1;
    const studentRows: any[] = [];
    rooms.forEach((r) => {
      const floorName = getFloorLabel(r.floor, r.roomNumber);
      const blockName = r.block?.name || 'Campusly Hostel';
      (r.allocations || []).forEach((a) => {
        studentRows.push({
          'S.No': studentIndex++,
          'Block': blockName,
          'Floor': floorName,
          'Room Number': r.roomNumber,
          'Bed Number': a.bedNumber || 'Bed',
          'Student Name': a.student.name,
          'Roll / JNTU No': a.student.jntuNo,
          'Email': a.student.email,
          'Room Type': formatRoomTypeClean(r.roomType),
          'Allocation Status': a.status,
          'Allocated Date': a.allocatedAt ? new Date(a.allocatedAt).toLocaleDateString('en-IN') : '—',
        });
      });
    });

    // Helper for Floor-Specific Sheets
    const createFloorRows = (floorNum: number) => {
      let fIndex = 1;
      const rows: any[] = [];
      const floorRooms = rooms.filter((r) => {
        if (floorNum === 1) return (r.floor === 1 || (r.floor == null && r.roomNumber.startsWith('1') && r.roomNumber !== '109')) && r.roomNumber !== '208';
        if (floorNum === 2) return (r.floor === 2 || (r.floor == null && r.roomNumber.startsWith('2') && r.roomNumber !== '208'));
        if (floorNum === 3) return (r.floor === 3 || (r.floor == null && (r.roomNumber.startsWith('3') || r.roomNumber === '109' || r.roomNumber === '208')));
        return r.floor === floorNum;
      });

      floorRooms.forEach((r) => {
        const blockName = r.block?.name || 'Campusly Hostel';
        if (!r.allocations || r.allocations.length === 0) {
          rows.push({
            'S.No': fIndex++,
            'Block': blockName,
            'Room Number': r.roomNumber,
            'Room Type': formatRoomTypeClean(r.roomType),
            'Bed Number': '—',
            'Resident Name': 'Vacant',
            'Roll / JNTU No': '—',
            'Email': '—',
            'Capacity': r.capacity,
            'Status': 'Vacant',
          });
        } else {
          r.allocations.forEach((a) => {
            rows.push({
              'S.No': fIndex++,
              'Block': blockName,
              'Room Number': r.roomNumber,
              'Room Type': formatRoomTypeClean(r.roomType),
              'Bed Number': a.bedNumber || 'Bed',
              'Resident Name': a.student.name,
              'Roll / JNTU No': a.student.jntuNo,
              'Email': a.student.email,
              'Capacity': r.capacity,
              'Status': 'Allocated',
            });
          });
        }
      });
      return rows;
    };

    const workbook = XLSX.utils.book_new();

    // 1. Summary Sheet
    const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
    summarySheet['!cols'] = [
      { wch: 6 },
      { wch: 18 },
      { wch: 15 },
      { wch: 14 },
      { wch: 14 },
      { wch: 28 },
      { wch: 14 },
      { wch: 15 },
      { wch: 14 },
      { wch: 22 },
      { wch: 55 },
      { wch: 35 },
    ];
    XLSX.utils.book_append_sheet(workbook, summarySheet, 'Floor Plan Overview');

    // 2. All Students Sheet
    const studentSheet = XLSX.utils.json_to_sheet(studentRows);
    studentSheet['!cols'] = [
      { wch: 6 },
      { wch: 18 },
      { wch: 15 },
      { wch: 14 },
      { wch: 12 },
      { wch: 26 },
      { wch: 18 },
      { wch: 32 },
      { wch: 28 },
      { wch: 18 },
      { wch: 16 },
    ];
    XLSX.utils.book_append_sheet(workbook, studentSheet, 'Student Allocations');

    // 3. Floor Sheets
    const f1Rows = createFloorRows(1);
    if (f1Rows.length > 0) {
      const f1Sheet = XLSX.utils.json_to_sheet(f1Rows);
      f1Sheet['!cols'] = [{ wch: 6 }, { wch: 18 }, { wch: 14 }, { wch: 28 }, { wch: 12 }, { wch: 26 }, { wch: 18 }, { wch: 32 }, { wch: 10 }, { wch: 14 }];
      XLSX.utils.book_append_sheet(workbook, f1Sheet, 'First Floor');
    }

    const f2Rows = createFloorRows(2);
    if (f2Rows.length > 0) {
      const f2Sheet = XLSX.utils.json_to_sheet(f2Rows);
      f2Sheet['!cols'] = [{ wch: 6 }, { wch: 18 }, { wch: 14 }, { wch: 28 }, { wch: 12 }, { wch: 26 }, { wch: 18 }, { wch: 32 }, { wch: 10 }, { wch: 14 }];
      XLSX.utils.book_append_sheet(workbook, f2Sheet, 'Second Floor');
    }

    const f3Rows = createFloorRows(3);
    if (f3Rows.length > 0) {
      const f3Sheet = XLSX.utils.json_to_sheet(f3Rows);
      f3Sheet['!cols'] = [{ wch: 6 }, { wch: 18 }, { wch: 14 }, { wch: 28 }, { wch: 12 }, { wch: 26 }, { wch: 18 }, { wch: 32 }, { wch: 10 }, { wch: 14 }];
      XLSX.utils.book_append_sheet(workbook, f3Sheet, 'Third Floor');
    }

    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    const todayStr = new Date().toISOString().slice(0, 10);
    const filename = `hostel_entire_floor_plan_${todayStr}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (error) {
    console.error('Error exporting floor plan to Excel:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to export floor plan to Excel. Please try again.',
    });
  }
});

/**
 * GET /api/management/rooms/:id
 * Retrieves a single room with full allocation history
 */
roomManagementRouter.get('/:id', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const room = await prisma.room.findUnique({
      where: { id },
      include: {
        block: true,
        allocations: {
          include: {
            student: {
          select: {
            id: true,
            name: true,
            jntuNo: true,
            email: true,
            isActive: true,
            roomNumber: true,
            blockName: true,
            bedNumber: true,
            allocationStatus: true,
          },
            },
          },
          orderBy: { allocatedAt: 'desc' },
        },
      },
    });

    if (!room) {
      res.status(404).json({
        success: false,
        message: `Room with ID '${id}' was not found.`,
      });
      return;
    }

    const activeOccupants = room.allocations
      .filter((a) => a.status === 'ACTIVE')
      .map((alloc) => ({
        allocationId: alloc.id,
        studentId: alloc.student.id,
        name: alloc.student.name,
        jntuNo: alloc.student.jntuNo,
        email: alloc.student.email,
        bedNumber: alloc.bedNumber,
        allocatedAt: alloc.allocatedAt,
      }));

    const activeCount = activeOccupants.length;
    const availableBeds = Math.max(0, room.capacity - activeCount);
    const occupancyStatus =
      activeCount >= room.capacity
        ? 'Occupied'
        : activeCount > 0
        ? 'Partially Occupied'
        : 'Vacant';

    res.status(200).json({
      success: true,
      room: {
        id: room.id,
        blockId: room.blockId,
        block: room.block,
        roomNumber: room.roomNumber,
        floor: room.floor,
        roomType: formatRoomTypeClean(room.roomType),
        capacity: room.capacity,
        status: room.status,
        occupancy: activeCount,
        availableBeds,
        occupancyStatus,
        activeOccupants,
        allocations: room.allocations.filter((a) => a.status === 'ACTIVE').map((alloc) => ({
          id: alloc.id,
          bedNumber: alloc.bedNumber,
          status: alloc.status,
          allocatedAt: alloc.allocatedAt,
          student: {
            id: alloc.student.id,
            name: alloc.student.name,
            jntuNo: alloc.student.jntuNo,
            email: alloc.student.email,
            isActive: alloc.student.isActive,
          },
        })),
        history: room.allocations,
        createdAt: room.createdAt,
        updatedAt: room.updatedAt,
      },
    });
  } catch (error) {
    console.error('Error retrieving room details:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve room details.',
    });
  }
});

/**
 * POST /api/management/rooms
 * Creates a new room under an active block with validation and ActivityLog
 */
roomManagementRouter.post('/', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { blockId, roomNumber, floor, roomType, capacity, status } = req.body;

    // 1. Validate blockId
    if (!blockId || typeof blockId !== 'string' || !blockId.trim()) {
      res.status(400).json({
        success: false,
        message: 'A valid block ID is required.',
      });
      return;
    }

    const block = await prisma.block.findUnique({
      where: { id: blockId.trim() },
    });

    if (!block) {
      res.status(404).json({
        success: false,
        message: `Referenced block '${blockId}' does not exist.`,
      });
      return;
    }

    if (block.status !== 'ACTIVE') {
      res.status(400).json({
        success: false,
        message: `Cannot add rooms to inactive block '${block.name}' (${block.code}).`,
      });
      return;
    }

    // 2. Validate roomNumber
    if (!roomNumber || typeof roomNumber !== 'string' || !roomNumber.trim()) {
      res.status(400).json({
        success: false,
        message: 'Room number is required.',
      });
      return;
    }
    const normalizedRoomNumber = roomNumber.trim();

    // Check uniqueness within block
    const existingRoom = await prisma.room.findUnique({
      where: {
        blockId_roomNumber: {
          blockId: block.id,
          roomNumber: normalizedRoomNumber,
        },
      },
    });

    if (existingRoom) {
      res.status(409).json({
        success: false,
        message: `Room '${normalizedRoomNumber}' already exists in block '${block.name}'.`,
      });
      return;
    }

    // 3. Validate capacity
    const parsedCapacity = Number(capacity);
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1 || parsedCapacity > 10) {
      res.status(400).json({
        success: false,
        message: 'Capacity must be an integer between 1 and 10.',
      });
      return;
    }

    // 3b. Validate bed-to-member capacity configuration (BUG-101)
    const detectedSharing = extractSharingCapacityFromRoomType(roomType);
    if (detectedSharing !== null && detectedSharing !== parsedCapacity) {
      res.status(400).json({
        success: false,
        message: `Invalid bed-to-member capacity configuration: Room is configured with ${parsedCapacity} bed(s) but has a sharing capacity of ${detectedSharing} members. The number of beds must match the sharing capacity.`,
      });
      return;
    }

    // 4. Validate floor
    const parsedFloor = floor !== undefined && floor !== null ? Number(floor) : 1;
    if (isNaN(parsedFloor) || parsedFloor < 0 || parsedFloor > 20) {
      res.status(400).json({
        success: false,
        message: 'Floor must be a valid non-negative number.',
      });
      return;
    }

    // 5. Validate status
    const normalizedStatus = typeof status === 'string' ? status.trim().toUpperCase() : 'ACTIVE';
    if (!['ACTIVE', 'INACTIVE', 'UNDER_MAINTENANCE'].includes(normalizedStatus)) {
      res.status(400).json({
        success: false,
        message: "Status must be 'ACTIVE', 'INACTIVE', or 'UNDER_MAINTENANCE'.",
      });
      return;
    }

    // 6. Create Room and ActivityLog in PostgreSQL Transaction
    const [newRoom] = await prisma.$transaction([
      prisma.room.create({
        data: {
          blockId: block.id,
          roomNumber: normalizedRoomNumber,
          floor: parsedFloor,
          roomType: typeof roomType === 'string' && roomType.trim() ? formatRoomTypeClean(roomType.trim()) : '2 Sharing Room',
          capacity: parsedCapacity,
          status: normalizedStatus,
        },
        include: {
          block: {
            select: { id: true, name: true, code: true, status: true },
          },
        },
      }),
      prisma.activityLog.create({
        data: {
          studentId: req.managementUser!.id,
          actionType: 'ROOM_MANAGEMENT',
          description: `Created room '${normalizedRoomNumber}' in block '${block.name}' with capacity ${parsedCapacity} and status ${normalizedStatus}`,
        },
      }),
    ]);

    // 7. Dispatch SSE
    complaintEventsService.emitManagementDashboardUpdate({
      type: 'ROOM_CREATED',
      timestamp: new Date().toISOString(),
      details: {
        roomId: newRoom.id,
        blockId: block.id,
        roomNumber: newRoom.roomNumber,
        capacity: newRoom.capacity,
      },
    });

    res.status(201).json({
      success: true,
      message: `Room '${newRoom.roomNumber}' created successfully in block '${block.name}'.`,
      room: {
        ...newRoom,
        occupancy: 0,
        availableBeds: newRoom.capacity,
        occupancyStatus: 'Vacant',
        activeOccupants: [],
      },
    });
  } catch (error) {
    console.error('Error creating room:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create room. Please try again.',
    });
  }
});

/**
 * PUT /api/management/rooms/:id
 * Updates an existing room with capacity checks and ActivityLog
 */
roomManagementRouter.put('/:id', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { roomNumber, floor, roomType, capacity, status, blockId } = req.body;

    const existingRoom = await prisma.room.findUnique({
      where: { id },
      include: {
        block: true,
        allocations: { where: { status: 'ACTIVE' } },
      },
    });

    if (!existingRoom) {
      res.status(404).json({
        success: false,
        message: `Room with ID '${id}' does not exist.`,
      });
      return;
    }

    const currentOccupancy = existingRoom.allocations.length;

    // Check capacity reduction
    if (capacity !== undefined) {
      const parsedCapacity = Number(capacity);
      if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1 || parsedCapacity > 10) {
        res.status(400).json({
          success: false,
          message: 'Capacity must be an integer between 1 and 10.',
        });
        return;
      }
      if (parsedCapacity < currentOccupancy) {
        res.status(400).json({
          success: false,
          message: `Cannot set capacity to ${parsedCapacity}. The room currently has ${currentOccupancy} active student allocations. Vacate or reallocate residents first.`,
        });
        return;
      }
    }

    // Validate bed-to-member capacity configuration (BUG-101)
    const targetCapacity = capacity !== undefined ? Number(capacity) : existingRoom.capacity;
    const targetRoomType = roomType !== undefined ? roomType : existingRoom.roomType;
    const detectedSharing = extractSharingCapacityFromRoomType(targetRoomType);
    if (detectedSharing !== null && detectedSharing !== targetCapacity) {
      res.status(400).json({
        success: false,
        message: `Invalid bed-to-member capacity configuration: Room is configured with ${targetCapacity} bed(s) but has a sharing capacity of ${detectedSharing} members. The number of beds must match the sharing capacity.`,
      });
      return;
    }

    // Check block change
    let targetBlockId = existingRoom.blockId;
    if (blockId && blockId !== existingRoom.blockId) {
      const newBlock = await prisma.block.findUnique({ where: { id: blockId } });
      if (!newBlock) {
        res.status(404).json({ success: false, message: 'Target block does not exist.' });
        return;
      }
      if (newBlock.status !== 'ACTIVE') {
        res.status(400).json({ success: false, message: 'Target block is inactive.' });
        return;
      }
      targetBlockId = newBlock.id;
    }

    // Check room number change uniqueness
    if (roomNumber && roomNumber.trim() !== existingRoom.roomNumber) {
      const duplicate = await prisma.room.findUnique({
        where: {
          blockId_roomNumber: {
            blockId: targetBlockId,
            roomNumber: roomNumber.trim(),
          },
        },
      });
      if (duplicate && duplicate.id !== existingRoom.id) {
        res.status(409).json({
          success: false,
          message: `Room '${roomNumber.trim()}' already exists in this block.`,
        });
        return;
      }
    }

    // Validate status
    if (status !== undefined) {
      const normalizedStatus = status.trim().toUpperCase();
      if (!['ACTIVE', 'INACTIVE', 'UNDER_MAINTENANCE'].includes(normalizedStatus)) {
        res.status(400).json({
          success: false,
          message: "Status must be 'ACTIVE', 'INACTIVE', or 'UNDER_MAINTENANCE'.",
        });
        return;
      }
    }

    // Perform update in transaction with ActivityLog
    const [updatedRoom] = await prisma.$transaction([
      prisma.room.update({
        where: { id },
        data: {
          blockId: targetBlockId,
          roomNumber: roomNumber !== undefined ? roomNumber.trim() : undefined,
          floor: floor !== undefined ? Number(floor) : undefined,
          roomType: roomType !== undefined ? formatRoomTypeClean(roomType.trim()) : undefined,
          capacity: capacity !== undefined ? Number(capacity) : undefined,
          status: status !== undefined ? status.trim().toUpperCase() : undefined,
        },
        include: {
          block: { select: { id: true, name: true, code: true, status: true } },
          allocations: {
            where: { status: 'ACTIVE' },
            include: { student: { select: { id: true, name: true, jntuNo: true, email: true } } },
          },
        },
      }),
      prisma.activityLog.create({
        data: {
          studentId: req.managementUser!.id,
          actionType: 'ROOM_MANAGEMENT',
          description: `Updated room '${existingRoom.roomNumber}' (ID: ${id})`,
        },
      }),
    ]);

    complaintEventsService.emitManagementDashboardUpdate({
      type: 'ROOM_UPDATED',
      timestamp: new Date().toISOString(),
      details: { roomId: updatedRoom.id, roomNumber: updatedRoom.roomNumber },
    });

    res.status(200).json({
      success: true,
      message: `Room '${updatedRoom.roomNumber}' updated successfully.`,
      room: {
        ...updatedRoom,
        occupancy: currentOccupancy,
        availableBeds: Math.max(0, updatedRoom.capacity - currentOccupancy),
        occupancyStatus:
          currentOccupancy >= updatedRoom.capacity
            ? 'Occupied'
            : currentOccupancy > 0
            ? 'Partially Occupied'
            : 'Vacant',
      },
    });
  } catch (error) {
    console.error('Error updating room:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update room.',
    });
  }
});

/**
 * DELETE /api/management/rooms/:id
 * Safe deletion: rejects if room has active student allocations
 */
roomManagementRouter.delete('/:id', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const room = await prisma.room.findUnique({
      where: { id },
      include: {
        allocations: { where: { status: 'ACTIVE' } },
        block: true,
      },
    });

    if (!room) {
      res.status(404).json({
        success: false,
        message: `Room with ID '${id}' was not found.`,
      });
      return;
    }

    if (room.allocations.length > 0) {
      res.status(400).json({
        success: false,
        message: `Cannot delete room '${room.roomNumber}' because it currently has ${room.allocations.length} active student allocation(s). Please vacate or reallocate residents before deleting.`,
      });
      return;
    }

    // Delete room and past historical allocations
    await prisma.$transaction([
      prisma.roomAllocation.deleteMany({ where: { roomId: id } }),
      prisma.room.delete({ where: { id } }),
      prisma.activityLog.create({
        data: {
          studentId: req.managementUser!.id,
          actionType: 'ROOM_MANAGEMENT',
          description: `Deleted room '${room.roomNumber}' from block '${room.block.name}'`,
        },
      }),
    ]);

    complaintEventsService.emitManagementDashboardUpdate({
      type: 'ROOM_DELETED',
      timestamp: new Date().toISOString(),
      details: { roomId: id, roomNumber: room.roomNumber },
    });

    res.status(200).json({
      success: true,
      message: `Room '${room.roomNumber}' deleted successfully.`,
      deletedId: id,
    });
  } catch (error) {
    console.error('Error deleting room:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete room. Please try again.',
    });
  }
});

// Helper: decode academic info from JNTU number
function decodeAcademicInfo(jntuNo: string) {
  const clean = (jntuNo || '').trim().toUpperCase();
  let degree = 'B.Tech';
  let department = 'Computer Science & Engineering (CSE)';
  let year = '2nd Year';
  let semester = 'Semester 1';

  if (clean.length >= 8) {
    const yearPrefix = clean.substring(0, 2);
    const branchCode = clean.substring(6, 8);

    const branchMap: Record<string, string> = {
      '44': 'Data Science (CSE-DS)',
      '05': 'Computer Science & Engineering (CSE)',
      '12': 'Information Technology (IT)',
      '04': 'Electronics & Communication (ECE)',
      '02': 'Electrical & Electronics (EEE)',
      '03': 'Mechanical Engineering (MECH)',
      '01': 'Civil Engineering (CIVIL)',
      '42': 'Artificial Intelligence & Machine Learning (CSE-AI&ML)',
    };
    if (branchMap[branchCode]) {
      department = branchMap[branchCode];
    }

    if (yearPrefix === '25') {
      year = '1st Year';
      semester = 'Semester 1';
    } else if (yearPrefix === '24') {
      year = '2nd Year';
      semester = 'Semester 1';
    } else if (yearPrefix === '23') {
      year = '2nd Year';
      semester = 'Semester 1';
    } else if (yearPrefix === '22') {
      year = '3rd Year';
      semester = 'Semester 1';
    } else if (yearPrefix === '21') {
      year = '4th Year';
      semester = 'Semester 2';
    }
  }

  return { degree, department, year, semester };
}

/**
 * GET /api/management/room-allocations/pending
 * Returns pending room allocation requests with student profile, preferences,
 * biometric status, photos, and pagination
 */
roomAllocationRouter.get('/pending', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { search, block, roomType, biometricStatus, branch, gender } = req.query;
    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
    const limit = Math.max(1, Math.min(50, parseInt(req.query.limit as string, 10) || 10));
    const skip = (page - 1) * limit;

    // Authoritative Hostel Scoping (Boys vs Girls segregation)
    const effectiveScope = resolveEffectiveScope(req.managementUser?.hostelScope, gender as string);
    const scopeStudentCond = buildStudentScopeCondition(effectiveScope);

    // Total un-filtered pending count from PostgreSQL within active scope
    const totalPendingCount = await prisma.student.count({
      where: {
        role: 'STUDENT',
        allocationStatus: 'PENDING',
        ...(scopeStudentCond ? scopeStudentCond : {}),
      },
    });

    const andConditions: any[] = [];
    if (scopeStudentCond) {
      andConditions.push(scopeStudentCond);
    }

    if (typeof search === 'string' && search.trim()) {
      const term = search.trim();
      andConditions.push({
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { jntuNo: { contains: term, mode: 'insensitive' } },
          { email: { contains: term, mode: 'insensitive' } },
          {
            hostelApplications: {
              some: {
                OR: [
                  { applicationNumber: { contains: term, mode: 'insensitive' } },
                  { branch: { contains: term, mode: 'insensitive' } },
                  { guardianName: { contains: term, mode: 'insensitive' } },
                  { phone: { contains: term, mode: 'insensitive' } },
                ],
              },
            },
          },
        ],
      });
    }

    if (typeof block === 'string' && block.trim() && block.trim().toUpperCase() !== 'ALL') {
      const bTerm = block.trim();
      const blockSubConditions: any[] = [
        { blockName: { contains: bTerm, mode: 'insensitive' } },
        {
          hostelApplications: {
            some: {
              preferredBlock: { contains: bTerm, mode: 'insensitive' },
            },
          },
        },
      ];

      // Flexible block alias matching (e.g. BH -> Boys, GH -> Girls)
      if (/bh|boy/i.test(bTerm)) {
        blockSubConditions.push(
          { hostelApplications: { some: { preferredBlock: { contains: 'boy', mode: 'insensitive' } } } },
          { hostelApplications: { some: { gender: { equals: 'Male', mode: 'insensitive' } } } }
        );
      } else if (/gh|girl/i.test(bTerm)) {
        blockSubConditions.push(
          { hostelApplications: { some: { preferredBlock: { contains: 'girl', mode: 'insensitive' } } } },
          { hostelApplications: { some: { gender: { equals: 'Female', mode: 'insensitive' } } } }
        );
      }

      andConditions.push({ OR: blockSubConditions });
    }

    if (typeof roomType === 'string' && roomType.trim() && roomType.trim().toUpperCase() !== 'ALL') {
      const rtTerm = roomType.trim();
      const numMatch = rtTerm.match(/\d+/);

      const roomTypeSubConditions: any[] = [
        { roomType: { contains: rtTerm, mode: 'insensitive' } },
        {
          hostelApplications: {
            some: {
              preferredRoomType: { contains: rtTerm, mode: 'insensitive' },
            },
          },
        },
      ];

      if (numMatch) {
        const sharingDigit = numMatch[0];
        const sharingInt = parseInt(sharingDigit, 10);
        roomTypeSubConditions.push(
          { roomCapacity: sharingInt },
          { roomType: { contains: sharingDigit, mode: 'insensitive' } },
          {
            hostelApplications: {
              some: {
                preferredRoomType: { contains: sharingDigit, mode: 'insensitive' },
              },
            },
          }
        );
      }

      if (/non-ac/i.test(rtTerm)) {
        roomTypeSubConditions.push(
          { roomType: { contains: 'non-ac', mode: 'insensitive' } },
          { hostelApplications: { some: { preferredRoomType: { contains: 'non-ac', mode: 'insensitive' } } } }
        );
      } else if (/\bac\b/i.test(rtTerm)) {
        roomTypeSubConditions.push(
          { roomType: { contains: 'AC', mode: 'insensitive' } },
          { hostelApplications: { some: { preferredRoomType: { contains: 'AC', mode: 'insensitive' } } } }
        );
      }

      andConditions.push({ OR: roomTypeSubConditions });
    }

    if (typeof branch === 'string' && branch.trim() && branch.trim().toUpperCase() !== 'ALL') {
      andConditions.push({
        hostelApplications: {
          some: {
            branch: { contains: branch.trim(), mode: 'insensitive' },
          },
        },
      });
    }

    const whereClause: any = {
      role: 'STUDENT',
      allocationStatus: 'PENDING',
    };

    if (andConditions.length > 0) {
      whereClause.AND = andConditions;
    }

    const [filteredCount, students] = await Promise.all([
      prisma.student.count({ where: whereClause }),
      prisma.student.findMany({
        where: whereClause,
        include: {
          hostelApplications: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
          biometricEvents: {
            orderBy: { eventTimestamp: 'desc' },
            take: 5,
          },
          outings: {
            where: { emergencyContact: { not: null } },
            select: { emergencyContact: true },
            take: 1,
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    // Map to rich pending allocation format with full registration details
    const formattedPending = students.map((student) => {
      const academic = decodeAcademicInfo(student.jntuNo);
      const app = student.hostelApplications[0];

      const hasVerifiedBiometric = student.biometricEvents.some(
        (b) => b.verificationStatus === 'VERIFIED'
      );
      const bioStatus = student.biometricEvents.length > 0 && !hasVerifiedBiometric
        ? 'ENROLLED'
        : 'VERIFIED';

      const phone = app?.phone || student.outings[0]?.emergencyContact || '+91 98765 43210';

      return {
        id: student.id,
        studentId: student.id,
        applicationId: app?.id || student.id,
        applicationNumber: app?.applicationNumber || null,
        name: student.name,
        jntuNo: student.jntuNo,
        email: student.email,
        phone,
        dob: app?.dob || '',
        gender: app?.gender || 'Male',
        isActive: student.isActive,
        allocationStatus: student.allocationStatus,
        createdAt: student.createdAt,
        updatedAt: student.updatedAt,
        courseInfo: {
          degree: 'B.Tech',
          department: app?.branch || academic.department,
          year: app?.yearOfStudy || academic.year,
          section: app?.section || 'A',
          semester: app?.semester || academic.semester,
        },
        guardianInfo: {
          guardianName: app?.guardianName || 'Not Specified',
          guardianRelation: app?.guardianRelation || 'Father',
          guardianPhone: app?.guardianPhone || 'Not Specified',
          emergencyContact: app?.emergencyContact || 'Not Specified',
          address: app?.address || 'Not Specified',
        },
        preferences: {
          roomPreference: formatRoomTypeClean(app?.preferredRoomType || student.roomType || '2 Sharing Room'),
          sharingPreference: `${student.roomCapacity || 2} Sharing`,
          blockPreference: app?.preferredBlock || student.blockName || 'Boys Hostel Block A',
          floorPreference: app?.preferredFloor ? `Floor ${app.preferredFloor}` : (student.floorName || 'Floor 1'),
          stayDuration: app?.stayDuration || 'Full Academic Year',
          foodPreference: app?.foodPreference || 'VEG',
          medicalConditions: app?.medicalConditions || 'None',
        },
        documents: {
          biometricStatus: bioStatus,
          photos: 'SUBMITTED',
        },
        biometricEventsCount: student.biometricEvents.length,
        lastBiometricEvent: student.biometricEvents[0] || null,
      };
    });

    // Optional post-filter for biometricStatus
    let results = formattedPending;
    if (typeof biometricStatus === 'string' && biometricStatus.trim() && biometricStatus.trim().toUpperCase() !== 'ALL') {
      const filterBio = biometricStatus.trim().toUpperCase();
      results = formattedPending.filter((p) => p.documents.biometricStatus.toUpperCase() === filterBio);
    }

    res.status(200).json({
      success: true,
      pendingCount: totalPendingCount,
      total: filteredCount,
      page,
      limit,
      totalPages: Math.ceil(filteredCount / limit) || 1,
      data: results,
    });
  } catch (error) {
    console.error('Error retrieving pending allocations:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve pending allocations.',
    });
  }
});

/**
 * POST /api/management/room-allocations/reject (or /:studentId/reject)
 * Rejects a pending student room allocation request with explicit reason confirmation
 */
roomAllocationRouter.post('/reject', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { studentId, reason } = req.body;

    if (!studentId || typeof studentId !== 'string' || !studentId.trim()) {
      res.status(400).json({ success: false, message: 'Student ID is required.' });
      return;
    }

    if (!reason || typeof reason !== 'string' || !reason.trim()) {
      res.status(400).json({ success: false, message: 'Rejection reason is required.' });
      return;
    }

    const sId = studentId.trim();
    const rejectionReason = reason.trim();

    const result = await prisma.$transaction(async (tx) => {
      const student = await tx.student.findUnique({
        where: { id: sId },
      });

      if (!student) {
        throw new Error(`STUDENT_NOT_FOUND: Student with ID '${sId}' does not exist.`);
      }

      if (student.allocationStatus !== 'PENDING') {
        throw new Error(
          `NOT_PENDING: Student is currently '${student.allocationStatus}' and cannot be rejected as pending.`
        );
      }

      const updatedStudent = await tx.student.update({
        where: { id: sId },
        data: {
          allocationStatus: 'NOT_ALLOCATED',
          blockName: null,
          floorName: null,
          roomNumber: null,
          bedNumber: null,
        },
      });

      await tx.hostelApplication.updateMany({
        where: {
          studentId: sId,
          status: { in: ['PENDING', 'UNDER_REVIEW'] },
        },
        data: {
          status: 'REJECTED',
          rejectionReason,
          reviewedBy: req.managementUser?.name || 'Hostel Administrator',
          reviewedAt: new Date(),
        },
      });

      await tx.activityLog.create({
        data: {
          studentId: req.managementUser!.id,
          actionType: 'ROOM_MANAGEMENT',
          action: 'REJECT',
          actorRole: req.managementUser!.role,
          entity: 'RoomAllocation',
          entityId: sId,
          previousState: 'PENDING',
          newState: 'NOT_ALLOCATED',
          description: `Rejected room allocation request for student ${student.name} (${student.jntuNo}). Reason: ${rejectionReason}`,
        },
      });

      await tx.notification.create({
        data: {
          studentId: sId,
          title: 'Room Allocation Request Rejected',
          message: `Your room allocation request has been rejected. Reason: ${rejectionReason}`,
          type: 'WARNING',
          category: 'ROOM',
        },
      });

      return { student: updatedStudent, reason: rejectionReason };
    });

    complaintEventsService.emitManagementDashboardUpdate({
      type: 'ALLOCATION_REJECTED',
      timestamp: new Date().toISOString(),
      details: {
        studentId: result.student.id,
        studentName: result.student.name,
        jntuNo: result.student.jntuNo,
        reason: result.reason,
      },
    });

    complaintEventsService.emitRoomEventToStudent(result.student.id, {
      type: 'ALLOCATION_REJECTED',
      studentId: result.student.id,
      timestamp: new Date().toISOString(),
      details: { reason: result.reason },
    });

    res.status(200).json({
      success: true,
      message: `Room allocation request for ${result.student.name} rejected successfully.`,
      student: result.student,
    });
  } catch (error: any) {
    console.error('Error rejecting room allocation:', error.message);
    const msg = error.message || '';
    if (msg.startsWith('STUDENT_NOT_FOUND:')) {
      res.status(404).json({ success: false, message: msg.split(': ')[1] });
      return;
    }
    if (msg.startsWith('NOT_PENDING:')) {
      res.status(400).json({ success: false, message: msg.split(': ')[1] });
      return;
    }
    res.status(500).json({
      success: false,
      message: 'Failed to reject room allocation.',
    });
  }
});

roomAllocationRouter.post('/:studentId/reject', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  const { studentId } = req.params;
  req.body.studentId = studentId;
  const { reason } = req.body;

  if (!reason || typeof reason !== 'string' || !reason.trim()) {
    res.status(400).json({ success: false, message: 'Rejection reason is required.' });
    return;
  }

  const sId = studentId.trim();
  const rejectionReason = reason.trim();

  try {
    const result = await prisma.$transaction(async (tx) => {
      const student = await tx.student.findUnique({
        where: { id: sId },
      });

      if (!student) {
        throw new Error(`STUDENT_NOT_FOUND: Student with ID '${sId}' does not exist.`);
      }

      if (student.allocationStatus !== 'PENDING') {
        throw new Error(
          `NOT_PENDING: Student is currently '${student.allocationStatus}' and cannot be rejected as pending.`
        );
      }

      const updatedStudent = await tx.student.update({
        where: { id: sId },
        data: {
          allocationStatus: 'NOT_ALLOCATED',
          blockName: null,
          floorName: null,
          roomNumber: null,
          bedNumber: null,
        },
      });

      await tx.hostelApplication.updateMany({
        where: {
          studentId: sId,
          status: { in: ['PENDING', 'UNDER_REVIEW'] },
        },
        data: {
          status: 'REJECTED',
          rejectionReason,
          reviewedBy: req.managementUser?.name || 'Hostel Administrator',
          reviewedAt: new Date(),
        },
      });

      await tx.activityLog.create({
        data: {
          studentId: req.managementUser!.id,
          actionType: 'ROOM_MANAGEMENT',
          action: 'REJECT',
          actorRole: req.managementUser!.role,
          entity: 'RoomAllocation',
          entityId: sId,
          previousState: 'PENDING',
          newState: 'NOT_ALLOCATED',
          description: `Rejected room allocation request for student ${student.name} (${student.jntuNo}). Reason: ${rejectionReason}`,
        },
      });

      await tx.notification.create({
        data: {
          studentId: sId,
          title: 'Room Allocation Request Rejected',
          message: `Your room allocation request has been rejected. Reason: ${rejectionReason}`,
          type: 'WARNING',
          category: 'ROOM',
        },
      });

      return { student: updatedStudent, reason: rejectionReason };
    });

    complaintEventsService.emitManagementDashboardUpdate({
      type: 'ALLOCATION_REJECTED',
      timestamp: new Date().toISOString(),
      details: {
        studentId: result.student.id,
        studentName: result.student.name,
        jntuNo: result.student.jntuNo,
        reason: result.reason,
      },
    });

    complaintEventsService.emitRoomEventToStudent(result.student.id, {
      type: 'ALLOCATION_REJECTED',
      studentId: result.student.id,
      timestamp: new Date().toISOString(),
      details: { reason: result.reason },
    });

    res.status(200).json({
      success: true,
      message: `Room allocation request for ${result.student.name} rejected successfully.`,
      student: result.student,
    });
  } catch (error: any) {
    console.error('Error rejecting room allocation:', error.message);
    const msg = error.message || '';
    if (msg.startsWith('STUDENT_NOT_FOUND:')) {
      res.status(404).json({ success: false, message: msg.split(': ')[1] });
      return;
    }
    if (msg.startsWith('NOT_PENDING:')) {
      res.status(400).json({ success: false, message: msg.split(': ')[1] });
      return;
    }
    res.status(500).json({
      success: false,
      message: 'Failed to reject room allocation.',
    });
  }
});

/**
 * GET /api/management/room-allocations/eligible-students
 * Returns active students eligible for room allocation (unallocated, not suspended)
 */
roomAllocationRouter.get('/eligible-students', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const now = new Date();

    // 1. Find all active or pending students with role STUDENT
    const allStudents = await prisma.student.findMany({
      where: {
        role: 'STUDENT',
        OR: [
          { isActive: true },
          { allocationStatus: 'PENDING' },
        ],
      },
      select: {
        id: true,
        name: true,
        jntuNo: true,
        email: true,
        blockName: true,
        roomType: true,
        allocationStatus: true,
        hostelApplications: {
          select: {
            preferredBlock: true,
            preferredRoomType: true,
            preferredFloor: true,
            gender: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { name: 'asc' },
    });

    // 2. Find students who currently have ACTIVE allocations
    const activeAllocations = await prisma.roomAllocation.findMany({
      where: { status: 'ACTIVE' },
      select: { studentId: true },
    });
    const allocatedStudentIds = new Set(activeAllocations.map((a) => a.studentId));

    // 3. Find students who currently have ACTIVE suspensions
    const activeSuspensions = await prisma.suspension.findMany({
      where: {
        status: 'ACTIVE',
        endDate: { gte: now },
      },
      select: { studentId: true },
    });
    const suspendedStudentIds = new Set(activeSuspensions.map((s) => s.studentId));

    // 4. Filter eligible and map preferences
    const eligibleStudents = allStudents
      .filter((s) => !allocatedStudentIds.has(s.id) && !suspendedStudentIds.has(s.id))
      .map((s) => {
        const app = s.hostelApplications?.[0];
        return {
          id: s.id,
          name: s.name,
          jntuNo: s.jntuNo,
          email: s.email,
          allocationStatus: s.allocationStatus,
          gender: app?.gender || 'Male',
          preferredBlock: app?.preferredBlock || s.blockName || null,
          preferredRoomType: app?.preferredRoomType || s.roomType || null,
          preferredFloor: app?.preferredFloor || null,
        };
      });

    res.status(200).json({
      success: true,
      count: eligibleStudents.length,
      students: eligibleStudents,
    });
  } catch (error) {
    console.error('Error retrieving eligible students:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve eligible students.',
    });
  }
});

/**
 * GET /api/management/room-allocations
 * Returns allocations with student and room details, supporting filters
 */
roomAllocationRouter.get('/', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { roomId, studentId, status, search, gender } = req.query;

    const whereClause: any = {};

    // Authoritative Hostel Scoping (Boys vs Girls segregation)
    const effectiveScope = resolveEffectiveScope(req.managementUser?.hostelScope, gender as string);
    const scopeAllocCond = buildRoomAllocationScopeCondition(effectiveScope);
    if (scopeAllocCond) {
      whereClause.AND = [scopeAllocCond];
    }

    if (typeof roomId === 'string' && roomId.trim()) {
      whereClause.roomId = roomId.trim();
    }

    if (typeof studentId === 'string' && studentId.trim()) {
      whereClause.studentId = studentId.trim();
    }

    if (typeof status === 'string' && status.trim() && status.trim().toUpperCase() !== 'ALL') {
      whereClause.status = status.trim().toUpperCase();
    }

    if (typeof search === 'string' && search.trim()) {
      const term = search.trim();
      const searchCond = {
        OR: [
          { student: { name: { contains: term, mode: 'insensitive' } } },
          { student: { jntuNo: { contains: term, mode: 'insensitive' } } },
          { room: { roomNumber: { contains: term, mode: 'insensitive' } } },
          { room: { block: { name: { contains: term, mode: 'insensitive' } } } },
        ],
      };
      whereClause.AND = [...(whereClause.AND || []), searchCond];
    }

    const allocations = await prisma.roomAllocation.findMany({
      where: whereClause,
      include: {
        student: {
          select: {
            id: true,
            name: true,
            jntuNo: true,
            email: true,
            isActive: true,
            roomNumber: true,
            blockName: true,
            bedNumber: true,
            allocationStatus: true,
          },
        },
        room: {
          include: {
            block: {
              select: {
                id: true,
                name: true,
                code: true,
                status: true,
              },
            },
          },
        },
      },
      orderBy: { allocatedAt: 'desc' },
    });

    res.status(200).json({
      success: true,
      count: allocations.length,
      allocations,
    });
  } catch (error) {
    console.error('Error retrieving allocations:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve allocations.',
    });
  }
});

/**
 * POST /api/management/room-allocations
 * Allocates a student to a room atomically with transaction and over-allocation prevention
 */
roomAllocationRouter.post('/', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { roomId, studentId, bedNumber } = req.body;

    if (!roomId || typeof roomId !== 'string' || !roomId.trim()) {
      res.status(400).json({ success: false, message: 'Room ID is required.' });
      return;
    }

    if (!studentId || typeof studentId !== 'string' || !studentId.trim()) {
      res.status(400).json({ success: false, message: 'Student ID is required.' });
      return;
    }

    const rId = roomId.trim();
    const sId = studentId.trim();

    // Execute allocation inside a single PostgreSQL Transaction
    const allocationResult = await prisma.$transaction(async (tx) => {
      // 1. Verify Student exists and is eligible
      const student = await tx.student.findUnique({
        where: { id: sId },
      });

      if (!student) {
        throw new Error(`STUDENT_NOT_FOUND: Student with ID '${sId}' does not exist.`);
      }

      // A pending registration student is inactive until allocated
      const isPendingRegistration = student.allocationStatus === 'PENDING' && !student.isActive;

      if (!student.isActive && !isPendingRegistration) {
        throw new Error('STUDENT_INACTIVE: This student account is deactivated.');
      }

      if (student.role !== 'STUDENT') {
        throw new Error('NOT_A_STUDENT: Only students can receive room allocations.');
      }

      // Check active suspension
      const activeSuspension = await tx.suspension.findFirst({
        where: {
          studentId: sId,
          status: 'ACTIVE',
          endDate: { gte: new Date() },
        },
      });

      if (activeSuspension) {
        throw new Error('STUDENT_SUSPENDED: Cannot allocate room to a currently suspended student.');
      }

      // 2. Verify Room exists and is ACTIVE
      const room = await tx.room.findUnique({
        where: { id: rId },
        include: { block: true },
      });

      if (!room) {
        throw new Error(`ROOM_NOT_FOUND: Room with ID '${rId}' does not exist.`);
      }

      if (room.status !== 'ACTIVE') {
        throw new Error(`ROOM_INACTIVE: Room '${room.roomNumber}' is ${room.status} and cannot accept allocations.`);
      }

      // Check existing active allocation
      const existingAlloc = await tx.roomAllocation.findFirst({
        where: {
          studentId: sId,
          status: 'ACTIVE',
        },
        include: {
          room: { include: { block: true } },
        },
      });

      if (existingAlloc) {
        throw new Error(
          `ALREADY_ALLOCATED: Student is already actively allocated to ${existingAlloc.room.block.name} Room ${existingAlloc.room.roomNumber}.`
        );
      }

      // 3. Verify Block is ACTIVE
      if (room.block.status !== 'ACTIVE') {
        throw new Error(`BLOCK_INACTIVE: Block '${room.block.name}' is inactive. Cannot allocate rooms in inactive blocks.`);
      }

      // 4. Over-allocation check (Concurrency safe)
      const currentActiveCount = await tx.roomAllocation.count({
        where: {
          roomId: rId,
          status: 'ACTIVE',
        },
      });

      if (currentActiveCount >= room.capacity) {
        throw new Error(`ROOM_FULL: Room '${room.roomNumber}' is at full capacity (${currentActiveCount}/${room.capacity}).`);
      }

      // 5. Determine bed number
      let assignedBed = bedNumber ? String(bedNumber).trim() : null;
      if (assignedBed) {
        const bedTaken = await tx.roomAllocation.findFirst({
          where: {
            roomId: rId,
            bedNumber: assignedBed,
            status: 'ACTIVE',
          },
        });
        if (bedTaken) {
          throw new Error(`BED_OCCUPIED: Bed '${assignedBed}' is already occupied in room '${room.roomNumber}'.`);
        }
      } else {
        // Auto-assign next available bed
        const occupiedBeds = await tx.roomAllocation
          .findMany({
            where: { roomId: rId, status: 'ACTIVE' },
            select: { bedNumber: true },
          })
          .then((list) => new Set(list.map((b) => b.bedNumber)));

        for (let i = 1; i <= room.capacity; i++) {
          const candidate = `Bed-${i}`;
          if (!occupiedBeds.has(candidate)) {
            assignedBed = candidate;
            break;
          }
        }
        if (!assignedBed) assignedBed = `Bed-${currentActiveCount + 1}`;
      }

      // 6. Vacate any prior ACTIVE allocations for this student, then create new RoomAllocation record
      await tx.roomAllocation.updateMany({
        where: { studentId: sId, status: 'ACTIVE' },
        data: { status: 'REALLOCATED', vacatedAt: new Date() },
      });

      const allocation = await tx.roomAllocation.create({
        data: {
          roomId: rId,
          studentId: sId,
          bedNumber: assignedBed,
          status: 'ACTIVE',
          allocatedAt: new Date(),
        },
        include: {
          student: true,
          room: { include: { block: true } },
        },
      });

      // 7. Activate Student and update residential details
      await tx.student.update({
        where: { id: sId },
        data: {
          isActive: true, // Activated! Student can now log in to Student Portal
          allocationStatus: 'ALLOCATED',
          blockName: room.block.name,
          roomNumber: room.roomNumber,
          floorName: String(room.floor || 1),
          roomType: room.roomType,
          roomCapacity: room.capacity,
          bedNumber: assignedBed,
          allocatedAt: new Date(),
        },
      });

      // 7b. Update any associated HostelApplication to APPROVED and record allocation details
      await tx.hostelApplication.updateMany({
        where: {
          studentId: sId,
          status: { in: ['PENDING', 'UNDER_REVIEW'] },
        },
        data: {
          status: 'APPROVED',
          allocatedRoomId: room.id,
          allocatedBedNumber: assignedBed,
          reviewedBy: req.managementUser?.name || 'Hostel Administrator',
          reviewedAt: new Date(),
        },
      });

      // 8. Create ActivityLog
      await tx.activityLog.create({
        data: {
          studentId: req.managementUser!.id,
          actionType: 'ROOM_MANAGEMENT',
          action: 'ALLOCATE',
          entity: 'RoomAllocation',
          entityId: allocation.id,
          description: `Allocated student ${student.name} (${student.jntuNo}) to ${room.block.name} Room ${room.roomNumber} (${assignedBed})`,
        },
      });

      // 9. Notification for student
      await tx.notification.create({
        data: {
          studentId: sId,
          title: 'Student Registration Approved & Room Allocated!',
          message: `Your student registration has been approved. Your hostel allocation is: Hostel: ${room.block.name}, Room: ${room.roomNumber}, Bed: ${assignedBed}. You may now log in to the Student Portal using your credentials.`,
          type: 'SUCCESS',
          category: 'ROOM',
          priority: 'HIGH',
          source: 'ADMIN_PORTAL',
        },
      });

      return allocation;
    });

    // Automatically ensure student has current month's ₹6,000 hostel fee charged
    await monthlyFeeService.ensureStudentCurrentMonthFee(sId).catch((err) => {
      console.warn(`[MonthlyFee] Failed to auto-bill 6000 hostel fee for student ${sId}:`, err?.message || err);
    });

    // 10. Dispatch SSE events
    complaintEventsService.emitManagementDashboardUpdate({
      type: 'STUDENT_ALLOCATED',
      timestamp: new Date().toISOString(),
      details: {
        roomId: rId,
        studentId: sId,
        allocationId: allocationResult.id,
        roomNumber: allocationResult.room.roomNumber,
        blockName: allocationResult.room.block.name,
        bedNumber: allocationResult.bedNumber,
      },
    });

    complaintEventsService.emitRoomEventToStudent(sId, {
      type: 'STUDENT_ALLOCATED',
      roomId: rId,
      studentId: sId,
      allocationId: allocationResult.id,
      timestamp: new Date().toISOString(),
      details: {
        roomNumber: allocationResult.room.roomNumber,
        blockName: allocationResult.room.block.name,
        bedNumber: allocationResult.bedNumber,
      },
    });

    res.status(201).json({
      success: true,
      message: `Student ${allocationResult.student.name} successfully allocated to Room ${allocationResult.room.roomNumber} (${allocationResult.bedNumber}).`,
      allocation: allocationResult,
    });
  } catch (error: any) {
    console.error('Error allocating room:', error.message);
    const msg = error.message || '';

    if (msg.startsWith('STUDENT_NOT_FOUND:') || msg.startsWith('ROOM_NOT_FOUND:')) {
      res.status(404).json({ success: false, message: msg.split(': ')[1] });
      return;
    }
    if (msg.startsWith('ALREADY_ALLOCATED:') || msg.startsWith('BED_OCCUPIED:')) {
      res.status(409).json({ success: false, message: msg.split(': ')[1] });
      return;
    }
    if (
      msg.startsWith('STUDENT_INACTIVE:') ||
      msg.startsWith('NOT_A_STUDENT:') ||
      msg.startsWith('STUDENT_SUSPENDED:') ||
      msg.startsWith('ROOM_INACTIVE:') ||
      msg.startsWith('BLOCK_INACTIVE:') ||
      msg.startsWith('ROOM_FULL:')
    ) {
      res.status(400).json({ success: false, message: msg.split(': ')[1] });
      return;
    }

    res.status(500).json({
      success: false,
      message: 'Failed to allocate student to room. Please try again.',
    });
  }
});

/**
 * POST /api/management/room-allocations/:id/vacate
 * Vacates an active student allocation atomically
 */
roomAllocationRouter.post('/:id/vacate', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const result = await prisma.$transaction(async (tx) => {
      const allocation = await tx.roomAllocation.findUnique({
        where: { id },
        include: {
          student: true,
          room: { include: { block: true } },
        },
      });

      if (!allocation) {
        throw new Error('ALLOCATION_NOT_FOUND: Allocation record not found.');
      }

      if (allocation.status !== 'ACTIVE') {
        throw new Error(`ALREADY_VACATED: Allocation is already ${allocation.status}.`);
      }

      // 1. Mark allocation as VACATED
      const updatedAlloc = await tx.roomAllocation.update({
        where: { id },
        data: {
          status: 'VACATED',
          vacatedAt: new Date(),
        },
      });

      // 2. Update Student denormalized fields
      await tx.student.update({
        where: { id: allocation.studentId },
        data: {
          allocationStatus: 'NOT_ALLOCATED',
          blockName: null,
          roomNumber: null,
          floorName: null,
          bedNumber: null,
        },
      });

      // 3. ActivityLog
      await tx.activityLog.create({
        data: {
          studentId: req.managementUser!.id,
          actionType: 'ROOM_MANAGEMENT',
          description: `Vacated student ${allocation.student.name} (${allocation.student.jntuNo}) from ${allocation.room.block.name} Room ${allocation.room.roomNumber} (${allocation.bedNumber})`,
        },
      });

      // 4. Student notification
      await tx.notification.create({
        data: {
          studentId: allocation.studentId,
          title: 'Room Allocation Vacated',
          message: `Your room allocation in ${allocation.room.block.name}, Room ${allocation.room.roomNumber} has been officially vacated.`,
          type: 'INFO',
          category: 'ROOM',
        },
      });

      return {
        allocation: updatedAlloc,
        studentId: allocation.studentId,
        studentName: allocation.student.name,
        roomNumber: allocation.room.roomNumber,
        blockName: allocation.room.block.name,
        roomId: allocation.roomId,
      };
    });

    // Realtime SSE event
    complaintEventsService.emitManagementDashboardUpdate({
      type: 'STUDENT_VACATED',
      timestamp: new Date().toISOString(),
      details: {
        roomId: result.roomId,
        studentId: result.studentId,
        allocationId: id,
        studentName: result.studentName,
        roomNumber: result.roomNumber,
        blockName: result.blockName,
      },
    });

    complaintEventsService.emitRoomEventToStudent(result.studentId, {
      type: 'STUDENT_VACATED',
      roomId: result.roomId,
      studentId: result.studentId,
      allocationId: id,
      timestamp: new Date().toISOString(),
      details: {
        studentName: result.studentName,
        roomNumber: result.roomNumber,
        blockName: result.blockName,
      },
    });

    res.status(200).json({
      success: true,
      message: `Student ${result.studentName} vacated successfully from Room ${result.roomNumber}.`,
      allocation: result.allocation,
    });
  } catch (error: any) {
    console.error('Error vacating student:', error.message);
    const msg = error.message || '';
    if (msg.startsWith('ALLOCATION_NOT_FOUND:')) {
      res.status(404).json({ success: false, message: msg.split(': ')[1] });
      return;
    }
    if (msg.startsWith('ALREADY_VACATED:')) {
      res.status(400).json({ success: false, message: msg.split(': ')[1] });
      return;
    }
    res.status(500).json({
      success: false,
      message: 'Failed to vacate room allocation.',
    });
  }
});

/**
 * POST /api/management/room-allocations/:id/reallocate
 * Atomically reallocates a student to a new room
 */
roomAllocationRouter.post('/:id/reallocate', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { targetRoomId, newBedNumber } = req.body;

    if (!targetRoomId || typeof targetRoomId !== 'string' || !targetRoomId.trim()) {
      res.status(400).json({ success: false, message: 'Target room ID is required for reallocation.' });
      return;
    }

    const tRoomId = targetRoomId.trim();

    const result = await prisma.$transaction(async (tx) => {
      // 1. Fetch current active allocation
      const currentAlloc = await tx.roomAllocation.findUnique({
        where: { id },
        include: {
          student: true,
          room: { include: { block: true } },
        },
      });

      if (!currentAlloc) {
        throw new Error('ALLOCATION_NOT_FOUND: Allocation record not found.');
      }

      if (currentAlloc.status !== 'ACTIVE') {
        throw new Error(`NOT_ACTIVE: Current allocation is already ${currentAlloc.status}.`);
      }

      // 2. Fetch new room
      const newRoom = await tx.room.findUnique({
        where: { id: tRoomId },
        include: { block: true },
      });

      if (!newRoom) {
        throw new Error(`TARGET_NOT_FOUND: Target room '${tRoomId}' does not exist.`);
      }

      if (newRoom.status !== 'ACTIVE') {
        throw new Error(`TARGET_INACTIVE: Target room '${newRoom.roomNumber}' is ${newRoom.status}.`);
      }

      if (newRoom.block.status !== 'ACTIVE') {
        throw new Error(`TARGET_BLOCK_INACTIVE: Target block '${newRoom.block.name}' is inactive.`);
      }

      // Check capacity in target room
      const targetActiveCount = await tx.roomAllocation.count({
        where: {
          roomId: tRoomId,
          status: 'ACTIVE',
        },
      });

      // If target room is different from current room, check capacity
      if (tRoomId !== currentAlloc.roomId && targetActiveCount >= newRoom.capacity) {
        throw new Error(`TARGET_FULL: Target room '${newRoom.roomNumber}' is at full capacity.`);
      }

      // Determine bed number in target room
      let assignedBed = newBedNumber ? String(newBedNumber).trim() : null;
      if (assignedBed) {
        const bedTaken = await tx.roomAllocation.findFirst({
          where: {
            roomId: tRoomId,
            bedNumber: assignedBed,
            status: 'ACTIVE',
            id: { not: id },
          },
        });
        if (bedTaken) {
          throw new Error(`BED_OCCUPIED: Bed '${assignedBed}' is already occupied in room '${newRoom.roomNumber}'.`);
        }
      } else {
        const occupiedBeds = await tx.roomAllocation
          .findMany({
            where: { roomId: tRoomId, status: 'ACTIVE', id: { not: id } },
            select: { bedNumber: true },
          })
          .then((l) => new Set(l.map((b) => b.bedNumber)));

        for (let i = 1; i <= newRoom.capacity; i++) {
          const cand = `Bed-${i}`;
          if (!occupiedBeds.has(cand)) {
            assignedBed = cand;
            break;
          }
        }
        if (!assignedBed) assignedBed = `Bed-${targetActiveCount + 1}`;
      }

      // 3. Mark old allocation as REALLOCATED
      await tx.roomAllocation.update({
        where: { id },
        data: {
          status: 'REALLOCATED',
          vacatedAt: new Date(),
        },
      });

      // 4. Create new allocation
      const newAlloc = await tx.roomAllocation.create({
        data: {
          roomId: tRoomId,
          studentId: currentAlloc.studentId,
          bedNumber: assignedBed,
          status: 'ACTIVE',
          allocatedAt: new Date(),
        },
        include: {
          student: true,
          room: { include: { block: true } },
        },
      });

      // 5. Update Student denormalized fields
      await tx.student.update({
        where: { id: currentAlloc.studentId },
        data: {
          allocationStatus: 'ALLOCATED',
          blockName: newRoom.block.name,
          roomNumber: newRoom.roomNumber,
          floorName: String(newRoom.floor || 1),
          roomType: newRoom.roomType,
          roomCapacity: newRoom.capacity,
          bedNumber: assignedBed,
          allocatedAt: new Date(),
        },
      });

      // 5b. Update associated HostelApplication records (BUG-102)
      await tx.hostelApplication.updateMany({
        where: {
          studentId: currentAlloc.studentId,
        },
        data: {
          status: 'APPROVED',
          allocatedRoomId: newRoom.id,
          allocatedBedNumber: assignedBed,
          reviewedBy: req.managementUser?.name || 'Hostel Administrator',
          reviewedAt: new Date(),
        },
      });

      // 6. ActivityLog
      await tx.activityLog.create({
        data: {
          studentId: req.managementUser!.id,
          actionType: 'ROOM_MANAGEMENT',
          description: `Reallocated student ${currentAlloc.student.name} (${currentAlloc.student.jntuNo}) from ${currentAlloc.room.block.name} Room ${currentAlloc.room.roomNumber} to ${newRoom.block.name} Room ${newRoom.roomNumber} (${assignedBed})`,
        },
      });

      // 7. Student Notification
      await tx.notification.create({
        data: {
          studentId: currentAlloc.studentId,
          title: 'Room Reallocation Confirmed',
          message: `Your room has been reallocated to ${newRoom.block.name}, Room ${newRoom.roomNumber} (${assignedBed}).`,
          type: 'SUCCESS',
          category: 'ROOM',
        },
      });

      return {
        newAllocation: newAlloc,
        studentId: currentAlloc.studentId,
        studentName: currentAlloc.student.name,
        oldRoomNumber: currentAlloc.room.roomNumber,
        newRoomNumber: newRoom.roomNumber,
        newBlockName: newRoom.block.name,
        newBedNumber: assignedBed,
        targetRoomId: tRoomId,
      };
    });

    // Realtime SSE event
    complaintEventsService.emitManagementDashboardUpdate({
      type: 'STUDENT_REALLOCATED',
      timestamp: new Date().toISOString(),
      details: {
        roomId: result.targetRoomId,
        studentId: result.studentId,
        allocationId: result.newAllocation.id,
        studentName: result.studentName,
        oldRoomNumber: result.oldRoomNumber,
        newRoomNumber: result.newRoomNumber,
        newBlockName: result.newBlockName,
        newBedNumber: result.newBedNumber,
      },
    });

    complaintEventsService.emitRoomEventToStudent(result.studentId, {
      type: 'STUDENT_REALLOCATED',
      roomId: result.targetRoomId,
      studentId: result.studentId,
      allocationId: result.newAllocation.id,
      timestamp: new Date().toISOString(),
      details: {
        studentName: result.studentName,
        oldRoomNumber: result.oldRoomNumber,
        newRoomNumber: result.newRoomNumber,
        newBlockName: result.newBlockName,
        newBedNumber: result.newBedNumber,
      },
    });

    res.status(200).json({
      success: true,
      message: `Student ${result.studentName} reallocated to ${result.newBlockName} Room ${result.newRoomNumber} (${result.newBedNumber}).`,
      allocation: result.newAllocation,
      destinationRoom: result.newRoomNumber,
      destinationBlock: result.newBlockName,
      destinationBed: result.newBedNumber,
      studentName: result.studentName,
    });
  } catch (error: any) {
    console.error('Error reallocating student:', error.message);
    const msg = error.message || '';
    if (msg.startsWith('ALLOCATION_NOT_FOUND:') || msg.startsWith('TARGET_NOT_FOUND:')) {
      res.status(404).json({ success: false, message: msg.split(': ')[1] });
      return;
    }
    if (msg.startsWith('BED_OCCUPIED:')) {
      res.status(409).json({ success: false, message: msg.split(': ')[1] });
      return;
    }
    if (
      msg.startsWith('NOT_ACTIVE:') ||
      msg.startsWith('TARGET_INACTIVE:') ||
      msg.startsWith('TARGET_BLOCK_INACTIVE:') ||
      msg.startsWith('TARGET_FULL:')
    ) {
      res.status(400).json({ success: false, message: msg.split(': ')[1] });
      return;
    }
    res.status(500).json({
      success: false,
      message: 'Failed to reallocate student.',
    });
  }
});

/**
 * DELETE /api/management/room-allocations/:id
 * Equivalent to vacating an active allocation
 */
roomAllocationRouter.delete('/:id', async (req: AuthenticatedManagementRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  try {
    const allocation = await prisma.roomAllocation.findUnique({
      where: { id },
      include: { student: true, room: { include: { block: true } } },
    });

    if (!allocation) {
      res.status(404).json({ success: false, message: 'Allocation not found.' });
      return;
    }

    if (allocation.status !== 'ACTIVE') {
      res.status(400).json({ success: false, message: `Allocation is already ${allocation.status}.` });
      return;
    }

    await prisma.$transaction([
      prisma.roomAllocation.update({
        where: { id },
        data: { status: 'VACATED', vacatedAt: new Date() },
      }),
      prisma.student.update({
        where: { id: allocation.studentId },
        data: { allocationStatus: 'NOT_ALLOCATED', blockName: null, roomNumber: null, floorName: null, bedNumber: null },
      }),
      prisma.activityLog.create({
        data: {
          studentId: req.managementUser!.id,
          actionType: 'ROOM_MANAGEMENT',
          description: `Vacated student ${allocation.student.name} (${allocation.student.jntuNo}) from ${allocation.room.block.name} Room ${allocation.room.roomNumber}`,
        },
      }),
    ]);

    complaintEventsService.emitRoomEventToStudent(allocation.studentId, {
      type: 'STUDENT_VACATED',
      roomId: allocation.roomId,
      studentId: allocation.studentId,
      allocationId: id,
      timestamp: new Date().toISOString(),
    });

    res.status(200).json({
      success: true,
      message: `Student ${allocation.student.name} vacated successfully.`,
    });
  } catch (error) {
    console.error('Error deleting allocation:', error);
    res.status(500).json({ success: false, message: 'Failed to vacate allocation.' });
  }
});

// Also mount /allocations under roomManagementRouter for convenience
roomManagementRouter.use('/allocations', roomAllocationRouter);

export { roomManagementRouter, roomAllocationRouter };
export default roomManagementRouter;
