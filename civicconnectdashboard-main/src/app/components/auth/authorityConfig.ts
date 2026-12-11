export interface AuthorityDepartment {
  id: 'police' | 'ambulance' | 'construction' | 'admin';
  name: string;
  icon: string;
  email: string;
  department: string;
  badgeHint: string;
}

export const AUTHORITY_DEPARTMENTS: AuthorityDepartment[] = [
  {
    id: 'police',
    name: 'Traffic Police',
    icon: '🚓',
    email: 'police@civic.com',
    department: 'Traffic Police',
    badgeHint: 'POL-105',
  },
  {
    id: 'ambulance',
    name: 'Ambulance Driver',
    icon: '🚑',
    email: 'ambulance@civic.com',
    department: 'Emergency Services',
    badgeHint: 'AMB-012',
  },
  {
    id: 'construction',
    name: 'Construction Authority',
    icon: '🚧',
    email: 'construction@civic.com',
    department: 'PWD Belagavi',
    badgeHint: 'CON-024',
  },
  {
    id: 'admin',
    name: 'City Authority / Admin',
    icon: '🏛️',
    email: 'admin@civic.com',
    department: 'City Authority',
    badgeHint: 'ADM-002',
  },
];
