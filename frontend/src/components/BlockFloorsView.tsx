import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  Plus,
  MoreVertical,
  X,
  Upload,
  RotateCw,
  AlertTriangle,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import {
  managementApiService,
  Block,
  BlockFloor,
  BlockFloorRoom,
} from '../services/api';

interface BlockFloorsViewProps {
  block: Block;
  canEdit: boolean;
  onBack: () => void;
  onToast: (text: string, type?: 'success' | 'error') => void;
}

const ROOM_TYPE_OPTIONS = [
  'Non-AC Room (1 Sharing)',
  'Non-AC Room (2 Sharing)',
  'Non-AC Room (3 Sharing)',
  'Non-AC Room (4 Sharing)',
  'AC Room (1 Sharing)',
  'AC Room (2 Sharing)',
  'AC Room (3 Sharing)',
  'AC Room (4 Sharing)',
];

function inferCapacityFromType(roomType: string): number {
  const match = roomType.match(/(\d+)\s*sharing/i);
  if (match) return Number(match[1]);
  return 2;
}

export const BlockFloorsView: React.FC<BlockFloorsViewProps> = ({
  block,
  canEdit,
  onBack,
  onToast,
}) => {
  const [floors, setFloors] = useState<BlockFloor[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [roomTypeFilters, setRoomTypeFilters] = useState<Record<string, string>>({});
  const [openMenuFloorId, setOpenMenuFloorId] = useState<string | null>(null);

  // Room Details Modal
  const [selectedRoom, setSelectedRoom] = useState<BlockFloorRoom | null>(null);
  const [editRoomType, setEditRoomType] = useState<string>('');
  const [editCapacity, setEditCapacity] = useState<number>(2);
  const [isSavingRoom, setIsSavingRoom] = useState<boolean>(false);
  const [roomModalError, setRoomModalError] = useState<string | null>(null);

  // Add New Floor Modal
  const [isAddFloorOpen, setIsAddFloorOpen] = useState<boolean>(false);
  const [floorName, setFloorName] = useState<string>('');
  const [floorArea, setFloorArea] = useState<string>('');
  const [floorExits, setFloorExits] = useState<string>('');
  const [floorStatus, setFloorStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [floorInspectedAt, setFloorInspectedAt] = useState<string>('');
  const [floorCctvCount, setFloorCctvCount] = useState<string>('');
  const [floorPlanFile, setFloorPlanFile] = useState<File | null>(null);
  const [isSavingFloor, setIsSavingFloor] = useState<boolean>(false);
  const [floorModalError, setFloorModalError] = useState<string | null>(null);

  // Add Room(s) to Floor Modal
  const [addRoomsFloor, setAddRoomsFloor] = useState<BlockFloor | null>(null);
  const [roomPrefix, setRoomPrefix] = useState<string>('');
  const [startNumber, setStartNumber] = useState<string>('');
  const [endNumber, setEndNumber] = useState<string>('');
  const [newRoomType, setNewRoomType] = useState<string>('');
  const [isSavingRooms, setIsSavingRooms] = useState<boolean>(false);
  const [addRoomsError, setAddRoomsError] = useState<string | null>(null);

  // Bulk Edit Room Types Modal
  const [bulkEditFloor, setBulkEditFloor] = useState<BlockFloor | null>(null);
  const [bulkRoomType, setBulkRoomType] = useState<string>('');
  const [selectedRoomIds, setSelectedRoomIds] = useState<Set<string>>(new Set());
  const [isSavingBulk, setIsSavingBulk] = useState<boolean>(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const fetchFloors = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await managementApiService.getBlockFloors(block.id);
      setFloors(res.floors || []);
    } catch (err: any) {
      setError(err.message || 'Unable to load floors for this block.');
    } finally {
      setIsLoading(false);
    }
  }, [block.id]);

  useEffect(() => {
    fetchFloors();
  }, [fetchFloors]);

  const allRoomTypeOptions = useMemo(() => {
    const set = new Set<string>(ROOM_TYPE_OPTIONS);
    floors.forEach((f) => f.rooms.forEach((r) => r.roomType && set.add(r.roomType)));
    return Array.from(set);
  }, [floors]);

  const openRoomDetails = (room: BlockFloorRoom) => {
    setSelectedRoom(room);
    setEditRoomType(room.roomType || 'Non-AC Room (2 Sharing)');
    setEditCapacity(room.capacity || 2);
    setRoomModalError(null);
  };

  const handleSaveRoomConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoom || !canEdit) return;
    setIsSavingRoom(true);
    setRoomModalError(null);
    try {
      await managementApiService.updateRoom(selectedRoom.id, {
        roomType: editRoomType,
        capacity: editCapacity,
      });
      onToast(`Room ${selectedRoom.roomNumber} updated.`);
      setSelectedRoom(null);
      await fetchFloors();
    } catch (err: any) {
      setRoomModalError(err.message || 'Failed to update room configuration.');
    } finally {
      setIsSavingRoom(false);
    }
  };

  const handleCreateFloor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    if (!floorName.trim()) {
      setFloorModalError('Floor name is required.');
      return;
    }
    setIsSavingFloor(true);
    setFloorModalError(null);
    try {
      const res = await managementApiService.createBlockFloor(block.id, {
        name: floorName.trim(),
        areaSqft: floorArea,
        emergencyExits: floorExits,
        status: floorStatus,
        lastInspectedAt: floorInspectedAt,
        cctvCount: floorCctvCount,
        floorPlanFile,
      });
      onToast(res.message || 'Floor added successfully.');
      setIsAddFloorOpen(false);
      setFloorName('');
      setFloorArea('');
      setFloorExits('');
      setFloorStatus('ACTIVE');
      setFloorInspectedAt('');
      setFloorCctvCount('');
      setFloorPlanFile(null);
      await fetchFloors();
    } catch (err: any) {
      setFloorModalError(err.message || 'Failed to create floor.');
    } finally {
      setIsSavingFloor(false);
    }
  };

  const handleDeleteFloor = async (floor: BlockFloor) => {
    if (!canEdit || !floor.isPersisted) return;
    setOpenMenuFloorId(null);
    try {
      const res = await managementApiService.deleteBlockFloor(block.id, floor.id);
      onToast(res.message || 'Floor deleted.');
      await fetchFloors();
    } catch (err: any) {
      onToast(err.message || 'Failed to delete floor.', 'error');
    }
  };

  const openAddRoomsModal = (floor: BlockFloor) => {
    setAddRoomsFloor(floor);
    setRoomPrefix(block.code ? block.code.charAt(0).toUpperCase() : 'G');
    setStartNumber('');
    setEndNumber('');
    setNewRoomType('');
    setAddRoomsError(null);
  };

  const handleAddRooms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addRoomsFloor || !canEdit) return;
    if (!startNumber.trim()) {
      setAddRoomsError('Start Number is required.');
      return;
    }
    if (!newRoomType) {
      setAddRoomsError('Please select a Room Type.');
      return;
    }
    setIsSavingRooms(true);
    setAddRoomsError(null);
    try {
      const res = await managementApiService.batchCreateFloorRooms(
        block.id,
        addRoomsFloor.floorNumber,
        {
          roomPrefix: roomPrefix.trim(),
          startNumber: startNumber.trim(),
          endNumber: endNumber.trim() || undefined,
          roomType: newRoomType,
          capacity: inferCapacityFromType(newRoomType),
        }
      );
      onToast(res.message || 'Rooms added successfully.');
      setAddRoomsFloor(null);
      await fetchFloors();
    } catch (err: any) {
      setAddRoomsError(err.message || 'Failed to create rooms.');
    } finally {
      setIsSavingRooms(false);
    }
  };

  const openBulkEditModal = (floor: BlockFloor) => {
    setBulkEditFloor(floor);
    setBulkRoomType('');
    setSelectedRoomIds(new Set());
    setBulkError(null);
  };

  const toggleBulkRoom = (roomId: string) => {
    setSelectedRoomIds((prev) => {
      const next = new Set(prev);
      if (next.has(roomId)) next.delete(roomId);
      else next.add(roomId);
      return next;
    });
  };

  const handleBulkUpdateRooms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkEditFloor || !canEdit) return;
    if (!bulkRoomType) {
      setBulkError('Please select a new Room Type.');
      return;
    }
    if (selectedRoomIds.size === 0) {
      setBulkError('Please select at least one room to update.');
      return;
    }
    setIsSavingBulk(true);
    setBulkError(null);
    try {
      const res = await managementApiService.bulkUpdateBlockRooms(block.id, {
        roomIds: Array.from(selectedRoomIds),
        roomType: bulkRoomType,
        capacity: inferCapacityFromType(bulkRoomType),
      });
      onToast(res.message || 'Rooms updated successfully.');
      setBulkEditFloor(null);
      await fetchFloors();
    } catch (err: any) {
      setBulkError(err.message || 'Failed to bulk update rooms.');
    } finally {
      setIsSavingBulk(false);
    }
  };

  const getRoomIndicatorState = (room: BlockFloorRoom) => {
    if (room.status === 'UNDER_MAINTENANCE') return 'maintenance';
    if (room.hasOpenIssue) return 'issue';
    if (room.occupancy > 0) return 'occupied';
    return 'vacant';
  };

  return (
    <div className="block-floors-view">
      {/* Top Bar */}
      <div className="block-floors-header">
        <div className="block-floors-title-group">
          <button
            type="button"
            className="btn-secondary block-floors-back-btn"
            onClick={onBack}
            aria-label="Back to Blocks"
          >
            <ArrowLeft size={16} />
            <span>Back</span>
          </button>
          <h2 className="block-floors-title">{block.name} Floors</h2>
        </div>

        <div className="block-floors-header-actions">
          <button
            type="button"
            className="sync-btn"
            onClick={fetchFloors}
            disabled={isLoading}
            title="Refresh floors"
          >
            <RotateCw size={15} className={isLoading ? 'spin-anim' : ''} />
            <span>Refresh</span>
          </button>
          {canEdit && (
            <button
              type="button"
              className="btn-navy-primary"
              onClick={() => {
                setFloorModalError(null);
                setIsAddFloorOpen(true);
              }}
            >
              <Plus size={16} />
              <span>Add Floor</span>
            </button>
          )}
        </div>
      </div>

      {/* Loading */}
      {isLoading && floors.length === 0 && (
        <div className="block-floor-card skeleton-card" style={{ height: '280px' }} />
      )}

      {/* Error */}
      {error && (
        <div className="mgmt-error-card" role="alert">
          <AlertTriangle size={32} className="mgmt-error-icon" />
          <h3 className="mgmt-error-title">Unable to Load Floors</h3>
          <p className="mgmt-error-msg">{error}</p>
          <button type="button" onClick={fetchFloors} className="btn-primary" style={{ marginTop: '0.75rem' }}>
            Retry
          </button>
        </div>
      )}

      {/* Empty Floors */}
      {!isLoading && !error && floors.length === 0 && (
        <div className="block-empty-card">
          <h3 className="block-empty-title">No Floors Configured Yet</h3>
          <p className="block-empty-desc">
            {canEdit
              ? 'Click "+ Add Floor" to create a floor and start adding rooms.'
              : 'No floors or rooms have been configured for this block yet.'}
          </p>
        </div>
      )}

      {/* Floor Cards */}
      {!error &&
        floors.map((floor) => {
          const selectedFilter = roomTypeFilters[floor.id] || 'ALL';
          const floorRoomTypes = Array.from(
            new Set(floor.rooms.map((r) => r.roomType).filter(Boolean))
          );
          const visibleRooms =
            selectedFilter === 'ALL'
              ? floor.rooms
              : floor.rooms.filter((r) => r.roomType === selectedFilter);

          return (
            <div key={floor.id} className="block-floor-card">
              <div className="block-floor-card-header">
                <div>
                  <h3 className="block-floor-name">{floor.name}</h3>
                  <p className="block-floor-meta">
                    {floor.status === 'INACTIVE' ? 'Inactive' : 'Active'} &bull; {floor.rooms.length} Rooms
                  </p>
                </div>

                {canEdit && (
                  <div className="block-floor-actions">
                    {floor.isPersisted && (
                      <div className="floor-menu-wrap">
                        <button
                          type="button"
                          className="floor-icon-btn"
                          onClick={() =>
                            setOpenMenuFloorId((prev) => (prev === floor.id ? null : floor.id))
                          }
                          aria-label={`Floor options for ${floor.name}`}
                        >
                          <MoreVertical size={16} />
                        </button>
                        {openMenuFloorId === floor.id && (
                          <div className="floor-dropdown-menu">
                            <button
                              type="button"
                              className="floor-dropdown-item danger"
                              onClick={() => handleDeleteFloor(floor)}
                            >
                              <Trash2 size={14} />
                              <span>Delete Floor</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      className="btn-navy-primary"
                      onClick={() => openAddRoomsModal(floor)}
                    >
                      Add Room(s)
                    </button>
                    <button
                      type="button"
                      className="btn-navy-primary"
                      onClick={() => openBulkEditModal(floor)}
                      disabled={floor.rooms.length === 0}
                    >
                      Bulk Edit Rooms
                    </button>
                  </div>
                )}
              </div>

              {/* Filter by Room Type */}
              <div className="block-floor-filter-wrap">
                <label className="block-floor-filter-label" htmlFor={`filter-${floor.id}`}>
                  Filter by Room Type:
                </label>
                <select
                  id={`filter-${floor.id}`}
                  className="block-floor-filter-select"
                  value={selectedFilter}
                  onChange={(e) =>
                    setRoomTypeFilters((prev) => ({ ...prev, [floor.id]: e.target.value }))
                  }
                >
                  <option value="ALL">All Types</option>
                  {floorRoomTypes.map((rt) => (
                    <option key={rt} value={rt}>
                      {rt}
                    </option>
                  ))}
                </select>
              </div>

              {/* Rooms Grid */}
              {visibleRooms.length === 0 ? (
                <p className="block-floor-empty-rooms">No rooms on this floor.</p>
              ) : (
                <div className="block-floor-rooms-grid">
                  {visibleRooms.map((room) => {
                    const state = getRoomIndicatorState(room);
                    return (
                      <button
                        key={room.id}
                        type="button"
                        className={`floor-room-tile state-${state}`}
                        onClick={() => openRoomDetails(room)}
                      >
                        <span className="floor-room-number">{room.roomNumber}</span>
                        <span className="floor-room-occupancy">
                          {room.occupancy} / {room.capacity}
                        </span>
                        <span className="floor-room-type">{room.roomType}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Legend */}
              <div className="block-floor-legend">
                <span className="legend-item">
                  <span className="legend-dot occupied" /> Occupied
                </span>
                <span className="legend-item">
                  <span className="legend-dot maintenance" /> Maintenance
                </span>
                <span className="legend-item">
                  <span className="legend-dot issue" /> Issue
                </span>
                <span className="legend-item">
                  <span className="legend-dot vacant" /> Vacant
                </span>
              </div>
            </div>
          );
        })}

      {/* 1. Room Details Modal (Image 3) */}
      {selectedRoom && (
        <div className="mgmt-modal-backdrop" onClick={() => setSelectedRoom(null)}>
          <div className="floor-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="floor-modal-header">
              <h3 className="floor-modal-title">Room {selectedRoom.roomNumber} Details</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setSelectedRoom(null)}
                aria-label="Close room details"
              >
                <X size={18} />
              </button>
            </div>

            {canEdit ? (
              <form onSubmit={handleSaveRoomConfig} className="edit-room-config-box">
                <h4 className="edit-room-config-title">Edit Room Config</h4>
                {roomModalError && <p className="floor-form-error">{roomModalError}</p>}
                <div className="edit-room-config-row">
                  <div className="edit-room-field">
                    <label>Room Type</label>
                    <select
                      value={editRoomType}
                      onChange={(e) => {
                        setEditRoomType(e.target.value);
                        setEditCapacity(inferCapacityFromType(e.target.value));
                      }}
                    >
                      {allRoomTypeOptions.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="edit-room-field capacity">
                    <label>Custom Capacity</label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={editCapacity}
                      onChange={(e) => setEditCapacity(Number(e.target.value))}
                    />
                  </div>
                  <button type="submit" className="btn-navy-primary" disabled={isSavingRoom}>
                    {isSavingRoom ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="edit-room-config-box">
                <div className="room-readonly-meta">
                  <span>
                    <strong>Room Type:</strong> {selectedRoom.roomType}
                  </span>
                  <span>
                    <strong>Capacity:</strong> {selectedRoom.capacity}
                  </span>
                </div>
              </div>
            )}

            <div className="room-detail-section">
              <h4 className="room-detail-heading">
                Members ({selectedRoom.occupancy}/{selectedRoom.capacity})
              </h4>
              {selectedRoom.activeOccupants.length === 0 ? (
                <div className="room-detail-empty-box">No members found.</div>
              ) : (
                <div className="room-detail-list">
                  {selectedRoom.activeOccupants.map((m) => (
                    <div key={m.allocationId} className="room-detail-list-item">
                      <div>
                        <strong>{m.name}</strong> ({m.jntuNo})
                      </div>
                      <span className="room-detail-sub">{m.bedNumber || 'Allocated'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="room-detail-section">
              <h4 className="room-detail-heading">Maintenance History</h4>
              {selectedRoom.maintenanceHistory.length === 0 ? (
                <div className="room-detail-empty-box">No maintenance records.</div>
              ) : (
                <div className="room-detail-list">
                  {selectedRoom.maintenanceHistory.map((rec) => (
                    <div key={rec.id} className="room-detail-list-item">
                      <div>
                        <strong>{rec.title}</strong>
                        <div className="room-detail-sub">
                          {rec.category} &bull; {new Date(rec.createdAt).toLocaleDateString()}
                        </div>
                      </div>
                      <span className="room-detail-badge">{rec.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. Add New Floor Modal (Image 6) */}
      {isAddFloorOpen && canEdit && (
        <div className="mgmt-modal-backdrop" onClick={() => setIsAddFloorOpen(false)}>
          <div className="floor-modal-card floor-modal-scroll" onClick={(e) => e.stopPropagation()}>
            <div className="floor-modal-header">
              <h3 className="floor-modal-title">Add New Floor</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setIsAddFloorOpen(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateFloor} className="floor-form">
              {floorModalError && <p className="floor-form-error">{floorModalError}</p>}
              <div className="floor-form-group">
                <label>Name *</label>
                <input
                  type="text"
                  placeholder="Floor name"
                  value={floorName}
                  onChange={(e) => setFloorName(e.target.value)}
                  required
                />
              </div>
              <div className="floor-form-group">
                <label>Area (sqft)</label>
                <input
                  type="number"
                  placeholder="Total area of the floor"
                  value={floorArea}
                  onChange={(e) => setFloorArea(e.target.value)}
                />
              </div>
              <div className="floor-form-group">
                <label>Emergency Exits</label>
                <input
                  type="number"
                  placeholder="Number of emergency exits"
                  value={floorExits}
                  onChange={(e) => setFloorExits(e.target.value)}
                />
              </div>
              <div className="floor-form-group">
                <label>Status *</label>
                <select
                  value={floorStatus}
                  onChange={(e) => setFloorStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </div>
              <div className="floor-form-group">
                <label>Last Inspected At</label>
                <input
                  type="datetime-local"
                  value={floorInspectedAt}
                  onChange={(e) => setFloorInspectedAt(e.target.value)}
                />
              </div>
              <div className="floor-form-group">
                <label>Floor Plan (Image)</label>
                <label className="floor-upload-dropzone">
                  <Upload size={24} />
                  <span>
                    {floorPlanFile ? floorPlanFile.name : 'Drag & drop your floor plan image here'}
                  </span>
                  <small>or click to browse files (JPG, PNG)</small>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg"
                    hidden
                    onChange={(e) => setFloorPlanFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
              <div className="floor-form-group">
                <label>CCTV Count</label>
                <input
                  type="number"
                  placeholder="Number of CCTVs"
                  value={floorCctvCount}
                  onChange={(e) => setFloorCctvCount(e.target.value)}
                />
              </div>
              <div className="floor-modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setIsAddFloorOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-navy-primary" disabled={isSavingFloor}>
                  {isSavingFloor ? 'Adding...' : 'Add Floor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Add Room(s) to Floor Modal (Image 4) */}
      {addRoomsFloor && canEdit && (
        <div className="mgmt-modal-backdrop" onClick={() => setAddRoomsFloor(null)}>
          <div className="floor-modal-card floor-modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="floor-modal-header">
              <h3 className="floor-modal-title">Add Room(s) to Floor</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setAddRoomsFloor(null)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleAddRooms} className="floor-form">
              {addRoomsError && <p className="floor-form-error">{addRoomsError}</p>}
              <div className="floor-form-group">
                <label>Room Prefix</label>
                <input
                  type="text"
                  placeholder="G"
                  value={roomPrefix}
                  onChange={(e) => setRoomPrefix(e.target.value)}
                />
              </div>
              <div className="floor-form-group">
                <label>Start Number</label>
                <input
                  type="text"
                  placeholder="e.g. 001 or 101"
                  value={startNumber}
                  onChange={(e) => setStartNumber(e.target.value)}
                  required
                />
              </div>
              <div className="floor-form-group">
                <label>
                  End Number <span className="optional-label">(optional, for multiple rooms)</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. 020 or 120"
                  value={endNumber}
                  onChange={(e) => setEndNumber(e.target.value)}
                />
              </div>
              <div className="floor-form-group">
                <label>Room Type</label>
                <select
                  value={newRoomType}
                  onChange={(e) => setNewRoomType(e.target.value)}
                  required
                >
                  <option value="">Select Room Type</option>
                  {allRoomTypeOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div className="floor-modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setAddRoomsFloor(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-navy-primary" disabled={isSavingRooms}>
                  {isSavingRooms ? 'Adding...' : 'Add Room(s)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. Bulk Edit Room Types Modal (Image 5) */}
      {bulkEditFloor && canEdit && (
        <div className="mgmt-modal-backdrop" onClick={() => setBulkEditFloor(null)}>
          <div className="floor-modal-card floor-modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="floor-modal-header">
              <h3 className="floor-modal-title">Bulk Edit Room Types</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setBulkEditFloor(null)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleBulkUpdateRooms} className="floor-form">
              {bulkError && <p className="floor-form-error">{bulkError}</p>}
              <div className="floor-form-group">
                <label>Select New Room Type</label>
                <select
                  value={bulkRoomType}
                  onChange={(e) => setBulkRoomType(e.target.value)}
                  required
                >
                  <option value="">Select Room Type</option>
                  {allRoomTypeOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div className="floor-form-group">
                <label>Select Rooms to Update</label>
                <div className="bulk-rooms-grid">
                  {bulkEditFloor.rooms.map((room) => {
                    const checked = selectedRoomIds.has(room.id);
                    return (
                      <label
                        key={room.id}
                        className={`bulk-room-tile ${checked ? 'selected' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleBulkRoom(room.id)}
                        />
                        <span className="floor-room-number">{room.roomNumber}</span>
                        <span className="floor-room-occupancy">
                          {room.occupancy} / {room.capacity}
                        </span>
                        <span className="floor-room-type">{room.roomType}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="floor-modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setBulkEditFloor(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-navy-primary" disabled={isSavingBulk}>
                  <CheckCircle2 size={15} />
                  <span>{isSavingBulk ? 'Updating...' : 'Update Rooms'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
