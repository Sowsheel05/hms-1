import { Prisma } from '@prisma/client';

/**
 * Hostel Scoping Utility
 * Enforces authoritative segregation between Boys Hostel and Girls Hostel:
 * - Girls Warden: strictly GIRLS only
 * - Boys Warden: strictly BOYS only
 * - System Administrator: BOTH (ALL), with support for filtering by gender
 */

export type HostelScope = 'BOYS' | 'GIRLS' | 'ALL';

const insensitive: Prisma.QueryMode = 'insensitive';

/**
 * Resolves effective scope given a manager's authoritative scope and an optional client filter
 */
export function resolveEffectiveScope(
  managerScope?: HostelScope,
  requestedScopeOrGender?: string
): 'BOYS' | 'GIRLS' | 'ALL' {
  // If warden is strictly scoped to BOYS or GIRLS, cannot be overridden by query
  if (managerScope === 'BOYS' || managerScope === 'GIRLS') {
    return managerScope;
  }

  // Admin / unscoped manager can filter if requested
  if (requestedScopeOrGender) {
    const val = requestedScopeOrGender.trim().toUpperCase();
    if (val === 'BOYS' || val === 'MALE' || val === 'BOY') return 'BOYS';
    if (val === 'GIRLS' || val === 'FEMALE' || val === 'GIRL') return 'GIRLS';
  }

  return 'ALL';
}

/**
 * Prisma filter for Block records
 */
export function buildBlockScopeCondition(scope: 'BOYS' | 'GIRLS' | 'ALL'): Prisma.BlockWhereInput | null {
  if (scope === 'BOYS') {
    return {
      OR: [
        { name: { contains: 'Boys', mode: insensitive } },
        { name: { contains: 'BH', mode: insensitive } },
        { code: { contains: 'BH', mode: insensitive } },
        { code: { contains: 'BB', mode: insensitive } },
        { description: { contains: 'male', mode: insensitive } },
        { description: { contains: 'boy', mode: insensitive } },
      ],
    };
  }
  if (scope === 'GIRLS') {
    return {
      OR: [
        { name: { contains: 'Girls', mode: insensitive } },
        { name: { contains: 'GH', mode: insensitive } },
        { code: { contains: 'GH', mode: insensitive } },
        { code: { contains: 'GB', mode: insensitive } },
        { description: { contains: 'female', mode: insensitive } },
        { description: { contains: 'girl', mode: insensitive } },
      ],
    };
  }
  return null;
}

/**
 * Prisma filter for Room records
 */
export function buildRoomScopeCondition(scope: 'BOYS' | 'GIRLS' | 'ALL'): Prisma.RoomWhereInput | null {
  const blockCondition = buildBlockScopeCondition(scope);
  if (!blockCondition) return null;
  return {
    block: blockCondition,
  };
}

/**
 * Prisma filter for RoomAllocation records
 */
export function buildRoomAllocationScopeCondition(scope: 'BOYS' | 'GIRLS' | 'ALL'): Prisma.RoomAllocationWhereInput | null {
  const blockCondition = buildBlockScopeCondition(scope);
  if (!blockCondition) return null;
  return {
    room: {
      block: blockCondition,
    },
  };
}

/**
 * Prisma filter for Student records
 */
export function buildStudentScopeCondition(scope: 'BOYS' | 'GIRLS' | 'ALL'): Prisma.StudentWhereInput | null {
  if (scope === 'BOYS') {
    return {
      OR: [
        { blockName: { contains: 'Boys', mode: insensitive } },
        { blockName: { contains: 'BH', mode: insensitive } },
        { blockName: { contains: 'BB', mode: insensitive } },
        {
          roomAllocations: {
            some: {
              status: 'ACTIVE',
              room: {
                block: {
                  OR: [
                    { name: { contains: 'Boys', mode: insensitive } },
                    { name: { contains: 'BH', mode: insensitive } },
                    { code: { contains: 'BH', mode: insensitive } },
                    { code: { contains: 'BB', mode: insensitive } },
                  ],
                },
              },
            },
          },
        },
        { hostelApplications: { some: { gender: { equals: 'Male', mode: insensitive } } } },
        { hostelApplications: { some: { preferredBlock: { contains: 'Boys', mode: insensitive } } } },
        { hostelApplications: { some: { preferredBlock: { contains: 'BH', mode: insensitive } } } },
        { hostelApplications: { some: { preferredBlock: { contains: 'BB', mode: insensitive } } } },
      ],
    };
  }
  if (scope === 'GIRLS') {
    return {
      OR: [
        { blockName: { contains: 'Girls', mode: insensitive } },
        { blockName: { contains: 'GH', mode: insensitive } },
        { blockName: { contains: 'GB', mode: insensitive } },
        {
          roomAllocations: {
            some: {
              status: 'ACTIVE',
              room: {
                block: {
                  OR: [
                    { name: { contains: 'Girls', mode: insensitive } },
                    { name: { contains: 'GH', mode: insensitive } },
                    { code: { contains: 'GH', mode: insensitive } },
                    { code: { contains: 'GB', mode: insensitive } },
                  ],
                },
              },
            },
          },
        },
        { hostelApplications: { some: { gender: { equals: 'Female', mode: insensitive } } } },
        { hostelApplications: { some: { preferredBlock: { contains: 'Girls', mode: insensitive } } } },
        { hostelApplications: { some: { preferredBlock: { contains: 'GH', mode: insensitive } } } },
        { hostelApplications: { some: { preferredBlock: { contains: 'GB', mode: insensitive } } } },
      ],
    };
  }
  return null;
}

/**
 * Prisma filter for HostelApplication records
 */
export function buildHostelApplicationScopeCondition(scope: 'BOYS' | 'GIRLS' | 'ALL'): Prisma.HostelApplicationWhereInput | null {
  if (scope === 'BOYS') {
    return {
      OR: [
        { gender: { equals: 'Male', mode: insensitive } },
        { preferredBlock: { contains: 'Boys', mode: insensitive } },
        { preferredBlock: { startsWith: 'BH', mode: insensitive } },
        { student: { blockName: { contains: 'Boys', mode: insensitive } } },
        { student: { blockName: { startsWith: 'BH', mode: insensitive } } },
      ],
    };
  }
  if (scope === 'GIRLS') {
    return {
      OR: [
        { gender: { equals: 'Female', mode: insensitive } },
        { preferredBlock: { contains: 'Girls', mode: insensitive } },
        { preferredBlock: { startsWith: 'GH', mode: insensitive } },
        { student: { blockName: { contains: 'Girls', mode: insensitive } } },
        { student: { blockName: { startsWith: 'GH', mode: insensitive } } },
      ],
    };
  }
  return null;
}
