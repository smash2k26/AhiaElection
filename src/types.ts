export interface Party {
  id: string;
  name: string;
  shortCode?: string;
  color: string;
  symbolUrl?: string;
  description?: string;
}

export interface Candidate {
  id: string;
  name: string;
  tagline: string;
  bio: string;
  avatarUrl: string;
  department: string;
  agenda: string[];
  partyId?: string;
  partyName?: string;
  signUrl?: string;
}

export interface Position {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  description: string;
  candidates: Candidate[];
}

export interface VoteSelection {
  candidateId: string;
  candidateName: string;
  partyId?: string;
  partyName?: string;
}

export interface VoteRecord {
  id?: string;
  voterName: string; // Full Name
  adNo: string;      // Admission Number / Ad No
  voterId?: string;  // Kept for backward compatibility
  selections: {
    [positionId: string]: VoteSelection;
  };
  submittedAt: number;
  verificationHash: string;
  avatarUrl?: string;
}

export interface ElectionConfig {
  appName: string;          // Web / Portal name (e.g. "HUDA Election 2027")
  electionTitle: string;    // Main election title
  academicYear: string;     // Academic year / session
  organizationName: string; // Organization / Institution
  status: 'active' | 'paused' | 'closed';
  allowMultipleSubmissionsPerDevice: boolean;
  announcement?: string;
  adminUsername?: string;
  adminPassword?: string;
  boothPin?: string;
  defaultPositionsCleaned?: boolean;
}

// No default positions or candidates — admins create their own cleanly.
export const DEFAULT_POSITIONS: Position[] = [];

export const DEFAULT_PARTY_COLORS = [
  '#0f172a', // Deep Slate
  '#2563eb', // Royal Blue
  '#059669', // Emerald
  '#7c3aed', // Violet
  '#e11d48', // Rose
  '#d97706', // Amber
  '#0891b2', // Cyan
  '#4f46e5', // Indigo
];

export const DEFAULT_CONFIG: ElectionConfig = {
  appName: 'HUDA Election 2027',
  electionTitle: 'HUDA Election 2027',
  organizationName: 'HUDA Student Union',
  academicYear: '2027-2028',
  status: 'active',
  allowMultipleSubmissionsPerDevice: false,
  announcement: '',
  adminUsername: 'hudacore2027',
  adminPassword: 'hudacore2027newbies',
  boothPin: '2027',
  defaultPositionsCleaned: true
};
