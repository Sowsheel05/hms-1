/**
 * Authoritative role-based presentation helpers for HMS Management Portal.
 * Maps authenticated user roles to appropriate dashboard titles, subtitles,
 * and portal badge tags across the entire application.
 */

export const getRoleDashboardTitle = (role?: string): string => {
  if (!role) return 'Admin Dashboard';
  const r = role.toUpperCase();
  if (r === 'OFFICE_STAFF' || r === 'STAFF') {
    return 'Staff Dashboard';
  }
  if (r === 'FINANCE_OFFICER') {
    return 'Finance & Accounts Dashboard';
  }
  if (r === 'CHIEF_WARDEN_BOYS' || r === 'WARDEN_BOYS') {
    return 'Boys Hostel Warden Dashboard';
  }
  if (r === 'CHIEF_WARDEN_GIRLS' || r === 'WARDEN_GIRLS') {
    return 'Girls Hostel Warden Dashboard';
  }
  if (r.includes('WARDEN')) {
    return 'Warden Dashboard';
  }
  if (r === 'ADMISSION_OFFICER') {
    return 'Admission Officer Dashboard';
  }
  if (r === 'MAINTENANCE_STAFF') {
    return 'Maintenance Dashboard';
  }
  if (r === 'ADMIN' || r === 'SUPPORT_ADMIN' || r === 'HOSTEL_ADMIN' || r === 'COLLEGE_DIRECTOR') {
    return 'Admin Dashboard';
  }
  return `${role.replace(/_/g, ' ')} Dashboard`;
};

export const getRoleDashboardSubtitle = (role?: string): string => {
  if (!role) return 'A concise operational overview of hostel administration and residential oversight.';
  const r = role.toUpperCase();
  if (r === 'OFFICE_STAFF' || r === 'STAFF') {
    return 'Student fee collections, fee structures, dues management, and guest billing records.';
  }
  if (r === 'FINANCE_OFFICER') {
    return 'Institutional fee structures, student dues reconciliation, cash receipts, and financial audit.';
  }
  if (r === 'CHIEF_WARDEN_BOYS' || r === 'WARDEN_BOYS') {
    return 'Boys residential oversight, room allocations, leave authorizations, and movement passes.';
  }
  if (r === 'CHIEF_WARDEN_GIRLS' || r === 'WARDEN_GIRLS') {
    return 'Girls residential oversight, room allocations, leave authorizations, and movement passes.';
  }
  if (r.includes('WARDEN')) {
    return 'Resident welfare oversight, room allocation, leave authorizations, and movement passes.';
  }
  if (r === 'ADMISSION_OFFICER') {
    return 'Student hostel admissions, registration verification, and fee reconciliation.';
  }
  if (r === 'MAINTENANCE_STAFF') {
    return 'Hostel infrastructure maintenance, block inspections, and room repairs.';
  }
  return 'A concise operational overview of hostel administration and residential oversight.';
};

export const getRolePortalBadge = (role?: string): string => {
  if (!role) return 'ADMIN PORTAL';
  const r = role.toUpperCase();
  if (r === 'OFFICE_STAFF' || r === 'STAFF' || r === 'FINANCE_OFFICER') {
    return 'STAFF PORTAL';
  }
  if (r === 'CHIEF_WARDEN_BOYS' || r === 'WARDEN_BOYS') {
    return 'BOYS WARDEN PORTAL';
  }
  if (r === 'CHIEF_WARDEN_GIRLS' || r === 'WARDEN_GIRLS') {
    return 'GIRLS WARDEN PORTAL';
  }
  if (r.includes('WARDEN')) {
    return 'WARDEN PORTAL';
  }
  if (r === 'ADMISSION_OFFICER') {
    return 'ADMISSION PORTAL';
  }
  if (r === 'MAINTENANCE_STAFF') {
    return 'MAINTENANCE PORTAL';
  }
  if (r === 'SUPPORT_ADMIN') {
    return 'TECH SUPPORT PORTAL';
  }
  if (r === 'HOSTEL_ADMIN' || r === 'COLLEGE_DIRECTOR') {
    return 'DIRECTOR PORTAL';
  }
  return 'ADMIN PORTAL';
};

export const getRoleDisplayName = (role?: string): string => {
  if (!role) return 'Administrator';
  const r = role.toUpperCase();
  if (r === 'OFFICE_STAFF') return 'Office Staff';
  if (r === 'FINANCE_OFFICER') return 'Finance Officer';
  if (r === 'STAFF') return 'Staff Member';
  if (r === 'WARDEN') return 'Hostel Warden';
  if (r === 'CHIEF_WARDEN') return 'Chief Warden';
  if (r === 'CHIEF_WARDEN_BOYS') return 'Chief Warden (Boys)';
  if (r === 'CHIEF_WARDEN_GIRLS') return 'Chief Warden (Girls)';
  if (r === 'WARDEN_BOYS') return 'Boys Hostel Warden';
  if (r === 'WARDEN_GIRLS') return 'Girls Hostel Warden';
  if (r === 'ADMISSION_OFFICER') return 'Admission Officer';
  if (r === 'MAINTENANCE_STAFF') return 'Maintenance Staff';
  if (r === 'ADMIN') return 'College Administrator';
  if (r === 'SUPPORT_ADMIN') return 'Multi-College Support Admin';
  if (r === 'HOSTEL_ADMIN') return 'Hostel Administrator';
  if (r === 'COLLEGE_DIRECTOR') return 'College Director';
  return role.replace(/_/g, ' ');
};
