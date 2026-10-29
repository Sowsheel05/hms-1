import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  BedDouble,
  Plus,
  Search,
  RotateCw,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Users,
  UserPlus,
  UserMinus,
  ArrowRightLeft,
  X,
  History,
  LayoutGrid,
  Filter,
  Phone,
  Mail,
  ShieldCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Bookmark,
  SlidersHorizontal,
  ClipboardList,
} from 'lucide-react';
import {
  managementApiService,
  RoomItem,
  RoomAllocationItem,
  EligibleStudent,
  CreateRoomDto,
  Block,
  PendingAllocationItem,
} from '../services/api';
import { formatRoomType } from './BlockManagementPage';
import { useManagementAuth } from '../context/ManagementAuthContext';

/**
 * Extract numeric member sharing capacity from roomType string (BUG-101).
 * e.g., '6 Sharing Room', '6 Sharing', '6 Members' -> 6; 'Single Room' -> 1
 */
function extractSharingCapacityFromRoomType(roomType?: string | null): number | null {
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
}



interface RoomManagementPageProps {
  onNavigate?: (path: string) => void;
}

export const RoomManagementPage: React.FC<RoomManagementPageProps> = ({ onNavigate }) => {
  const { user } = useManagementAuth();
  const [adminHostelScope, setAdminHostelScope] = useState<'ALL' | 'BOYS' | 'GIRLS'>('ALL');

  const effectiveHostelScope = useMemo<'ALL' | 'BOYS' | 'GIRLS'>(() => {
    if (user?.hostelScope === 'GIRLS' || user?.role === 'CHIEF_WARDEN_GIRLS' || user?.role === 'WARDEN_GIRLS') return 'GIRLS';
    if (user?.hostelScope === 'BOYS' || user?.role === 'CHIEF_WARDEN_BOYS' || user?.role === 'WARDEN_BOYS') return 'BOYS';
    return adminHostelScope;
  }, [user?.hostelScope, user?.role, adminHostelScope]);

  // Navigation Tabs: 'rooms' | 'pending' | 'allocations'
  // Default is 'rooms' to prioritize physical room inventory and avoid redundancy with Hostel Applications
  const [activeTab, setActiveTab] = useState<'pending' | 'rooms' | 'allocations'>('rooms');

  // =========================================================================
  //                       PENDING ALLOCATIONS STATE
  // =========================================================================
  const [pendingAllocations, setPendingAllocations] = useState<PendingAllocationItem[]>([]);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [pendingTotal, setPendingTotal] = useState<number>(0);
  const [pendingPage, setPendingPage] = useState<number>(1);
  const [pendingLimit] = useState<number>(10);
  const [pendingTotalPages, setPendingTotalPages] = useState<number>(1);
  const [pendingLoading, setPendingLoading] = useState<boolean>(true);
  const [pendingRefreshing, setPendingRefreshing] = useState<boolean>(false);
  const [pendingError, setPendingError] = useState<string | null>(null);

  // Search & Filters for Pending Allocations
  const [residentSearchQuery, setResidentSearchQuery] = useState<string>('');
  const [pendingBlockFilter, setPendingBlockFilter] = useState<string>('ALL');
  const [pendingRoomTypeFilter, setPendingRoomTypeFilter] = useState<string>('ALL');

  // Modals for Pending Allocations
  // 1. Assign Modal
  const [isAssignModalOpen, setIsAssignModalOpen] = useState<boolean>(false);
  const [assignStudentTarget, setAssignStudentTarget] = useState<PendingAllocationItem | null>(null);
  const [selectedAssignRoomId, setSelectedAssignRoomId] = useState<string>('');
  const [selectedAssignBed, setSelectedAssignBed] = useState<string>('');
  const [assignModalBlockFilter, setAssignModalBlockFilter] = useState<string>('ALL');
  const [assignError, setAssignError] = useState<string | null>(null);
  const [isAssigning, setIsAssigning] = useState<boolean>(false);
  const [isWardenVerified, setIsWardenVerified] = useState<boolean>(false);

  // 2. Reject Modal
  const [isRejectModalOpen, setIsRejectModalOpen] = useState<boolean>(false);
  const [rejectStudentTarget, setRejectStudentTarget] = useState<PendingAllocationItem | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [isRejecting, setIsRejecting] = useState<boolean>(false);

  // 3. View Modal
  const [isViewModalOpen, setIsViewModalOpen] = useState<boolean>(false);
  const [viewStudentTarget, setViewStudentTarget] = useState<PendingAllocationItem | null>(null);

  // 4. Filter Modal
  const [isFilterModalOpen, setIsFilterModalOpen] = useState<boolean>(false);

  // 6. Login Credentials Receipt Modal
  const [isCredentialsModalOpen, setIsCredentialsModalOpen] = useState<boolean>(false);
  const [credentialsModalData, setCredentialsModalData] = useState<{
    name: string;
    jntuNo: string;
    email: string;
    blockName: string;
    roomNumber: string;
    bedNumber?: string | null;
    passwordHint?: string;
  } | null>(null);

  // =========================================================================
  //                       ROOMS & ALLOCATIONS STATE
  // =========================================================================
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [_isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Allocations History State
  const [allocations, setAllocations] = useState<RoomAllocationItem[]>([]);
  const [allocationsLoading, setAllocationsLoading] = useState<boolean>(false);
  const [allocationSearchTerm, setAllocationSearchTerm] = useState<string>('');

  // Rooms Filters
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [blockFilter, setBlockFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [occupancyFilter, setOccupancyFilter] = useState<string>('ALL');

  // Room Create/Edit Modal State
  const [isRoomModalOpen, setIsRoomModalOpen] = useState<boolean>(false);
  const [editingRoom, setEditingRoom] = useState<RoomItem | null>(null);
  const [roomFormData, setRoomFormData] = useState<CreateRoomDto>({
    blockId: '',
    roomNumber: '',
    floor: 1,
    roomType: '2 Sharing Room',
    capacity: 2,
    status: 'ACTIVE',
  });
  const [roomFormError, setRoomFormError] = useState<string | null>(null);
  const [isSubmittingRoom, setIsSubmittingRoom] = useState<boolean>(false);

  // Allocate Student Modal State (from rooms overview)
  const [isAllocateModalOpen, setIsAllocateModalOpen] = useState<boolean>(false);
  const [eligibleStudents, setEligibleStudents] = useState<EligibleStudent[]>([]);
  const [allocateBlockId, setAllocateBlockId] = useState<string>('');
  const [allocateRoomId, setAllocateRoomId] = useState<string>('');
  const [allocateStudentId, setAllocateStudentId] = useState<string>('');
  const [allocateBedNumber, setAllocateBedNumber] = useState<string>('');
  const [allocateError, setAllocateError] = useState<string | null>(null);
  const [isSubmittingAllocation, setIsSubmittingAllocation] = useState<boolean>(false);

  // Vacate Modal State
  const [vacateModalData, setVacateModalData] = useState<{
    allocationId: string;
    studentName: string;
    roomNumber: string;
    blockName: string;
    bedNumber?: string | null;
  } | null>(null);
  const [isVacating, setIsVacating] = useState<boolean>(false);
  const [vacateError, setVacateError] = useState<string | null>(null);

  // Reallocate Modal State
  const [reallocateModalData, setReallocateModalData] = useState<{
    allocationId: string;
    studentId: string;
    studentName: string;
    currentRoomNumber: string;
    currentBlockName: string;
    currentBedNumber?: string | null;
  } | null>(null);
  const [targetBlockId, setTargetBlockId] = useState<string>('');
  const [targetRoomId, setTargetRoomId] = useState<string>('');
  const [newBedNumber, setNewBedNumber] = useState<string>('');
  const [isReallocating, setIsReallocating] = useState<boolean>(false);
  const [reallocateError, setReallocateError] = useState<string | null>(null);

  // Delete Room Modal State
  const [deleteRoomTarget, setDeleteRoomTarget] = useState<RoomItem | null>(null);
  const [isDeletingRoom, setIsDeletingRoom] = useState<boolean>(false);
  const [deleteRoomError, setDeleteRoomError] = useState<string | null>(null);

  // Toast State
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ type, text });
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  // Dynamic block filter options combining DB blocks and applicant preference names
  const availableBlockFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    blocks.forEach((b) => {
      map.set(b.name, `${b.name} (${b.code})`);
    });
    pendingAllocations.forEach((item) => {
      if (item.preferences?.blockPreference && !map.has(item.preferences.blockPreference)) {
        map.set(item.preferences.blockPreference, item.preferences.blockPreference);
      }
    });
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [blocks, pendingAllocations]);

  // =========================================================================
  //                          DATA FETCHING METHODS
  // =========================================================================

  // Fetch Pending Allocations from PostgreSQL
  const fetchPendingAllocations = useCallback(async (isBg = false) => {
    if (!isBg) setPendingLoading(true);
    else setPendingRefreshing(true);
    setPendingError(null);

    try {
      const res = await managementApiService.getPendingAllocations({
        search: residentSearchQuery.trim() || undefined,
        block: pendingBlockFilter !== 'ALL' ? pendingBlockFilter : undefined,
        roomType: pendingRoomTypeFilter !== 'ALL' ? pendingRoomTypeFilter : undefined,
        page: pendingPage,
        limit: pendingLimit,
        gender: effectiveHostelScope !== 'ALL' ? effectiveHostelScope : undefined,
      });

      setPendingAllocations(res.data || []);
      setPendingCount(res.pendingCount || 0);
      setPendingTotal(res.total || 0);
      setPendingTotalPages(res.totalPages || 1);
    } catch (err: any) {
      console.error('Failed to fetch pending allocations:', err);
      setPendingError(err.message || 'Failed to load pending allocations.');
    } finally {
      setPendingLoading(false);
      setPendingRefreshing(false);
    }
  }, [residentSearchQuery, pendingBlockFilter, pendingRoomTypeFilter, pendingPage, pendingLimit, effectiveHostelScope]);

  // Fetch Blocks for Dropdowns
  const fetchBlocks = useCallback(async () => {
    try {
      const res = await managementApiService.getBlocks({
        gender: effectiveHostelScope !== 'ALL' ? effectiveHostelScope : undefined,
      });
      setBlocks(res.blocks || []);
    } catch (err) {
      console.error('Failed to load blocks for dropdowns:', err);
    }
  }, [effectiveHostelScope]);

  // Fetch authoritative rooms from PostgreSQL
  const fetchRooms = useCallback(async (isBackground = false) => {
    if (!isBackground) setIsLoading(true);
    else setIsRefreshing(true);
    setError(null);

    try {
      const response = await managementApiService.getRooms({
        block: blockFilter,
        status: statusFilter,
        occupancy: occupancyFilter,
        search: searchTerm,
        gender: effectiveHostelScope !== 'ALL' ? effectiveHostelScope : undefined,
      });
      setRooms(response.rooms || []);
    } catch (err: any) {
      console.error('Failed to fetch rooms:', err);
      setError(err.message || 'Unable to load rooms from database.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [blockFilter, statusFilter, occupancyFilter, searchTerm, effectiveHostelScope]);

  // Fetch allocations history
  const fetchAllocations = useCallback(async () => {
    setAllocationsLoading(true);
    try {
      const res = await managementApiService.getAllocations({
        search: allocationSearchTerm.trim() || undefined,
        gender: effectiveHostelScope !== 'ALL' ? effectiveHostelScope : undefined,
      });
      setAllocations(res.allocations || []);
    } catch (err: any) {
      console.error('Failed to fetch allocations:', err);
    } finally {
      setAllocationsLoading(false);
    }
  }, [allocationSearchTerm, effectiveHostelScope]);

  // Initial load
  useEffect(() => {
    fetchBlocks();
    fetchPendingAllocations(false);
    fetchRooms(false);
  }, [fetchBlocks, fetchPendingAllocations, fetchRooms]);

  // Tab change load
  useEffect(() => {
    fetchBlocks();
    if (activeTab === 'allocations') {
      fetchAllocations();
    } else if (activeTab === 'rooms') {
      fetchRooms(true);
    } else if (activeTab === 'pending') {
      fetchPendingAllocations(true);
      fetchRooms(true);
    }
  }, [activeTab, fetchAllocations, fetchPendingAllocations, fetchRooms, fetchBlocks]);

  const roomStateRef = useRef({
    activeTab,
    fetchPendingAllocations,
    fetchRooms,
    fetchAllocations,
    fetchBlocks,
  });

  useEffect(() => {
    roomStateRef.current = {
      activeTab,
      fetchPendingAllocations,
      fetchRooms,
      fetchAllocations,
      fetchBlocks,
    };
  });

  // Real-time SSE synchronization & window custom events
  useEffect(() => {
    const handleSync = () => {
      const {
        fetchPendingAllocations: getPending,
        fetchRooms: getRooms,
        fetchAllocations: getAllocations,
        fetchBlocks: getBlocks,
      } = roomStateRef.current;

      getBlocks();
      getPending(true);
      getRooms(true);
      getAllocations();
    };

    window.addEventListener('hms_room_inventory_changed', handleSync);
    const unsubscribe = managementApiService.subscribeToEvents((event) => {
      if (
        event?.type === 'ROOM_CREATED' ||
        event?.type === 'ROOM_UPDATED' ||
        event?.type === 'ROOM_DELETED' ||
        event?.type === 'STUDENT_ALLOCATED' ||
        event?.type === 'STUDENT_VACATED' ||
        event?.type === 'STUDENT_REALLOCATED' ||
        event?.type === 'ALLOCATION_REJECTED' ||
        event?.type === 'ROOM_ALLOCATION_CHANGED'
      ) {
        handleSync();
      }
    });

    return () => {
      window.removeEventListener('hms_room_inventory_changed', handleSync);
      unsubscribe();
    };
  }, []);

  const isBoysBlockName = (nameOrCode: string) => {
    const s = (nameOrCode || '').toLowerCase();
    return s.includes('boys') || s.includes('bh') || s.includes('boy');
  };

  const isGirlsBlockName = (nameOrCode: string) => {
    const s = (nameOrCode || '').toLowerCase();
    return s.includes('girls') || s.includes('gh') || s.includes('girl');
  };

  const isTargetFemale = (target: PendingAllocationItem | null): boolean => {
    if (!target) return false;
    const g = (target.gender || '').toLowerCase();
    if (g.includes('female') || g.includes('girl') || g === 'f') return true;
    if (g.includes('male') || g.includes('boy') || g === 'm') return false;
    const prefBlock = (target.preferences?.blockPreference || '').toLowerCase();
    const prefRoom = (target.preferences?.roomPreference || '').toLowerCase();
    return isGirlsBlockName(prefBlock) || isGirlsBlockName(prefRoom);
  };

  const isBlockCompatibleWithGender = (block: { name: string; code?: string }, isFemale: boolean): boolean => {
    const isGirlBlock = isGirlsBlockName(block.name) || (block.code ? isGirlsBlockName(block.code) : false);
    const isBoyBlock = isBoysBlockName(block.name) || (block.code ? isBoysBlockName(block.code) : false);
    if (isFemale) {
      return !isBoyBlock; // Female student cannot be allocated to explicit boys block
    } else {
      return !isGirlBlock; // Male student cannot be allocated to explicit girls block
    }
  };

  const isRoomMatchingPreference = (room: RoomItem, prefBlock?: string, prefRoomType?: string): boolean => {
    if (!room) return false;
    const rType = (room.roomType || '').toLowerCase();
    const rBlockName = (room.block?.name || '').toLowerCase();
    const rBlockCode = (room.block?.code || '').toLowerCase();
    const rNum = (room.roomNumber || '').toLowerCase();

    const pBlock = (prefBlock || '').toLowerCase().trim();
    const pType = (prefRoomType || '').toLowerCase().trim();

    let blockMatches = true;
    if (pBlock && pBlock !== 'all') {
      blockMatches =
        rBlockName.includes(pBlock) ||
        pBlock.includes(rBlockName) ||
        rBlockCode.includes(pBlock) ||
        pBlock.includes(rBlockCode);
    }

    let typeMatches = true;
    if (pType) {
      const pDigits = pType.match(/\d+/)?.[0];
      const rDigits = rType.match(/\d+/)?.[0] || String(room.capacity);
      const isSingleP = pType.includes('single') || pDigits === '1';
      const isSingleR = rType.includes('single') || rDigits === '1' || room.capacity === 1;

      if (isSingleP || isSingleR) {
        typeMatches = isSingleP === isSingleR;
      } else if (pDigits && rDigits) {
        typeMatches = pDigits === rDigits;
      } else {
        typeMatches = rType.includes(pType) || pType.includes(rType) || rNum === pType;
      }
    }

    return blockMatches && typeMatches;
  };

  // Helper to determine first free bed for a room
  const getFirstFreeBedInRoom = (targetRoom: RoomItem): string => {
    const occupied = (targetRoom.activeOccupants || []).map((o: any) =>
      (o.bedNumber || '').toLowerCase().trim()
    );
    for (let i = 1; i <= targetRoom.capacity; i++) {
      const bName = `Bed-${i}`;
      const bSpace = `Bed ${i}`;
      if (!occupied.includes(bName.toLowerCase()) && !occupied.includes(bSpace.toLowerCase())) {
        return bName;
      }
    }
    return `Bed-${(targetRoom.occupancy || 0) + 1}`;
  };

  // Open Assign Modal for a pending resident
  const handleOpenAssignModal = (item: PendingAllocationItem) => {
    setAssignStudentTarget(item);
    setAssignError(null);
    setIsWardenVerified(false);

    const isGirl = isTargetFemale(item);
    const prefBlock = (item.preferences.blockPreference || '').trim();
    const prefRoomType = (item.preferences.roomPreference || '').trim();

    // 1. Get all gender-compatible active blocks
    const compatibleBlocks = blocks.filter(
      (b) => b.status === 'ACTIVE' && isBlockCompatibleWithGender(b, isGirl)
    );

    // 2. Find all vacant rooms that are active and gender-compatible
    const vacantRooms = rooms.filter(
      (r) =>
        r.status === 'ACTIVE' &&
        r.occupancy < r.capacity &&
        r.availableBeds > 0 &&
        isBlockCompatibleWithGender(r.block, isGirl)
    );

    // 3. Check if any vacant room matches student's preferred room (block + room type)
    const matchingPrefRoom = vacantRooms.find((r) =>
      isRoomMatchingPreference(r, prefBlock, prefRoomType)
    );

    if (matchingPrefRoom) {
      // PREFERRED ROOM IS AVAILABLE! Auto-select it
      setAssignModalBlockFilter(matchingPrefRoom.block.name);
      setSelectedAssignRoomId(matchingPrefRoom.id);
      setSelectedAssignBed(getFirstFreeBedInRoom(matchingPrefRoom));
    } else {
      // PREFERRED ROOM NOT AVAILABLE -> ALLOCATE WHAT'S FREE!
      // Check if any other room in preferred block has vacancy
      const freeInPrefBlock = vacantRooms.find((r) => {
        if (!prefBlock) return false;
        const pB = prefBlock.toLowerCase();
        return (
          r.block.name.toLowerCase().includes(pB) ||
          pB.includes(r.block.name.toLowerCase()) ||
          r.block.code.toLowerCase().includes(pB)
        );
      });

      const freeTarget = freeInPrefBlock || vacantRooms[0] || null;

      if (freeTarget) {
        setAssignModalBlockFilter(freeTarget.block.name);
        setSelectedAssignRoomId(freeTarget.id);
        setSelectedAssignBed(getFirstFreeBedInRoom(freeTarget));
      } else {
        const defaultBlock = compatibleBlocks.length > 0 ? compatibleBlocks[0].name : 'ALL';
        setAssignModalBlockFilter(defaultBlock);
        setSelectedAssignRoomId('');
        setSelectedAssignBed('');
      }
    }

    setIsAssignModalOpen(true);
  };

  // Filter blocks list for assign modal strictly by gender compatibility
  const filteredBlocksForAssignModal = useMemo(() => {
    if (!assignStudentTarget) return blocks.filter((b) => b.status === 'ACTIVE');
    const isGirl = isTargetFemale(assignStudentTarget);
    return blocks.filter((b) => b.status === 'ACTIVE' && isBlockCompatibleWithGender(b, isGirl));
  }, [blocks, assignStudentTarget]);

  // Rooms available for pending allocation (Strictly Gender Scoped and Preference Prioritized)
  const availableRoomsForPending = useMemo(() => {
    if (!assignStudentTarget) return [];
    const isGirlTarget = isTargetFemale(assignStudentTarget);
    const prefBlock = (assignStudentTarget.preferences.blockPreference || '').trim();
    const roomPref = (assignStudentTarget.preferences.roomPreference || '').trim();

    const candidateRooms = rooms.filter((r) => {
      if (r.status !== 'ACTIVE') return false;
      if (r.occupancy >= r.capacity) return false;

      // Enforce Gender Scoping
      if (!isBlockCompatibleWithGender(r.block, isGirlTarget)) return false;

      if (assignModalBlockFilter !== 'ALL') {
        const matchesName = r.block.name.toLowerCase().includes(assignModalBlockFilter.toLowerCase());
        const matchesCode = r.block.code.toLowerCase().includes(assignModalBlockFilter.toLowerCase());
        const matchesId = r.blockId === assignModalBlockFilter;
        return matchesName || matchesCode || matchesId;
      }
      return true;
    });

    // Sort: Preferred room matches FIRST, then same block, then room number
    return candidateRooms.sort((a, b) => {
      const aPrefMatch = isRoomMatchingPreference(a, prefBlock, roomPref) ? 1 : 0;
      const bPrefMatch = isRoomMatchingPreference(b, prefBlock, roomPref) ? 1 : 0;
      if (aPrefMatch !== bPrefMatch) return bPrefMatch - aPrefMatch;

      const pB = prefBlock.toLowerCase();
      const aBlockMatch = pB && (a.block.name.toLowerCase().includes(pB) || pB.includes(a.block.name.toLowerCase())) ? 1 : 0;
      const bBlockMatch = pB && (b.block.name.toLowerCase().includes(pB) || pB.includes(b.block.name.toLowerCase())) ? 1 : 0;
      if (aBlockMatch !== bBlockMatch) return bBlockMatch - aBlockMatch;

      return a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true });
    });
  }, [rooms, assignModalBlockFilter, assignStudentTarget]);

  // Check if student's preferred room (or room type & block) is available in current inventory
  const preferredRoomAvailability = useMemo(() => {
    if (!assignStudentTarget) return null;
    const isGirlTarget = isTargetFemale(assignStudentTarget);
    const prefRoom = (assignStudentTarget.preferences.roomPreference || '').trim();
    const prefBlock = (assignStudentTarget.preferences.blockPreference || '').trim();

    const vacantCompatibleRooms = rooms.filter((r) => {
      if (r.status !== 'ACTIVE' || r.occupancy >= r.capacity || r.availableBeds <= 0) return false;
      return isBlockCompatibleWithGender(r.block, isGirlTarget);
    });

    const matchingRooms = vacantCompatibleRooms.filter((r) =>
      isRoomMatchingPreference(r, prefBlock, prefRoom)
    );

    const vacantInPrefBlock = vacantCompatibleRooms.filter((r) => {
      if (!prefBlock) return true;
      const pB = prefBlock.toLowerCase();
      return (
        r.block.name.toLowerCase().includes(pB) ||
        pB.includes(r.block.name.toLowerCase()) ||
        r.block.code.toLowerCase().includes(pB)
      );
    });

    return {
      isAvailable: matchingRooms.length > 0,
      matchingCount: matchingRooms.length,
      matchingRooms,
      hasVacantInPrefBlock: vacantInPrefBlock.length > 0,
      vacantInPrefBlockCount: vacantInPrefBlock.length,
      totalFreeRooms: vacantCompatibleRooms.length,
    };
  }, [rooms, assignStudentTarget]);

  // Check if student's preferred room is available for View modal
  const viewStudentPreferredRoomAvailability = useMemo(() => {
    if (!viewStudentTarget) return null;
    const isGirlTarget = isTargetFemale(viewStudentTarget);
    const prefRoom = (viewStudentTarget.preferences.roomPreference || '').trim();
    const prefBlock = (viewStudentTarget.preferences.blockPreference || '').trim();

    const matchingRooms = rooms.filter((r) => {
      if (r.status !== 'ACTIVE' || r.occupancy >= r.capacity || r.availableBeds <= 0) return false;
      if (!isBlockCompatibleWithGender(r.block, isGirlTarget)) return false;
      return isRoomMatchingPreference(r, prefBlock, prefRoom);
    });

    return {
      isAvailable: matchingRooms.length > 0,
      matchingCount: matchingRooms.length,
    };
  }, [rooms, viewStudentTarget]);

  // Selected room details in assign modal
  const selectedAssignRoom = useMemo(() => {
    return rooms.find((r) => r.id === selectedAssignRoomId) || null;
  }, [rooms, selectedAssignRoomId]);

  // Confirm Assign Pending Student to Room
  const handleConfirmAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignStudentTarget) return;
    setAssignError(null);

    if (!selectedAssignRoomId) {
      setAssignError('Please select a room with available vacancy.');
      return;
    }

    if (!isWardenVerified) {
      setIsWardenVerified(true);
    }

    setIsAssigning(true);
    try {
      const res = await managementApiService.allocateStudent({
        roomId: selectedAssignRoomId,
        studentId: assignStudentTarget.studentId,
        bedNumber: selectedAssignBed.trim() ? selectedAssignBed.trim() : undefined,
      });

      const targetRoom = rooms.find((r) => r.id === selectedAssignRoomId);
      const studentName = assignStudentTarget.name;
      const studentJntu = assignStudentTarget.jntuNo;
      const studentEmail = assignStudentTarget.email;
      const blockName = targetRoom ? targetRoom.block.name : 'Hostel Block';
      const roomNumber = targetRoom ? targetRoom.roomNumber : 'Room';
      const bedNumber = selectedAssignBed.trim() || 'Bed-1';

      showToast(res.message || `Assigned ${studentName} successfully!`);
      setIsAssignModalOpen(false);
      setAssignStudentTarget(null);

      setCredentialsModalData({
        name: studentName,
        jntuNo: studentJntu,
        email: studentEmail,
        blockName,
        roomNumber,
        bedNumber,
        passwordHint: 'Password@123',
      });
      setIsCredentialsModalOpen(true);
      fetchPendingAllocations(false);
      fetchRooms(true);
      fetchAllocations();
      window.dispatchEvent(new CustomEvent('hms_room_inventory_changed'));
    } catch (err: any) {
      setAssignError(err.message || 'Failed to allocate student to room.');
    } finally {
      setIsAssigning(false);
    }
  };

  // Open Reject Modal
  const handleOpenRejectModal = (item: PendingAllocationItem) => {
    setRejectStudentTarget(item);
    setRejectReason('');
    setRejectError(null);
    setIsRejectModalOpen(true);
  };

  // Confirm Reject Pending Allocation
  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectStudentTarget) return;
    setRejectError(null);

    if (!rejectReason.trim() || rejectReason.trim().length < 4) {
      setRejectError('Please provide a specific reason for rejection (min 4 characters).');
      return;
    }

    setIsRejecting(true);
    try {
      const res = await managementApiService.rejectPendingAllocation(
        rejectStudentTarget.studentId,
        rejectReason.trim()
      );

      showToast(res.message || `Allocation request for ${rejectStudentTarget.name} rejected.`);
      setIsRejectModalOpen(false);
      setRejectStudentTarget(null);
      fetchPendingAllocations(false);
      fetchRooms(true);
      fetchAllocations();
      window.dispatchEvent(new CustomEvent('hms_room_inventory_changed'));
    } catch (err: any) {
      setRejectError(err.message || 'Failed to reject allocation request.');
    } finally {
      setIsRejecting(false);
    }
  };

  // Open View Modal
  const handleOpenViewModal = (item: PendingAllocationItem) => {
    setViewStudentTarget(item);
    setIsViewModalOpen(true);
  };

  // =========================================================================
  //                  ROOMS INVENTORY CRUD HANDLERS
  // =========================================================================

  const handleOpenCreateModal = () => {
    setEditingRoom(null);
    const activeBlocks = blocks.filter((b) => b.status === 'ACTIVE');
    setRoomFormData({
      blockId: activeBlocks.length > 0 ? activeBlocks[0].id : '',
      roomNumber: '',
      floor: 1,
      roomType: '2 Sharing Room',
      capacity: 2,
      status: 'ACTIVE',
    });
    setRoomFormError(null);
    setIsRoomModalOpen(true);
  };

  const handleOpenEditModal = (room: RoomItem) => {
    setEditingRoom(room);
    setRoomFormData({
      blockId: room.blockId,
      roomNumber: room.roomNumber,
      floor: room.floor || 1,
      roomType: formatRoomType(room.roomType) || '2 Sharing Room',
      capacity: room.capacity,
      status: room.status,
    });
    setRoomFormError(null);
    setIsRoomModalOpen(true);
  };

  const handleSubmitRoomForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setRoomFormError(null);

    if (!roomFormData.blockId) {
      setRoomFormError('Please select a block for the room.');
      return;
    }
    if (!roomFormData.roomNumber.trim()) {
      setRoomFormError('Room number is required.');
      return;
    }
    if (roomFormData.capacity <= 0 || roomFormData.capacity > 10) {
      setRoomFormError('Capacity must be between 1 and 10.');
      return;
    }

    // Bed-to-member sharing capacity validation (BUG-101)
    const detectedSharing = extractSharingCapacityFromRoomType(roomFormData.roomType);
    if (detectedSharing !== null && detectedSharing !== Number(roomFormData.capacity)) {
      setRoomFormError(
        `Invalid bed-to-member capacity configuration: Room is configured with ${roomFormData.capacity} bed(s) but has a sharing capacity of ${detectedSharing} members. The number of beds must match the sharing capacity.`
      );
      return;
    }

    setIsSubmittingRoom(true);
    try {
      if (editingRoom) {
        await managementApiService.updateRoom(editingRoom.id, roomFormData);
        showToast(`Room '${roomFormData.roomNumber}' updated successfully.`);
      } else {
        await managementApiService.createRoom(roomFormData);
        showToast(`Room '${roomFormData.roomNumber}' created successfully.`);
      }
      setIsRoomModalOpen(false);
      fetchRooms(false);
      window.dispatchEvent(new CustomEvent('hms_room_inventory_changed'));
    } catch (err: any) {
      setRoomFormError(err.message || 'Failed to save room.');
    } finally {
      setIsSubmittingRoom(false);
    }
  };

  const handleOpenAllocateModal = async (prefillRoom?: RoomItem) => {
    setAllocateError(null);
    setAllocateBedNumber('');
    setIsAllocateModalOpen(true);

    const activeBlocks = blocks.filter((b) => b.status === 'ACTIVE');
    const defaultBlockId = prefillRoom ? prefillRoom.blockId : activeBlocks.length > 0 ? activeBlocks[0].id : '';
    setAllocateBlockId(defaultBlockId);
    setAllocateRoomId(prefillRoom ? prefillRoom.id : '');

    try {
      const res = await managementApiService.getEligibleStudents();
      setEligibleStudents(res.students || []);
      setAllocateStudentId(res.students.length > 0 ? res.students[0].id : '');
    } catch (err) {
      console.error('Failed to load eligible students:', err);
    }
  };

  const availableRoomsForAllocation = useMemo(() => {
    if (!allocateBlockId) return [];
    return rooms.filter(
      (r) => r.blockId === allocateBlockId && r.status === 'ACTIVE' && r.occupancy < r.capacity
    );
  }, [rooms, allocateBlockId]);

  const handleSubmitAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setAllocateError(null);

    if (!allocateRoomId) {
      setAllocateError('Please select a room with vacancy.');
      return;
    }
    if (!allocateStudentId) {
      setAllocateError('Please select an eligible student.');
      return;
    }

    setIsSubmittingAllocation(true);
    try {
      const res = await managementApiService.allocateStudent({
        roomId: allocateRoomId,
        studentId: allocateStudentId,
        bedNumber: allocateBedNumber.trim() ? allocateBedNumber.trim() : undefined,
      });

      const targetRoom = rooms.find((r) => r.id === allocateRoomId);
      const student = eligibleStudents.find((s) => s.id === allocateStudentId);

      showToast(res.message || 'Student allocated successfully.');
      setIsAllocateModalOpen(false);

      if (student) {
        setCredentialsModalData({
          name: student.name,
          jntuNo: student.jntuNo,
          email: student.email,
          blockName: targetRoom ? targetRoom.block.name : 'Hostel Block',
          roomNumber: targetRoom ? targetRoom.roomNumber : 'Room',
          bedNumber: allocateBedNumber.trim() || 'Bed-1',
          passwordHint: 'Password@123',
        });
        setIsCredentialsModalOpen(true);
      }
      fetchRooms(false);
      fetchPendingAllocations(true);
      fetchAllocations();
      window.dispatchEvent(new CustomEvent('hms_room_inventory_changed'));
    } catch (err: any) {
      setAllocateError(err.message || 'Failed to allocate student to room.');
    } finally {
      setIsSubmittingAllocation(false);
    }
  };

  const handleConfirmVacate = async () => {
    if (!vacateModalData) return;
    setIsVacating(true);
    setVacateError(null);

    try {
      const res = await managementApiService.vacateStudent(vacateModalData.allocationId);
      showToast(res.message || 'Student vacated successfully.');
      setVacateModalData(null);
      fetchRooms(false);
      fetchPendingAllocations(true);
      fetchAllocations();
      window.dispatchEvent(new CustomEvent('hms_room_inventory_changed'));
    } catch (err: any) {
      setVacateError(err.message || 'Failed to vacate resident.');
    } finally {
      setIsVacating(false);
    }
  };

  const handleOpenReallocateModal = (alloc: {
    allocationId: string;
    studentId: string;
    studentName: string;
    currentRoomNumber: string;
    currentBlockName: string;
    currentBedNumber?: string | null;
  }) => {
    setReallocateModalData(alloc);
    setReallocateError(null);
    setNewBedNumber('');

    const activeBlocks = blocks.filter((b) => b.status === 'ACTIVE');
    const firstBlockId = activeBlocks.length > 0 ? activeBlocks[0].id : '';
    setTargetBlockId(firstBlockId);

    const vacantRooms = rooms.filter(
      (r) => r.blockId === firstBlockId && r.status === 'ACTIVE' && r.occupancy < r.capacity
    );
    setTargetRoomId(vacantRooms.length > 0 ? vacantRooms[0].id : '');
  };

  const handleConfirmReallocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reallocateModalData) return;
    setReallocateError(null);

    if (!targetRoomId) {
      setReallocateError('Please select a target room with available vacancy.');
      return;
    }

    setIsReallocating(true);
    try {
      const res = await managementApiService.reallocateStudent(reallocateModalData.allocationId, {
        targetRoomId,
        newBedNumber: newBedNumber.trim() ? newBedNumber.trim() : undefined,
      });

      const destRoom = (res as any).destinationRoom || (res.allocation as any)?.room?.roomNumber;
      const destBlock = (res as any).destinationBlock || (res.allocation as any)?.room?.block?.name;
      const destBed = (res as any).destinationBed || (res.allocation as any)?.bedNumber;

      showToast(
        res.message ||
        `Student ${reallocateModalData.studentName} reallocated to ${destBlock ? destBlock + ' ' : ''}Room ${destRoom || 'destination'} (${destBed || 'Bed Assigned'}).`
      );
      setReallocateModalData(null);
      fetchRooms(false);
      fetchPendingAllocations(false);
      fetchAllocations();
      window.dispatchEvent(new CustomEvent('hms_room_inventory_changed'));
    } catch (err: any) {
      setReallocateError(err.message || 'Failed to reallocate resident.');
    } finally {
      setIsReallocating(false);
    }
  };

  const handleConfirmDeleteRoom = async () => {
    if (!deleteRoomTarget) return;
    setIsDeletingRoom(true);
    setDeleteRoomError(null);

    try {
      await managementApiService.deleteRoom(deleteRoomTarget.id);
      showToast(`Room '${deleteRoomTarget.roomNumber}' deleted successfully.`);
      setDeleteRoomTarget(null);
      fetchRooms(false);
      window.dispatchEvent(new CustomEvent('hms_room_inventory_changed'));
    } catch (err: any) {
      setDeleteRoomError(err.message || 'Failed to delete room.');
    } finally {
      setIsDeletingRoom(false);
    }
  };

  // Helper date formatter
  const formatDate = (isoStr: string) => {
    if (!isoStr) return 'N/A';
    try {
      const d = new Date(isoStr);
      return d.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return isoStr;
    }
  };

  // =========================================================================
  //                                  RENDER
  // =========================================================================

  return (
    <div className="room-mgmt-page" style={{ padding: 'clamp(1rem, 2.5vw, 2rem)' }}>
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`toast-alert ${toastMessage.type === 'success' ? 'toast-success' : 'toast-error'}`}
          role="status"
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 18px',
            borderRadius: '8px',
            boxShadow: '0 4px 14px rgba(0,0,0,0.15)',
            background: toastMessage.type === 'success' ? '#10B981' : '#EF4444',
            color: '#FFFFFF',
            fontWeight: 500,
          }}
        >
          {toastMessage.type === 'success' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Top Header Control Bar - Screenshot 7 Exact Alignment */}
      <div className="room-allocation-top-bar">
        {/* Left Title & Pending Badge & Scope Indicator */}
        <div className="room-allocation-title-group" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <h1 className="room-allocation-main-title">Room Allocation</h1>
          <div className="pending-allocations-badge" aria-live="polite">
            <span className="pending-badge-pulse-dot" />
            <span>{pendingCount} pending allocations</span>
          </div>

          {/* Authoritative Hostel Scope Indicator */}
          {user?.hostelScope === 'GIRLS' || user?.role === 'CHIEF_WARDEN_GIRLS' || user?.role === 'WARDEN_GIRLS' ? (
            <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '3px 10px', borderRadius: '12px', background: '#FCE7F3', color: '#BE185D', border: '1px solid #FBCFE8' }}>
              🚺 Girls Hostel Only
            </span>
          ) : user?.hostelScope === 'BOYS' || user?.role === 'CHIEF_WARDEN_BOYS' || user?.role === 'WARDEN_BOYS' ? (
            <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '3px 10px', borderRadius: '12px', background: '#DBEAFE', color: '#1D4ED8', border: '1px solid #BFDBFE' }}>
              🚹 Boys Hostel Only
            </span>
          ) : (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', marginLeft: '0.25rem' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569' }}>Hostel:</span>
              <select
                value={adminHostelScope}
                onChange={(e) => setAdminHostelScope(e.target.value as any)}
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  padding: '3px 8px',
                  borderRadius: '6px',
                  border: '1px solid #CBD5E1',
                  background: '#FFFFFF',
                  color: '#1E293B',
                  cursor: 'pointer',
                }}
                title="Filter by Girls Hostel or Boys Hostel"
              >
                <option value="ALL">🌐 All Hostels (Boys & Girls)</option>
                <option value="BOYS">🚹 Boys Hostel Only</option>
                <option value="GIRLS">🚺 Girls Hostel Only</option>
              </select>
            </div>
          )}
        </div>

        {/* Right Toolbar Controls: Search input, Filter, Refresh */}
        <div className="room-allocation-toolbar">
          <div className="allocation-search-pill">
            <Search size={16} className="search-pill-icon" />
            <input
              type="text"
              className="search-pill-input"
              placeholder="Search by resident ID or name"
              value={residentSearchQuery}
              onChange={(e) => setResidentSearchQuery(e.target.value)}
              aria-label="Search by resident ID or name"
            />
            {residentSearchQuery && (
              <button
                type="button"
                onClick={() => setResidentSearchQuery('')}
                className="search-pill-clear"
                title="Clear search query"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsFilterModalOpen(true)}
            className="btn-navy-action"
            title="Filter allocations by block or room type"
          >
            <SlidersHorizontal size={15} />
            <span>Filter</span>
            {(pendingBlockFilter !== 'ALL' || pendingRoomTypeFilter !== 'ALL') && (
              <span className="filter-active-dot" />
            )}
          </button>

          <button
            type="button"
            onClick={() => fetchPendingAllocations(true)}
            className="btn-ghost-action"
            title="Fetch authoritative pending records from PostgreSQL"
            disabled={pendingRefreshing}
          >
            <RotateCw size={15} className={pendingRefreshing ? 'spin-anim' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="allocation-subtabs-row" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'rooms'}
          onClick={() => setActiveTab('rooms')}
          className={`allocation-subtab-item ${activeTab === 'rooms' ? 'active' : ''}`}
        >
          <LayoutGrid size={15} />
          <span>Room Inventory</span>
          <span className="subtab-count-pill">{rooms.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'pending'}
          onClick={() => setActiveTab('pending')}
          className={`allocation-subtab-item ${activeTab === 'pending' ? 'active' : ''}`}
        >
          <Users size={15} />
          <span>Bed Allocation Queue</span>
          <span className="subtab-count-pill">{pendingCount}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'allocations'}
          onClick={() => setActiveTab('allocations')}
          className={`allocation-subtab-item ${activeTab === 'allocations' ? 'active' : ''}`}
        >
          <History size={15} />
          <span>Occupants & Bed Registry</span>
          <span className="subtab-count-pill">{allocations.length}</span>
        </button>
      </div>

      {/* Active Filters Bar */}
      {(pendingBlockFilter !== 'ALL' || pendingRoomTypeFilter !== 'ALL' || residentSearchQuery.trim()) && activeTab === 'pending' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', padding: '0.65rem 0', margin: '0 0 0.5rem' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748B' }}>Active Filters:</span>
          {pendingBlockFilter !== 'ALL' && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', backgroundColor: '#EFF6FF', color: '#1D4ED8', padding: '3px 8px', borderRadius: '6px', fontSize: '0.8rem', fontWeight: 500, border: '1px solid #BFDBFE' }}>
              Block: {pendingBlockFilter}
              <button
                type="button"
                onClick={() => setPendingBlockFilter('ALL')}
                style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0, display: 'flex', color: '#1D4ED8' }}
                title="Remove block filter"
              >
                <X size={12} />
              </button>
            </span>
          )}
          {pendingRoomTypeFilter !== 'ALL' && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', backgroundColor: '#EFF6FF', color: '#1D4ED8', padding: '3px 8px', borderRadius: '6px', fontSize: '0.8rem', fontWeight: 500, border: '1px solid #BFDBFE' }}>
              Room: {pendingRoomTypeFilter}
              <button
                type="button"
                onClick={() => setPendingRoomTypeFilter('ALL')}
                style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0, display: 'flex', color: '#1D4ED8' }}
                title="Remove room filter"
              >
                <X size={12} />
              </button>
            </span>
          )}
          {residentSearchQuery.trim() && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', backgroundColor: '#EFF6FF', color: '#1D4ED8', padding: '3px 8px', borderRadius: '6px', fontSize: '0.8rem', fontWeight: 500, border: '1px solid #BFDBFE' }}>
              Search: "{residentSearchQuery}"
              <button
                type="button"
                onClick={() => setResidentSearchQuery('')}
                style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0, display: 'flex', color: '#1D4ED8' }}
                title="Clear search"
              >
                <X size={12} />
              </button>
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setPendingBlockFilter('ALL');
              setPendingRoomTypeFilter('ALL');
              setResidentSearchQuery('');
            }}
            style={{ border: 'none', background: 'none', color: '#DC2626', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', padding: '2px 6px', textDecoration: 'underline' }}
          >
            Clear All
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/*              TAB 1: PENDING ALLOCATIONS (STEP 3)                  */}
      {/* ================================================================= */}
      {activeTab === 'pending' && (
        <div className="allocation-view-container">
          {/* Guidance Banner Clarifying Relationship with Admissions / Hostel Applications */}
          <div
            style={{
              background: '#F8FAFC',
              border: '1px solid #E2E8F0',
              borderRadius: '12px',
              padding: '0.9rem 1.25rem',
              marginBottom: '1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <Users size={18} style={{ color: '#2563EB', flexShrink: 0 }} />
              <span style={{ fontSize: '0.85rem', color: '#334155', fontWeight: 500 }}>
                <strong>Bed Allocation Queue:</strong> Students awaiting physical bed placement in residential blocks. To review, verify, or approve incoming registration applications, visit <strong>Hostel Applications</strong>.
              </span>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('/management/hostel-applications')}
                className="btn-light-secondary"
                style={{
                  fontSize: '0.8rem',
                  padding: '0.4rem 0.8rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  background: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontWeight: 600,
                  color: '#151B54',
                }}
              >
                <ClipboardList size={14} /> Review Admissions Queue →
              </button>
            )}
          </div>
          {/* Loading State */}
          {pendingLoading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: '#64748B' }}>
              <div className="spin-anim" style={{ display: 'inline-block', marginBottom: '0.5rem' }}>
                <RotateCw size={30} />
              </div>
              <p>Loading pending allocations from PostgreSQL...</p>
            </div>
          ) : pendingError ? (
            <div
              className="state-card error-state"
              style={{
                padding: '2rem',
                textAlign: 'center',
                backgroundColor: '#FEF2F2',
                border: '1px solid #FCA5A5',
                borderRadius: '12px',
              }}
            >
              <AlertTriangle size={32} style={{ color: '#DC2626', margin: '0 auto 0.5rem' }} />
              <h3 style={{ color: '#991B1B', margin: '0 0 0.5rem' }}>Database Error</h3>
              <p style={{ color: '#B91C1C', margin: '0 0 1rem' }}>{pendingError}</p>
              <button
                type="button"
                onClick={() => fetchPendingAllocations(false)}
                className="btn-navy-primary"
              >
                Retry
              </button>
            </div>
          ) : pendingAllocations.length === 0 ? (
            <div className="allocation-empty-state">
              <Users size={40} style={{ color: '#94A3B8' }} />
              <h3 className="empty-state-title">No pending allocations found</h3>
              <p className="empty-state-desc">
                {residentSearchQuery || pendingBlockFilter !== 'ALL' || pendingRoomTypeFilter !== 'ALL'
                  ? `No resident applications matched the active search or filter criteria (${pendingCount} total pending request${pendingCount !== 1 ? 's' : ''} in database).`
                  : pendingCount > 0
                  ? `${pendingCount} pending allocation request${pendingCount !== 1 ? 's' : ''} exist in the database.`
                  : 'All resident accommodations are currently allocated or processed in the database.'}
              </p>
              {residentSearchQuery || pendingBlockFilter !== 'ALL' || pendingRoomTypeFilter !== 'ALL' ? (
                <button
                  type="button"
                  onClick={() => {
                    setResidentSearchQuery('');
                    setPendingBlockFilter('ALL');
                    setPendingRoomTypeFilter('ALL');
                  }}
                  className="btn-light-secondary"
                  style={{ marginTop: '0.5rem' }}
                >
                  Clear Filters & Show All ({pendingCount})
                </button>
              ) : pendingCount > 0 ? (
                <button
                  type="button"
                  onClick={() => fetchPendingAllocations(true)}
                  className="btn-navy-action"
                  style={{ marginTop: '0.5rem' }}
                >
                  <RotateCw size={14} /> Refresh Pending Allocations
                </button>
              ) : null}
            </div>
          ) : (
            /* Pending Allocation Cards List */
            <div className="pending-cards-container">
              {pendingAllocations.map((item) => (
                <article key={item.id} className="pending-resident-card" aria-label={`Allocation request for ${item.name}`}>
                  {/* Top Section: Avatar + Student Name/JNTU + Submission Date */}
                  <div className="pending-card-header-row">
                    <div className="pending-student-info">
                      <div className="student-avatar-badge" aria-hidden="true">
                        {item.name
                          .split(' ')
                          .filter(Boolean)
                          .map((n) => n[0])
                          .slice(0, 2)
                          .join('')
                          .toUpperCase()}
                      </div>
                      <div className="student-identity-block">
                        <h2 className="student-full-name">{item.name}</h2>
                        <span className="student-jntu-id">{item.jntuNo}</span>
                      </div>
                    </div>

                    <div className="pending-submission-date" title={`Submission date: ${item.createdAt}`}>
                      <span>{formatDate(item.createdAt)}</span>
                    </div>
                  </div>

                  {/* Card Details Grid (Screenshot 7 Exact 4-Column Layout) */}
                  <div className="pending-card-details-grid">
                    {/* 1. CONTACT */}
                    <div className="detail-col">
                      <span className="col-heading">CONTACT</span>
                      <div className="detail-row" title={item.phone}>
                        <Phone size={13} style={{ color: '#64748B', flexShrink: 0 }} />
                        <span>{item.phone}</span>
                      </div>
                      <div className="detail-row" title={item.email}>
                        <Mail size={13} style={{ color: '#64748B', flexShrink: 0 }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.email}</span>
                      </div>
                    </div>

                    {/* 2. COURSE INFO */}
                    <div className="detail-col">
                      <span className="col-heading">COURSE INFO</span>
                      <div className="col-bold-text">{item.courseInfo.degree}</div>
                      <div className="col-sub-text">
                        {item.courseInfo.department} • {item.courseInfo.year}, {item.courseInfo.semester}
                      </div>
                    </div>

                    {/* 3. PREFERENCE */}
                    <div className="detail-col">
                      <span className="col-heading">PREFERENCE</span>
                      <div className="col-bold-text">{item.preferences.roomPreference}</div>
                      <div className="col-sub-text">
                        Block: {item.preferences.blockPreference} • Floor: {item.preferences.floorPreference}
                      </div>
                    </div>

                    {/* 4. DOCUMENTS */}
                    <div className="detail-col">
                      <span className="col-heading">DOCUMENTS</span>
                      <div className="status-badge-row">
                        <span className="badge-meta-label">Photos</span>
                        <span className="badge-pill badge-sky">{item.documents.photos || 'SUBMITTED'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons Row: Assign (Navy), Reject (Red), View (Gray) */}
                  <div className="pending-card-actions-bar">
                    <button
                      type="button"
                      onClick={() => handleOpenAssignModal(item)}
                      className="btn-card-action btn-assign-navy"
                      title={`Accept and allocate room to ${item.name}`}
                    >
                      <Bookmark size={14} />
                      <span>Assign</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenRejectModal(item)}
                      className="btn-card-action btn-reject-red"
                      title={`Reject registration for ${item.name}`}
                    >
                      <X size={14} />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenViewModal(item)}
                      className="btn-card-action btn-view-gray"
                      title={`Review submitted registration details for ${item.name}`}
                    >
                      <Search size={14} />
                      <span>View</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Pagination Controls */}
          {pendingTotalPages > 1 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '1rem 0',
                borderTop: '1px solid #E2E8F0',
                marginTop: '1rem',
              }}
            >
              <span style={{ fontSize: '0.85rem', color: '#64748B' }}>
                Showing {(pendingPage - 1) * pendingLimit + 1} to{' '}
                {Math.min(pendingPage * pendingLimit, pendingTotal)} of {pendingTotal} pending allocations
              </span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setPendingPage((p) => Math.max(1, p - 1))}
                  disabled={pendingPage === 1}
                  className="btn-light-secondary"
                  style={{ minHeight: '36px', padding: '0.4rem 0.8rem' }}
                >
                  <ChevronLeft size={16} />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPendingPage((p) => Math.min(pendingTotalPages, p + 1))}
                  disabled={pendingPage >= pendingTotalPages}
                  className="btn-light-secondary"
                  style={{ minHeight: '36px', padding: '0.4rem 0.8rem' }}
                >
                  <span>Next</span>
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/*              TAB 2: ROOMS OVERVIEW (PRESERVED)                    */}
      {/* ================================================================= */}
      {activeTab === 'rooms' && (
        <div>
          {/* Header Section */}
          <div className="room-page-header">
            <div className="room-header-title-group">
              <h1>
                <BedDouble size={26} style={{ color: '#151B54' }} />
                Room Inventory Management
              </h1>
              <p>Configure room records, capacities, and monitor live vacancy across blocks.</p>
            </div>

            <div className="room-header-actions">
              <button
                type="button"
                onClick={() => handleOpenAllocateModal()}
                className="btn-primary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.55rem 1rem',
                  backgroundColor: '#0F766E',
                }}
              >
                <UserPlus size={16} />
                <span>Allocate Student</span>
              </button>

              <button
                type="button"
                onClick={handleOpenCreateModal}
                className="btn-primary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.55rem 1rem',
                  backgroundColor: '#151B54',
                }}
              >
                <Plus size={16} />
                <span>Add Room</span>
              </button>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="room-filter-toolbar" style={{ margin: '1.25rem 0' }}>
            <div className="room-search-box">
              <Search size={16} className="search-icon" />
              <input
                type="text"
                placeholder="Search room number, block name..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="Search"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="room-search-clear"
                  title="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="room-filter-controls">
              <select
                value={blockFilter}
                onChange={(e) => setBlockFilter(e.target.value)}
                className="room-filter-select"
                aria-label="Filter by block"
              >
                <option value="ALL">All Blocks</option>
                {blocks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="room-filter-select"
                aria-label="Filter by room status"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
                <option value="UNDER_MAINTENANCE">Maintenance</option>
              </select>

              <select
                value={occupancyFilter}
                onChange={(e) => setOccupancyFilter(e.target.value)}
                className="room-filter-select"
                aria-label="Filter by occupancy"
              >
                <option value="ALL">All Occupancy</option>
                <option value="OCCUPIED">Fully Occupied</option>
                <option value="PARTIALLY_OCCUPIED">Partially Occupied</option>
                <option value="VACANT">Fully Vacant</option>
              </select>
            </div>
          </div>

          {/* Rooms Grid */}
          {isLoading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: '#64748B' }}>
              <div className="spin-anim" style={{ display: 'inline-block', marginBottom: '0.5rem' }}>
                <RotateCw size={28} />
              </div>
              <p>Loading rooms from PostgreSQL...</p>
            </div>
          ) : error ? (
            <div
              style={{
                padding: '1.5rem',
                textAlign: 'center',
                backgroundColor: '#FEF2F2',
                border: '1px solid #FCA5A5',
                borderRadius: '8px',
                color: '#DC2626',
              }}
            >
              <AlertTriangle size={28} style={{ margin: '0 auto 0.5rem' }} />
              <p>{error}</p>
            </div>
          ) : (
            <div className="rooms-cards-grid">
              {rooms.map((room) => {
                const isFull = room.occupancy >= room.capacity;
                return (
                  <div key={room.id} className="room-display-card">
                    <div className="room-card-head">
                      <div>
                        <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0F172A' }}>
                          Room {room.roomNumber}
                        </h3>
                        <span style={{ fontSize: '0.8rem', color: '#64748B' }}>
                          {room.block.name} • Floor {room.floor || 1}
                        </span>
                      </div>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: '9999px',
                          backgroundColor: isFull ? '#F1F5F9' : '#DEF7EC',
                          color: isFull ? '#475569' : '#03543F',
                        }}
                      >
                        {room.occupancy}/{room.capacity} ({room.availableBeds} beds free)
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
                      <button
                        type="button"
                        onClick={() => handleOpenAllocateModal(room)}
                        className="btn-secondary"
                        style={{ flex: 1, padding: '0.45rem', fontSize: '0.8rem' }}
                        disabled={isFull}
                      >
                        Allocate
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(room)}
                        className="btn-secondary"
                        style={{ padding: '0.45rem 0.65rem' }}
                        title="Edit room"
                      >
                        <Edit2 size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteRoomTarget(room)}
                        className="btn-secondary"
                        style={{ padding: '0.45rem 0.65rem', color: '#DC2626' }}
                        title="Delete room"
                        disabled={room.occupancy > 0}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/*              TAB 3: ALLOCATIONS HISTORY (PRESERVED)               */}
      {/* ================================================================= */}
      {activeTab === 'allocations' && (
        <div>
          <div className="room-page-header">
            <div className="room-header-title-group">
              <h1>
                <History size={26} style={{ color: '#151B54' }} />
                Authoritative Allocations Log
              </h1>
              <p>Review current and past room assignments, occupied beds, and historical vacates.</p>
            </div>
            <button
              type="button"
              onClick={fetchAllocations}
              className="btn-secondary"
              disabled={allocationsLoading}
            >
              <RotateCw size={15} className={allocationsLoading ? 'spin-anim' : ''} />
              <span>Refresh Log</span>
            </button>
          </div>

          <div style={{ marginTop: '1rem', display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div className="allocation-search-pill" style={{ maxWidth: '360px', width: '100%' }}>
              <Search size={16} className="search-pill-icon" />
              <input
                type="text"
                className="search-pill-input"
                placeholder="Search history by resident name, ID, or room..."
                value={allocationSearchTerm}
                onChange={(e) => setAllocationSearchTerm(e.target.value)}
                aria-label="Search allocations history"
              />
              {allocationSearchTerm && (
                <button
                  type="button"
                  onClick={() => setAllocationSearchTerm('')}
                  className="search-pill-clear"
                  title="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <span style={{ fontSize: '0.85rem', color: '#64748B' }}>
              Showing {allocations.length} records
            </span>
          </div>

          <div style={{ marginTop: '1.25rem' }}>
            {allocationsLoading ? (
              <p style={{ textAlign: 'center', padding: '2rem', color: '#64748B' }}>Loading allocations...</p>
            ) : allocations.length === 0 ? (
              <p style={{ textAlign: 'center', padding: '2rem', color: '#64748B' }}>No allocations found.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {allocations.map((a) => (
                  <div
                    key={a.id}
                    style={{
                      padding: '1rem',
                      background: '#FFFFFF',
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                    }}
                  >
                    <div>
                      <strong style={{ color: '#0F172A' }}>{a.student.name}</strong>{' '}
                      <span style={{ color: '#64748B', fontSize: '0.85rem' }}>({a.student.jntuNo})</span>
                      <div style={{ fontSize: '0.825rem', color: '#475569', marginTop: '2px' }}>
                        {a.status === 'REALLOCATED' ? (
                          <>
                            <span style={{ textDecoration: 'line-through', color: '#94A3B8' }}>
                              From: {a.room.block.name} • Room {a.room.roomNumber} ({a.bedNumber || 'Bed Assigned'})
                            </span>
                            <div style={{ color: '#2563EB', fontWeight: 600, marginTop: '2px' }}>
                              ↳ Reallocated to: {(a.student as any).blockName || 'Target Block'} • Room {(a.student as any).roomNumber || 'Assigned'} ({(a.student as any).bedNumber || 'Bed Assigned'})
                            </div>
                          </>
                        ) : (
                          <span>{a.room.block.name} • Room {a.room.roomNumber} ({a.bedNumber || 'Bed Assigned'})</span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: '9999px',
                          backgroundColor: a.status === 'ACTIVE' ? '#DEF7EC' : a.status === 'REALLOCATED' ? '#EFF6FF' : '#F1F5F9',
                          color: a.status === 'ACTIVE' ? '#03543F' : a.status === 'REALLOCATED' ? '#1D4ED8' : '#64748B',
                          border: a.status === 'REALLOCATED' ? '1px solid #BFDBFE' : 'none',
                        }}
                      >
                        {a.status === 'REALLOCATED' ? `Reallocated → Room ${(a.student as any).roomNumber || ''}` : a.status}
                      </span>
                      {a.status === 'ACTIVE' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenReallocateModal({
                                allocationId: a.id,
                                studentId: a.student.id,
                                studentName: a.student.name,
                                currentRoomNumber: a.room.roomNumber,
                                currentBlockName: a.room.block.name,
                                currentBedNumber: a.bedNumber,
                              })
                            }
                            className="btn-light-secondary"
                            style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', minHeight: '30px' }}
                          >
                            Reallocate
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setVacateModalData({
                                allocationId: a.id,
                                studentName: a.student.name,
                                roomNumber: a.room.roomNumber,
                                blockName: a.room.block.name,
                                bedNumber: a.bedNumber,
                              })
                            }
                            className="btn-danger-card"
                            style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem', minHeight: '30px' }}
                          >
                            Vacate
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/*              MODAL 1: ASSIGN ROOM MODAL (STEP 3)                  */}
      {/* ================================================================= */}
      {isAssignModalOpen && assignStudentTarget && (
        <div className="mgmt-modal-backdrop" onClick={() => setIsAssignModalOpen(false)}>
          <div
            className="mgmt-notice-modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '580px', width: '92%' }}
          >
            <div className="notice-modal-header">
              <div className="notice-icon-circle" style={{ backgroundColor: '#EEF2FF', color: '#151B54' }}>
                <BedDouble size={20} />
              </div>
              <div>
                <h3 className="notice-modal-title" style={{ margin: 0 }}>
                  Accept & Allocate Student
                </h3>
                <span style={{ fontSize: '0.8rem', color: '#64748B' }}>
                  Student: <strong>{assignStudentTarget.name}</strong> | Roll No: <strong>{assignStudentTarget.jntuNo}</strong>
                </span>
              </div>
              <button
                type="button"
                className="notice-close-btn"
                onClick={() => setIsAssignModalOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmAssign}>
              <div className="notice-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {assignError && (
                  <div
                    style={{
                      padding: '8px 12px',
                      backgroundColor: '#FEF2F2',
                      border: '1px solid #FCA5A5',
                      borderRadius: '6px',
                      color: '#B91C1C',
                      fontSize: '0.85rem',
                    }}
                  >
                    {assignError}
                  </div>
                )}

                {/* Requested Preferences Summary & Warden Inspection Card */}
                <div
                  style={{
                    backgroundColor: '#F8FAFC',
                    padding: '0.85rem 1rem',
                    borderRadius: '10px',
                    border: '1px solid #E2E8F0',
                    fontSize: '0.825rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 800, color: '#151B54', letterSpacing: '0.04em', fontSize: '0.75rem' }}>
                      STUDENT DETAILS FOR WARDEN REVERIFICATION:
                    </span>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        backgroundColor: isGirlsBlockName(assignStudentTarget.preferences.blockPreference || '') ? '#FCE7F3' : '#DBEAFE',
                        color: isGirlsBlockName(assignStudentTarget.preferences.blockPreference || '') ? '#9D174D' : '#1E40AF',
                        padding: '2px 8px',
                        borderRadius: '9999px',
                      }}
                    >
                      {isGirlsBlockName(assignStudentTarget.preferences.blockPreference || '') ? 'GIRLS HOSTEL ALLOCATION' : 'BOYS HOSTEL ALLOCATION'}
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem', color: '#1E293B', fontSize: '0.82rem' }}>
                    <div>
                      <span style={{ color: '#64748B' }}>Full Name:</span> <strong>{assignStudentTarget.name}</strong>
                    </div>
                    <div>
                      <span style={{ color: '#64748B' }}>Roll / JNTU No:</span> <strong>{assignStudentTarget.jntuNo}</strong>
                    </div>
                    <div>
                      <span style={{ color: '#64748B' }}>Contact:</span> {assignStudentTarget.phone}
                    </div>
                    <div>
                      <span style={{ color: '#64748B' }}>Email:</span> {assignStudentTarget.email}
                    </div>
                    <div>
                      <span style={{ color: '#64748B' }}>Course & Dept:</span> {assignStudentTarget.courseInfo.degree} ({assignStudentTarget.courseInfo.department})
                    </div>
                    <div>
                      <span style={{ color: '#64748B' }}>Year & Sem:</span> {assignStudentTarget.courseInfo.year}, {assignStudentTarget.courseInfo.semester}
                    </div>
                  </div>

                  {/* Preferred Room & Live Vacancy Availability Indicator */}
                  <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '0.55rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <div style={{ fontSize: '0.82rem', color: '#0F172A' }}>
                        <span style={{ color: '#64748B' }}>Preferred Room Spec:</span>{' '}
                        <strong style={{ color: '#151B54' }}>{formatRoomType(assignStudentTarget.preferences.roomPreference) || '2 Sharing Room'}</strong>
                        {assignStudentTarget.preferences.blockPreference && (
                          <span style={{ color: '#475569', marginLeft: '6px' }}>
                            ({assignStudentTarget.preferences.blockPreference} • {assignStudentTarget.preferences.floorPreference || 'Any Floor'})
                          </span>
                        )}
                      </div>

                      {/* Availability Badge */}
                      {preferredRoomAvailability && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '3px 10px',
                            borderRadius: '9999px',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            backgroundColor: preferredRoomAvailability.isAvailable ? '#DEF7EC' : '#FEE2E2',
                            color: preferredRoomAvailability.isAvailable ? '#03543F' : '#991B1B',
                            border: preferredRoomAvailability.isAvailable ? '1px solid #BCF0DA' : '1px solid #F87171',
                            letterSpacing: '0.02em',
                          }}
                        >
                          <span
                            style={{
                              width: '7px',
                              height: '7px',
                              borderRadius: '50%',
                              backgroundColor: preferredRoomAvailability.isAvailable ? '#0E9F6E' : '#E02424',
                            }}
                          />
                          {preferredRoomAvailability.isAvailable
                            ? `PREFERRED ROOM AVAILABLE (${preferredRoomAvailability.matchingCount} VACANT)`
                            : 'PREFERRED ROOM NOT AVAILABLE'}
                        </span>
                      )}
                    </div>

                    {/* Availability Status Detailed Sub-text below preferred room */}
                    {preferredRoomAvailability && (
                      <div
                        style={{
                          padding: '8px 12px',
                          borderRadius: '6px',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          backgroundColor: preferredRoomAvailability.isAvailable
                            ? '#F0FDF4'
                            : preferredRoomAvailability.totalFreeRooms > 0
                            ? '#FFFBEB'
                            : '#FEF2F2',
                          border: preferredRoomAvailability.isAvailable
                            ? '1px solid #BBF7D0'
                            : preferredRoomAvailability.totalFreeRooms > 0
                            ? '1px solid #FDE68A'
                            : '1px solid #FECACA',
                          color: preferredRoomAvailability.isAvailable
                            ? '#166534'
                            : preferredRoomAvailability.totalFreeRooms > 0
                            ? '#92400E'
                            : '#991B1B',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <span>
                          {preferredRoomAvailability.isAvailable ? (
                            <>
                              ✓ Preferred room specification (<strong>{assignStudentTarget.preferences.roomPreference}</strong> in <strong>{assignStudentTarget.preferences.blockPreference || 'Hostel'}</strong>) is <strong>AVAILABLE</strong> ({preferredRoomAvailability.matchingCount} vacant room{preferredRoomAvailability.matchingCount > 1 ? 's' : ''}). Auto-selected below.
                            </>
                          ) : preferredRoomAvailability.totalFreeRooms > 0 ? (
                            <>
                              ⚠ Preferred room specification (<strong>{assignStudentTarget.preferences.roomPreference}</strong> in <strong>{assignStudentTarget.preferences.blockPreference || 'Hostel'}</strong>) is <strong>NOT AVAILABLE / FULL</strong>.
                            </>
                          ) : (
                            <>
                              ❌ No vacant rooms are currently available in active compatible blocks.
                            </>
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Filter by Block (Gender-Scoped Only) */}
                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                    1. Select {isTargetFemale(assignStudentTarget) ? 'Girls' : 'Boys'} Hostel Block *
                  </label>
                  <select
                    value={assignModalBlockFilter}
                    onChange={(e) => {
                      setAssignModalBlockFilter(e.target.value);
                      // Check if current room is in new block filter
                      const newFilter = e.target.value;
                      if (newFilter !== 'ALL') {
                        const inBlock = rooms.find(
                          (r) =>
                            r.status === 'ACTIVE' &&
                            r.occupancy < r.capacity &&
                            (r.block.name === newFilter || r.block.code === newFilter || r.blockId === newFilter)
                        );
                        if (inBlock) {
                          setSelectedAssignRoomId(inBlock.id);
                          setSelectedAssignBed(getFirstFreeBedInRoom(inBlock));
                        }
                      }
                    }}
                    className="mgmt-select"
                    style={{ width: '100%', height: '38px' }}
                  >
                    <option value="ALL">All Active {isTargetFemale(assignStudentTarget) ? 'Girls' : 'Boys'} Blocks (Show All Free Rooms)</option>
                    {filteredBlocksForAssignModal.map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Select Room */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                    <label style={{ fontSize: '0.82rem', fontWeight: 600, margin: 0 }}>
                      2. Select Available Room *
                    </label>
                    <span style={{ fontSize: '0.75rem', color: '#64748B' }}>
                      {availableRoomsForPending.length} room{availableRoomsForPending.length === 1 ? '' : 's'} available
                    </span>
                  </div>

                  {availableRoomsForPending.length === 0 ? (
                    <div
                      style={{
                        padding: '1rem',
                        textAlign: 'center',
                        backgroundColor: '#FFFBEB',
                        border: '1px solid #FDE68A',
                        borderRadius: '8px',
                        color: '#B45309',
                        fontSize: '0.85rem',
                      }}
                    >
                      No active rooms with available vacancy in the selected block. Switch to "All Active Blocks" or choose another block.
                    </div>
                  ) : (
                    <div className="room-selection-list">
                      {availableRoomsForPending.map((r) => {
                        const isSelected = selectedAssignRoomId === r.id;
                        const isPrefMatch = isRoomMatchingPreference(
                          r,
                          assignStudentTarget.preferences.blockPreference,
                          assignStudentTarget.preferences.roomPreference
                        );

                        return (
                          <div
                            key={r.id}
                            className={`room-select-item ${isSelected ? 'selected' : ''}`}
                            onClick={() => {
                              setSelectedAssignRoomId(r.id);
                              setSelectedAssignBed(getFirstFreeBedInRoom(r));
                            }}
                            role="button"
                            tabIndex={0}
                            style={{
                              border: isSelected
                                ? '2px solid #1E40AF'
                                : isPrefMatch
                                ? '1.5px solid #86EFAC'
                                : '1px solid #E2E8F0',
                              backgroundColor: isSelected
                                ? '#EFF6FF'
                                : isPrefMatch
                                ? '#F0FDF4'
                                : '#FFFFFF',
                            }}
                          >
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <strong style={{ color: '#0F172A', fontSize: '0.95rem' }}>
                                  Room {r.roomNumber}
                                </strong>
                                <span style={{ color: '#64748B', fontSize: '0.82rem' }}>
                                  ({r.block.name} • Floor {r.floor || 1})
                                </span>
                                {isPrefMatch && (
                                  <span
                                    style={{
                                      fontSize: '0.7rem',
                                      fontWeight: 700,
                                      color: '#15803D',
                                      backgroundColor: '#DCFCE7',
                                      border: '1px solid #BBF7D0',
                                      padding: '1px 6px',
                                      borderRadius: '4px',
                                    }}
                                  >
                                    ★ Student Preferred Room
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '2px' }}>
                                {r.roomType || 'Standard'} • Capacity: {r.capacity} beds ({r.occupancy || 0} occupied)
                              </div>
                            </div>

                            <div style={{ textAlign: 'right' }}>
                              <span
                                style={{
                                  fontSize: '0.75rem',
                                  fontWeight: 700,
                                  color: '#059669',
                                  backgroundColor: '#DEF7EC',
                                  padding: '2px 7px',
                                  borderRadius: '9999px',
                                  display: 'inline-block',
                                }}
                              >
                                {r.availableBeds} bed{r.availableBeds > 1 ? 's' : ''} free
                              </span>
                              {isSelected && (
                                <div
                                  style={{
                                    marginTop: '4px',
                                    color: '#1E40AF',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'flex-end',
                                    gap: '2px',
                                  }}
                                >
                                  <Check size={14} />
                                  <span style={{ fontSize: '0.75rem', fontWeight: 700 }}>Allocated</span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Bed Assignment */}
                {selectedAssignRoom && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                      3. Bed Assignment *
                    </label>
                    {/* Quick free bed selectors */}
                    {(() => {
                      const occupiedBeds = (selectedAssignRoom.activeOccupants || []).map((o: any) =>
                        (o.bedNumber || '').toLowerCase().trim()
                      );
                      const bedOptions = [];
                      for (let i = 1; i <= selectedAssignRoom.capacity; i++) {
                        const bName = `Bed-${i}`;
                        const bSpace = `Bed ${i}`;
                        const isTaken = occupiedBeds.includes(bName.toLowerCase()) || occupiedBeds.includes(bSpace.toLowerCase());
                        bedOptions.push({ name: bName, isTaken });
                      }

                      return (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                          {bedOptions.map((b) => (
                            <button
                              key={b.name}
                              type="button"
                              disabled={b.isTaken}
                              onClick={() => setSelectedAssignBed(b.name)}
                              style={{
                                padding: '4px 10px',
                                borderRadius: '6px',
                                fontSize: '0.78rem',
                                fontWeight: 600,
                                cursor: b.isTaken ? 'not-allowed' : 'pointer',
                                border: selectedAssignBed === b.name ? '1.5px solid #1E40AF' : '1px solid #CBD5E1',
                                backgroundColor: selectedAssignBed === b.name ? '#DBEAFE' : b.isTaken ? '#F1F5F9' : '#FFFFFF',
                                color: selectedAssignBed === b.name ? '#1E40AF' : b.isTaken ? '#94A3B8' : '#334155',
                              }}
                            >
                              {b.name} {b.isTaken ? '(Occupied)' : '(Available)'}
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                    <input
                      type="text"
                      placeholder="e.g. Bed-1, Bed-2"
                      value={selectedAssignBed}
                      onChange={(e) => setSelectedAssignBed(e.target.value)}
                      className="mgmt-input"
                      style={{ width: '100%', height: '38px' }}
                    />
                  </div>
                )}

                {/* Mandatory Warden Reverification Checkbox */}
                <div
                  style={{
                    padding: '0.85rem 1rem',
                    backgroundColor: isWardenVerified ? '#F0FDF4' : '#FFFBEB',
                    border: isWardenVerified ? '1px solid #BBF7D0' : '1px solid #FDE68A',
                    borderRadius: '8px',
                    marginTop: '0.25rem',
                    transition: 'all 0.2s ease',
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.65rem',
                      cursor: 'pointer',
                      fontSize: '0.83rem',
                      color: isWardenVerified ? '#166534' : '#B45309',
                      fontWeight: 600,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isWardenVerified}
                      onChange={(e) => setIsWardenVerified(e.target.checked)}
                      style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#151B54' }}
                    />
                    <span>
                      Warden Verification: I confirm that I have reverified student details, parent contact, and eligibility before room assignment.
                    </span>
                  </label>
                </div>
              </div>

              <div
                className="notice-modal-footer"
                style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', padding: '1rem' }}
              >
                <button
                  type="button"
                  className="btn-light-secondary"
                  onClick={() => setIsAssignModalOpen(false)}
                  disabled={isAssigning}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  id="btn-confirm-allocate"
                  className="btn-navy-primary"
                  onClick={handleConfirmAssign}
                  disabled={isAssigning}
                  style={{ cursor: isAssigning ? 'not-allowed' : 'pointer' }}
                  title="Confirm & Allocate student to selected room"
                >
                  {isAssigning ? 'Accepting & Allocating...' : 'Confirm & Allocate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/*              MODAL 2: REJECT ALLOCATION MODAL (STEP 3)            */}
      {/* ================================================================= */}
      {isRejectModalOpen && rejectStudentTarget && (
        <div className="mgmt-modal-backdrop" onClick={() => setIsRejectModalOpen(false)}>
          <div
            className="mgmt-notice-modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '500px', width: '92%' }}
          >
            <div className="notice-modal-header">
              <div className="notice-icon-circle" style={{ backgroundColor: '#FEE2E2', color: '#DC2626' }}>
                <AlertTriangle size={20} />
              </div>
              <div>
                <h3 className="notice-modal-title" style={{ margin: 0, color: '#991B1B' }}>
                  Reject Allocation
                </h3>
                <span style={{ fontSize: '0.8rem', color: '#64748B' }}>
                  {rejectStudentTarget.name} ({rejectStudentTarget.jntuNo})
                </span>
              </div>
              <button
                type="button"
                className="notice-close-btn"
                onClick={() => setIsRejectModalOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmReject}>
              <div className="notice-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {rejectError && (
                  <div
                    style={{
                      padding: '8px 12px',
                      backgroundColor: '#FEF2F2',
                      border: '1px solid #FCA5A5',
                      borderRadius: '6px',
                      color: '#B91C1C',
                      fontSize: '0.85rem',
                    }}
                  >
                    {rejectError}
                  </div>
                )}

                <p style={{ margin: 0, fontSize: '0.9rem', color: '#334155', lineHeight: 1.5 }}>
                  Are you sure you want to reject the room allocation request for{' '}
                  <strong>{rejectStudentTarget.name}</strong>? This action updates their status to{' '}
                  <code>NOT_ALLOCATED</code> in PostgreSQL.
                </p>

                <div>
                  <label
                    htmlFor="rejectionReasonInput"
                    style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}
                  >
                    Rejection Reason *
                  </label>
                  <textarea
                    id="rejectionReasonInput"
                    rows={3}
                    placeholder="Enter explicit reason (e.g. Block capacity filled, duplicate request, ineligible)..."
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    className="mgmt-input"
                    style={{ width: '100%', padding: '0.6rem', boxSizing: 'border-box' }}
                    required
                  />
                </div>
              </div>

              <div
                className="notice-modal-footer"
                style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', padding: '1rem' }}
              >
                <button
                  type="button"
                  className="btn-light-secondary"
                  onClick={() => setIsRejectModalOpen(false)}
                  disabled={isRejecting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-danger-card"
                  disabled={isRejecting || !rejectReason.trim()}
                >
                  {isRejecting ? 'Rejecting...' : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/*              MODAL 3: VIEW RESIDENT DETAILS (STEP 3)              */}
      {/* ================================================================= */}
      {isViewModalOpen && viewStudentTarget && (
        <div className="mgmt-modal-backdrop" onClick={() => setIsViewModalOpen(false)}>
          <div
            className="mgmt-notice-modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '780px', width: '95%', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
          >
            <div className="notice-modal-header">
              <div className="notice-icon-circle" style={{ backgroundColor: '#EEF2FF', color: '#151B54' }}>
                <Users size={20} />
              </div>
              <div>
                <h3 className="notice-modal-title" style={{ margin: 0 }}>
                  Review Student Registration
                </h3>
                <span style={{ fontSize: '0.8rem', color: '#64748B' }}>
                  {viewStudentTarget.name} ({viewStudentTarget.jntuNo}) {viewStudentTarget.applicationNumber ? `• App: ${viewStudentTarget.applicationNumber}` : ''}
                </span>
              </div>
              <button
                type="button"
                className="notice-close-btn"
                onClick={() => setIsViewModalOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="notice-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', overflowY: 'auto', padding: '1.25rem' }}>
              {/* Profile Bar */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  padding: '1rem',
                  backgroundColor: '#F8FAFC',
                  borderRadius: '12px',
                  border: '1px solid #E2E8F0',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                  <div className="student-avatar-badge" style={{ width: '54px', height: '54px', fontSize: '1.25rem' }}>
                    {viewStudentTarget.name
                      .split(' ')
                      .filter(Boolean)
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase()}
                  </div>
                  <div>
                    <h4 style={{ margin: '0 0 2px', fontSize: '1.15rem', color: '#0F172A', fontWeight: 700 }}>
                      {viewStudentTarget.name}
                    </h4>
                    <div style={{ fontSize: '0.85rem', color: '#334155', fontFamily: 'monospace', fontWeight: 600 }}>
                      Roll No / ID: {viewStudentTarget.jntuNo}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#64748B', marginTop: '2px' }}>
                      Registered: {new Date(viewStudentTarget.createdAt).toLocaleString()}
                    </div>
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '4px 10px',
                      borderRadius: '9999px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      backgroundColor: '#FEF3C7',
                      color: '#92400E',
                      border: '1px solid #FDE68A',
                    }}
                  >
                    REGISTRATION PENDING
                  </span>
                  {viewStudentTarget.applicationNumber && (
                    <div style={{ fontSize: '0.75rem', color: '#64748B', marginTop: '4px' }}>
                      Ref: {viewStudentTarget.applicationNumber}
                    </div>
                  )}
                </div>
              </div>

              {/* SECTION 1: PERSONAL DETAILS */}
              <div style={{ border: '1px solid #E2E8F0', borderRadius: '10px', overflow: 'hidden' }}>
                <div style={{ backgroundColor: '#F1F5F9', padding: '0.6rem 1rem', borderBottom: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1E293B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    1. Personal Details
                  </span>
                </div>
                <div style={{ padding: '0.85rem 1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', fontSize: '0.85rem' }}>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Full Name</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.name}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Date of Birth</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.dob || 'Not provided'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Gender</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.gender || 'Not specified'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Phone Number</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.phone}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Email Address</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.email}</strong>
                  </div>
                </div>
              </div>

              {/* SECTION 2: ACADEMIC DETAILS */}
              <div style={{ border: '1px solid #E2E8F0', borderRadius: '10px', overflow: 'hidden' }}>
                <div style={{ backgroundColor: '#F1F5F9', padding: '0.6rem 1rem', borderBottom: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1E293B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    2. Academic Details
                  </span>
                </div>
                <div style={{ padding: '0.85rem 1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', fontSize: '0.85rem' }}>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Student ID / JNTU Roll No</span>
                    <strong style={{ color: '#0F172A', fontFamily: 'monospace' }}>{viewStudentTarget.jntuNo}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Department / Branch</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.courseInfo.department}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Degree Program</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.courseInfo.degree}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Year of Study</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.courseInfo.year}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Section</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.courseInfo.section || 'A'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Semester</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.courseInfo.semester}</strong>
                  </div>
                </div>
              </div>

              {/* SECTION 3: PARENT / GUARDIAN DETAILS */}
              <div style={{ border: '1px solid #E2E8F0', borderRadius: '10px', overflow: 'hidden' }}>
                <div style={{ backgroundColor: '#F1F5F9', padding: '0.6rem 1rem', borderBottom: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1E293B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    3. Parent / Guardian Details
                  </span>
                </div>
                <div style={{ padding: '0.85rem 1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', fontSize: '0.85rem' }}>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Parent / Guardian Name</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.guardianInfo?.guardianName || 'N/A'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Relationship</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.guardianInfo?.guardianRelation || 'Parent'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Parent Phone</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.guardianInfo?.guardianPhone || 'N/A'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Emergency Contact</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.guardianInfo?.emergencyContact || 'N/A'}</strong>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Permanent Address</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.guardianInfo?.address || 'N/A'}</strong>
                  </div>
                </div>
              </div>

              {/* SECTION 4: HOSTEL PREFERENCES & DECLARATION */}
              <div style={{ border: '1px solid #E2E8F0', borderRadius: '10px', overflow: 'hidden' }}>
                <div style={{ backgroundColor: '#F1F5F9', padding: '0.6rem 1rem', borderBottom: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1E293B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    4. Hostel Preferences & Health
                  </span>
                </div>
                <div style={{ padding: '0.85rem 1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', fontSize: '0.85rem' }}>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Preferred Hostel / Block</span>
                    <strong style={{ color: '#151B54' }}>{viewStudentTarget.preferences.blockPreference}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Preferred Room Type</span>
                    <strong style={{ color: '#151B54' }}>{viewStudentTarget.preferences.roomPreference}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Floor Preference</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.preferences.floorPreference}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Stay Duration</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.preferences.stayDuration || 'Academic Year (10 Months)'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Food / Mess Preference</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.preferences.foodPreference || 'Vegetarian'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748B', display: 'block', fontSize: '0.75rem' }}>Medical / Dietary Notes</span>
                    <strong style={{ color: '#0F172A' }}>{viewStudentTarget.preferences.medicalConditions || 'None reported'}</strong>
                  </div>

                  {/* Live Preference Availability Status */}
                  {viewStudentPreferredRoomAvailability && (
                    <div style={{ gridColumn: '1 / -1', marginTop: '0.25rem', paddingTop: '0.5rem', borderTop: '1px dashed #CBD5E1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <span style={{ fontSize: '0.8rem', color: '#64748B', fontWeight: 600 }}>Live Preferred Room Availability:</span>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '3px 10px',
                          borderRadius: '9999px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          backgroundColor: viewStudentPreferredRoomAvailability.isAvailable ? '#DEF7EC' : '#FEE2E2',
                          color: viewStudentPreferredRoomAvailability.isAvailable ? '#03543F' : '#991B1B',
                          border: viewStudentPreferredRoomAvailability.isAvailable ? '1px solid #BCF0DA' : '1px solid #F87171',
                        }}
                      >
                        {viewStudentPreferredRoomAvailability.isAvailable
                          ? `✓ PREFERRED ROOM AVAILABLE (${viewStudentPreferredRoomAvailability.matchingCount} vacant room${viewStudentPreferredRoomAvailability.matchingCount > 1 ? 's' : ''})`
                          : '⚠ PREFERRED ROOM NOT AVAILABLE (0 matching vacancies)'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div
              className="notice-modal-footer"
              style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', padding: '1rem', borderTop: '1px solid #E2E8F0' }}
            >
              <button
                type="button"
                className="btn-light-secondary"
                onClick={() => setIsViewModalOpen(false)}
              >
                Close
              </button>
              <button
                type="button"
                className="btn-danger-card"
                onClick={() => {
                  setIsViewModalOpen(false);
                  handleOpenRejectModal(viewStudentTarget);
                }}
              >
                Reject
              </button>
              <button
                type="button"
                className="btn-navy-primary"
                onClick={() => {
                  setIsViewModalOpen(false);
                  handleOpenAssignModal(viewStudentTarget);
                }}
              >
                Accept & Allocate
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/*              MODAL 5: FILTER ALLOCATIONS (STEP 3)                 */}
      {/* ================================================================= */}
      {isFilterModalOpen && (
        <div className="mgmt-modal-backdrop" onClick={() => setIsFilterModalOpen(false)}>
          <div
            className="mgmt-notice-modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '480px', width: '92%' }}
          >
            <div className="notice-modal-header">
              <div className="notice-icon-circle" style={{ backgroundColor: '#EEF2FF', color: '#151B54' }}>
                <Filter size={20} />
              </div>
              <h3 className="notice-modal-title" style={{ margin: 0 }}>
                Filter Allocations
              </h3>
              <button
                type="button"
                className="notice-close-btn"
                onClick={() => setIsFilterModalOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="notice-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Block Filter */}
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                  Block Preference
                </label>
                <select
                  value={pendingBlockFilter}
                  onChange={(e) => setPendingBlockFilter(e.target.value)}
                  className="mgmt-select"
                  style={{ width: '100%', height: '38px' }}
                >
                  <option value="ALL">All Blocks</option>
                  {availableBlockFilterOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Room Type Filter */}
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                  Room Preference
                </label>
                <select
                  value={pendingRoomTypeFilter}
                  onChange={(e) => setPendingRoomTypeFilter(e.target.value)}
                  className="mgmt-select"
                  style={{ width: '100%', height: '38px' }}
                >
                  <option value="ALL">All Room Types</option>
                  <option value="2">2 Sharing Room</option>
                  <option value="3">3 Sharing Room</option>
                  <option value="4">4 Sharing Room</option>
                  <option value="AC">AC Room</option>
                  <option value="Non-AC">Non-AC Room</option>
                  <option value="Standard">Standard Room</option>
                </select>
              </div>
            </div>

            <div
              className="notice-modal-footer"
              style={{ display: 'flex', justifyContent: 'space-between', padding: '1rem' }}
            >
              <button
                type="button"
                className="btn-light-secondary"
                onClick={() => {
                  setPendingBlockFilter('ALL');
                  setPendingRoomTypeFilter('ALL');
                  setPendingPage(1);
                  setIsFilterModalOpen(false);
                  fetchPendingAllocations(false);
                }}
              >
                Reset Filters
              </button>
              <button
                type="button"
                className="btn-navy-primary"
                onClick={() => {
                  setPendingPage(1);
                  setIsFilterModalOpen(false);
                  fetchPendingAllocations(false);
                }}
              >
                Apply Filters
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/*              MODAL 6: CREATE / EDIT ROOM MODAL (PRESERVED)        */}
      {/* ================================================================= */}
      {isRoomModalOpen && (
        <div className="mgmt-modal-backdrop" onClick={() => setIsRoomModalOpen(false)}>
          <div
            className="mgmt-notice-modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '480px', width: '92%' }}
          >
            <div className="notice-modal-header">
              <div className="notice-icon-circle" style={{ backgroundColor: '#EEF2FF', color: '#151B54' }}>
                <BedDouble size={20} />
              </div>
              <h3 className="notice-modal-title">{editingRoom ? 'Edit Room' : 'Add New Room'}</h3>
              <button
                type="button"
                className="notice-close-btn"
                onClick={() => setIsRoomModalOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitRoomForm}>
              <div className="notice-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {roomFormError && (
                  <div
                    style={{
                      padding: '8px 12px',
                      backgroundColor: '#FEF2F2',
                      border: '1px solid #FCA5A5',
                      borderRadius: '6px',
                      color: '#B91C1C',
                      fontSize: '0.85rem',
                    }}
                  >
                    {roomFormError}
                  </div>
                )}

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                    Block *
                  </label>
                  <select
                    value={roomFormData.blockId}
                    onChange={(e) => setRoomFormData({ ...roomFormData, blockId: e.target.value })}
                    className="mgmt-select"
                    required
                    style={{ width: '100%', height: '38px' }}
                  >
                    <option value="">Select Block</option>
                    {blocks
                      .filter((b) => b.status === 'ACTIVE')
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.code})
                        </option>
                      ))}
                  </select>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                      Room Number *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 101"
                      value={roomFormData.roomNumber}
                      onChange={(e) => setRoomFormData({ ...roomFormData, roomNumber: e.target.value })}
                      className="mgmt-input"
                      required
                      style={{ width: '100%', height: '38px' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                      Floor
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="20"
                      value={roomFormData.floor}
                      onChange={(e) => setRoomFormData({ ...roomFormData, floor: Number(e.target.value) })}
                      className="mgmt-input"
                      style={{ width: '100%', height: '38px' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                      Capacity (Beds) *
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={roomFormData.capacity}
                      onChange={(e) => setRoomFormData({ ...roomFormData, capacity: Number(e.target.value) })}
                      className="mgmt-input"
                      required
                      style={{ width: '100%', height: '38px' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                      Status
                    </label>
                    <select
                      value={roomFormData.status}
                      onChange={(e) => setRoomFormData({ ...roomFormData, status: e.target.value as any })}
                      className="mgmt-select"
                      style={{ width: '100%', height: '38px' }}
                    >
                      <option value="ACTIVE">Active</option>
                      <option value="INACTIVE">Inactive</option>
                      <option value="UNDER_MAINTENANCE">Maintenance</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                    Room Type
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 2 Sharing Room"
                    value={roomFormData.roomType || ''}
                    onChange={(e) => setRoomFormData({ ...roomFormData, roomType: e.target.value })}
                    className="mgmt-input"
                    style={{ width: '100%', height: '38px' }}
                  />
                </div>
              </div>

              <div
                className="notice-modal-footer"
                style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', padding: '1rem' }}
              >
                <button
                  type="button"
                  className="btn-light-secondary"
                  onClick={() => setIsRoomModalOpen(false)}
                  disabled={isSubmittingRoom}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-navy-primary" disabled={isSubmittingRoom}>
                  {isSubmittingRoom ? 'Saving...' : editingRoom ? 'Update Room' : 'Create Room'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/*              MODAL 7: VACATE ALLOCATION CONFIRMATION (PRESERVED)  */}
      {/* ================================================================= */}
      {vacateModalData && (
        <div className="mgmt-modal-backdrop" onClick={() => setVacateModalData(null)}>
          <div
            className="mgmt-notice-modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '440px', width: '92%' }}
          >
            <div className="notice-modal-header">
              <div className="notice-icon-circle" style={{ backgroundColor: '#FEE2E2', color: '#DC2626' }}>
                <UserMinus size={20} />
              </div>
              <h3 className="notice-modal-title">Vacate Resident</h3>
              <button
                type="button"
                className="notice-close-btn"
                onClick={() => setVacateModalData(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="notice-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {vacateError && (
                <div
                  style={{
                    padding: '8px 12px',
                    backgroundColor: '#FEF2F2',
                    border: '1px solid #FCA5A5',
                    borderRadius: '6px',
                    color: '#B91C1C',
                    fontSize: '0.85rem',
                  }}
                >
                  {vacateError}
                </div>
              )}

              <p style={{ margin: 0, fontSize: '0.9rem', color: '#334155' }}>
                Are you sure you want to vacate <strong>{vacateModalData.studentName}</strong> from{' '}
                <strong>
                  {vacateModalData.blockName} Room {vacateModalData.roomNumber}
                </strong>
                {vacateModalData.bedNumber ? ` (${vacateModalData.bedNumber})` : ''}?
              </p>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748B' }}>
                This will immediately free up the bed vacancy in PostgreSQL and update the student&apos;s allocation status.
              </p>
            </div>

            <div
              className="notice-modal-footer"
              style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', padding: '1rem' }}
            >
              <button
                type="button"
                className="btn-light-secondary"
                onClick={() => setVacateModalData(null)}
                disabled={isVacating}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger-card"
                onClick={handleConfirmVacate}
                disabled={isVacating}
              >
                {isVacating ? 'Vacating...' : 'Confirm Vacate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/*              MODAL 8: DELETE ROOM CONFIRMATION (PRESERVED)        */}
      {/* ================================================================= */}
      {deleteRoomTarget && (
        <div className="mgmt-modal-backdrop" onClick={() => setDeleteRoomTarget(null)}>
          <div
            className="mgmt-notice-modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '440px', width: '92%' }}
          >
            <div className="notice-modal-header">
              <div className="notice-icon-circle" style={{ backgroundColor: '#FEE2E2', color: '#DC2626' }}>
                <Trash2 size={20} />
              </div>
              <h3 className="notice-modal-title">Delete Room</h3>
              <button
                type="button"
                className="notice-close-btn"
                onClick={() => setDeleteRoomTarget(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="notice-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {deleteRoomError && (
                <div
                  style={{
                    padding: '8px 12px',
                    backgroundColor: '#FEF2F2',
                    border: '1px solid #FCA5A5',
                    borderRadius: '6px',
                    color: '#B91C1C',
                    fontSize: '0.85rem',
                  }}
                >
                  {deleteRoomError}
                </div>
              )}

              <p style={{ margin: 0, fontSize: '0.9rem', color: '#334155' }}>
                Are you sure you want to permanently delete Room{' '}
                <strong>{deleteRoomTarget.roomNumber}</strong> in {deleteRoomTarget.block.name}?
              </p>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748B' }}>
                Rooms with active student allocations cannot be deleted.
              </p>
            </div>

            <div
              className="notice-modal-footer"
              style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', padding: '1rem' }}
            >
              <button
                type="button"
                className="btn-light-secondary"
                onClick={() => setDeleteRoomTarget(null)}
                disabled={isDeletingRoom}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger-card"
                onClick={handleConfirmDeleteRoom}
                disabled={isDeletingRoom}
              >
                {isDeletingRoom ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 9. Allocate Student Modal (Rooms Overview) */}
      {isAllocateModalOpen && (
        <div className="mgmt-modal-backdrop" onClick={() => setIsAllocateModalOpen(false)}>
          <div className="mgmt-notice-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '500px', width: '92%' }}>
            <div className="notice-modal-header">
              <div className="notice-icon-circle" style={{ backgroundColor: '#CCFBF1', color: '#0F766E' }}>
                <UserPlus size={20} />
              </div>
              <h3 className="notice-modal-title">Allocate Student to Room</h3>
              <button
                type="button"
                className="notice-close-btn"
                onClick={() => setIsAllocateModalOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitAllocation}>
              <div className="notice-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {allocateError && (
                  <div
                    style={{
                      padding: '8px 12px',
                      backgroundColor: '#FEF2F2',
                      border: '1px solid #FCA5A5',
                      borderRadius: '6px',
                      color: '#B91C1C',
                      fontSize: '0.85rem',
                    }}
                  >
                    {allocateError}
                  </div>
                )}

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                    1. Select Block *
                  </label>
                  <select
                    value={allocateBlockId}
                    onChange={(e) => {
                      setAllocateBlockId(e.target.value);
                      setAllocateRoomId('');
                    }}
                    className="mgmt-select"
                    required
                    style={{ width: '100%', height: '38px' }}
                  >
                    <option value="">Choose Block</option>
                    {blocks
                      .filter((b) => b.status === 'ACTIVE')
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.code})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                    2. Select Room (with Vacancies) *
                  </label>
                  <select
                    value={allocateRoomId}
                    onChange={(e) => setAllocateRoomId(e.target.value)}
                    className="mgmt-select"
                    required
                    style={{ width: '100%', height: '38px' }}
                  >
                    <option value="">
                      {availableRoomsForAllocation.length === 0
                        ? 'No vacant rooms in this block'
                        : 'Choose Room'}
                    </option>
                    {availableRoomsForAllocation.map((r) => (
                      <option key={r.id} value={r.id}>
                        Room {r.roomNumber} ({r.occupancy}/{r.capacity} occupied, {r.availableBeds} beds free)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                    3. Select Eligible Student *
                  </label>
                  {eligibleStudents.length === 0 ? (
                    <div style={{ fontSize: '0.85rem', color: '#64748B', fontStyle: 'italic', padding: '6px 0' }}>
                      No unallocated students eligible for assignment.
                    </div>
                  ) : (
                    <>
                      <select
                        value={allocateStudentId}
                        onChange={(e) => setAllocateStudentId(e.target.value)}
                        className="mgmt-select"
                        required
                        style={{ width: '100%', height: '38px' }}
                      >
                        <option value="">Choose Student</option>
                        {eligibleStudents.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.jntuNo}){s.preferredRoomType ? ` [Prefers: ${s.preferredRoomType}]` : ''}
                          </option>
                        ))}
                      </select>

                      {(() => {
                        const chosen = eligibleStudents.find((s) => s.id === allocateStudentId);
                        if (!chosen || (!chosen.preferredBlock && !chosen.preferredRoomType)) return null;
                        const curRoom = rooms.find((r) => r.id === allocateRoomId);
                        const isMatch = curRoom
                          ? isRoomMatchingPreference(curRoom, chosen.preferredBlock || undefined, chosen.preferredRoomType || undefined)
                          : false;

                        return (
                          <div
                            style={{
                              marginTop: '6px',
                              padding: '6px 10px',
                              borderRadius: '6px',
                              fontSize: '0.78rem',
                              backgroundColor: isMatch ? '#F0FDF4' : '#FFFBEB',
                              border: isMatch ? '1px solid #BBF7D0' : '1px solid #FDE68A',
                              color: isMatch ? '#166534' : '#92400E',
                              fontWeight: 500,
                            }}
                          >
                            <span>
                              <strong>Student Preference:</strong> {chosen.preferredBlock || 'Any Block'} • {chosen.preferredRoomType || 'Standard'}
                            </span>
                            <span style={{ marginLeft: '6px', fontWeight: 700 }}>
                              {isMatch ? '✓ Matches this room' : '• Allocating alternate available room'}
                            </span>
                          </div>
                        );
                      })()}
                    </>
                  )}
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                    4. Bed Assignment (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Leave empty to auto-assign (e.g. Bed-1, Bed-2)"
                    value={allocateBedNumber}
                    onChange={(e) => setAllocateBedNumber(e.target.value)}
                    className="mgmt-input"
                    style={{ width: '100%', height: '38px' }}
                  />
                </div>
              </div>

              <div className="notice-modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', padding: '1rem' }}>
                <button
                  type="button"
                  className="btn-light-secondary"
                  onClick={() => setIsAllocateModalOpen(false)}
                  disabled={isSubmittingAllocation}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-navy-primary"
                  disabled={isSubmittingAllocation || !allocateRoomId || !allocateStudentId}
                >
                  {isSubmittingAllocation ? 'Allocating...' : 'Confirm Allocation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 10. Reallocate Student Modal */}
      {reallocateModalData && (
        <div className="mgmt-modal-backdrop" onClick={() => setReallocateModalData(null)}>
          <div className="mgmt-notice-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px', width: '92%' }}>
            <div className="notice-modal-header">
              <div className="notice-icon-circle" style={{ backgroundColor: '#EEF2FF', color: '#151B54' }}>
                <ArrowRightLeft size={20} />
              </div>
              <h3 className="notice-modal-title">Reallocate Student</h3>
              <button
                type="button"
                className="notice-close-btn"
                onClick={() => setReallocateModalData(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmReallocation}>
              <div className="notice-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {reallocateError && (
                  <div
                    style={{
                      padding: '8px 12px',
                      backgroundColor: '#FEF2F2',
                      border: '1px solid #FCA5A5',
                      borderRadius: '6px',
                      color: '#B91C1C',
                      fontSize: '0.85rem',
                    }}
                  >
                    {reallocateError}
                  </div>
                )}

                <p style={{ margin: 0, fontSize: '0.875rem', color: '#334155' }}>
                  Reallocating <strong>{reallocateModalData.studentName}</strong> from{' '}
                  <strong>{reallocateModalData.currentBlockName} Room {reallocateModalData.currentRoomNumber}</strong>.
                </p>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                    Target Block *
                  </label>
                  <select
                    value={targetBlockId}
                    onChange={(e) => {
                      setTargetBlockId(e.target.value);
                      const vacant = rooms.filter(
                        (r) => r.blockId === e.target.value && r.status === 'ACTIVE' && r.occupancy < r.capacity
                      );
                      setTargetRoomId(vacant.length > 0 ? vacant[0].id : '');
                    }}
                    className="mgmt-select"
                    required
                    style={{ width: '100%', height: '38px' }}
                  >
                    {blocks
                      .filter((b) => b.status === 'ACTIVE')
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.code})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                    Target Room (with Vacancies) *
                  </label>
                  <select
                    value={targetRoomId}
                    onChange={(e) => setTargetRoomId(e.target.value)}
                    className="mgmt-select"
                    required
                    style={{ width: '100%', height: '38px' }}
                  >
                    <option value="">Choose Target Room</option>
                    {rooms
                      .filter((r) => r.blockId === targetBlockId && r.status === 'ACTIVE' && r.occupancy < r.capacity)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          Room {r.roomNumber} ({r.availableBeds} beds available)
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px' }}>
                    New Bed Number (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Bed-1 (leave blank to auto-assign)"
                    value={newBedNumber}
                    onChange={(e) => setNewBedNumber(e.target.value)}
                    className="mgmt-input"
                    style={{ width: '100%', height: '38px' }}
                  />
                </div>
              </div>

              <div className="notice-modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', padding: '1rem' }}>
                <button
                  type="button"
                  className="btn-light-secondary"
                  onClick={() => setReallocateModalData(null)}
                  disabled={isReallocating}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-navy-primary"
                  disabled={isReallocating || !targetRoomId}
                >
                  {isReallocating ? 'Reallocating...' : 'Confirm Reallocation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* 11. Login Credentials Receipt Modal */}
      {isCredentialsModalOpen && credentialsModalData && (
        <div
          className="mgmt-modal-backdrop"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: '100vw',
            height: '100vh',
            backgroundColor: 'rgba(15, 23, 42, 0.7)',
            backdropFilter: 'blur(5px)',
            WebkitBackdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 99999,
            padding: '1.5rem',
            boxSizing: 'border-box',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsCredentialsModalOpen(false);
          }}
        >
          <div
            className="notice-modal-card"
            style={{
              maxWidth: '480px',
              width: '100%',
              backgroundColor: '#FFFFFF',
              borderRadius: '14px',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.35)',
              overflow: 'hidden',
              position: 'relative',
              zIndex: 100000,
            }}
          >
            <div className="notice-modal-header" style={{ backgroundColor: '#151B54', color: 'white', padding: '1.15rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <ShieldCheck size={22} style={{ color: '#34D399' }} />
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#FFFFFF' }}>Room Allocated & Credentials Issued</h3>
                  <span style={{ fontSize: '0.75rem', color: '#94A3B8' }}>Account Active • Student Portal Ready</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCredentialsModalOpen(false)}
                style={{ border: 'none', background: 'transparent', color: '#94A3B8', cursor: 'pointer', padding: '0.2rem' }}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
              <div style={{ backgroundColor: '#F0FDF4', border: '1px solid #BBF7D0', padding: '0.85rem 1rem', borderRadius: '8px' }}>
                <p style={{ margin: 0, fontWeight: 700, color: '#166534', fontSize: '0.925rem' }}>
                  ✓ Room Allocation Confirmed for {credentialsModalData.name}
                </p>
                <p style={{ margin: '0.25rem 0 0', fontSize: '0.825rem', color: '#15803D' }}>
                  Allocated to <strong>{credentialsModalData.blockName} • Room {credentialsModalData.roomNumber} ({credentialsModalData.bedNumber || 'Bed-1'})</strong>
                </p>
              </div>

              {/* Credentials Box */}
              <div style={{ backgroundColor: '#F8FAFC', border: '1px solid #CBD5E1', padding: '1rem', borderRadius: '10px', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <span style={{ fontSize: '0.725rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em' }}>STUDENT LOGIN CREDENTIALS</span>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#FFFFFF', padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid #E2E8F0' }}>
                  <span style={{ fontSize: '0.8rem', color: '#64748B', fontWeight: 600 }}>Login ID / Roll No:</span>
                  <strong style={{ fontSize: '0.95rem', color: '#151B54', fontFamily: 'monospace' }}>{credentialsModalData.jntuNo}</strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#FFFFFF', padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid #E2E8F0' }}>
                  <span style={{ fontSize: '0.8rem', color: '#64748B', fontWeight: 600 }}>Portal URL:</span>
                  <span style={{ fontSize: '0.825rem', color: '#2563EB', fontWeight: 700 }}>http://localhost:5173/</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#FFFFFF', padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid #E2E8F0' }}>
                  <span style={{ fontSize: '0.8rem', color: '#64748B', fontWeight: 600 }}>Password:</span>
                  <strong style={{ fontSize: '0.95rem', color: '#059669', fontFamily: 'monospace' }}>{credentialsModalData.passwordHint || 'Password@123'}</strong>
                </div>
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: '0.75rem', paddingTop: '0.25rem' }}>
                <button
                  type="button"
                  style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', backgroundColor: '#151B54', color: 'white', fontWeight: 700, padding: '0.65rem 1rem', borderRadius: '8px', border: 'none', cursor: 'pointer' }}
                  onClick={() => {
                    const text = `HMS Student Login Credentials:\nStudent Name: ${credentialsModalData.name}\nRoll No / Login ID: ${credentialsModalData.jntuNo}\nPassword: ${credentialsModalData.passwordHint || 'Password@123'}\nAllocated Room: ${credentialsModalData.blockName} Room ${credentialsModalData.roomNumber} (${credentialsModalData.bedNumber || 'Bed-1'})\nURL: http://localhost:5173/`;
                    navigator.clipboard.writeText(text);
                    showToast('Login credentials copied to clipboard!');
                  }}
                >
                  <Check size={16} />
                  <span>Copy Credentials</span>
                </button>

                <button
                  type="button"
                  className="btn-light-secondary"
                  onClick={() => setIsCredentialsModalOpen(false)}
                  style={{ padding: '0.65rem 1rem', fontWeight: 600, borderRadius: '8px' }}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RoomManagementPage;
