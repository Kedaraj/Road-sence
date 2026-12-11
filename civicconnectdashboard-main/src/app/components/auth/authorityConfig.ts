export interface AuthorityDepartment {
  id: 'police' | 'ambulance' | 'construction' | 'admin';
  name: string;
  icon: string;
  department: string;
  badgeHint: string;
}

export const AUTHORITY_DEPARTMENTS: AuthorityDepartment[] = [
  {
    id: 'police',
    name: 'Traffic Police',
    icon: '🚓',
    department: 'Traffic Police',
    badgeHint: 'POL-105',
  },
  {
    id: 'ambulance',
    name: 'Ambulance Driver',
    icon: '🚑',
    department: 'Emergency Services',
    badgeHint: 'AMB-012',
  },
  {
    id: 'construction',
    name: 'Construction Authority',
    icon: '🚧',
    department: 'PWD Belagavi',
    badgeHint: 'CON-024',
  },
  {
    id: 'admin',
    name: 'City Authority / Admin',
    icon: '🏛️',
    department: 'City Authority',
    badgeHint: 'ADM-002',
  },
];
