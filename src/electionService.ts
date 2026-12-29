import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  writeBatch,
  increment
} from 'firebase/firestore';
import { db } from './firebase';
import {
  Candidate,
  Party,
  Position,
  VoteRecord,
  VoteSelection,
  ElectionConfig,
  DEFAULT_CONFIG
} from './types';

const CONFIG_DOC_ID = 'main_election_config';
const LEGACY_TEMPLATE_CANDIDATES: Record<string, string[]> = {
  president: ['pres_alex', 'pres_marcus'],
  vice_president: ['vp_priya', 'vp_david']
};

/**
 * Initialize election config in Firestore and remove untouched legacy default positions once.
 * Never seeds fake default positions or candidates.
 */
export async function initializeElectionData(): Promise<void> {
  try {
    const configRef = doc(db, 'election_config', CONFIG_DOC_ID);
    const configSnap = await getDoc(configRef);

    let shouldCleanLegacyPositions = false;

    if (!configSnap.exists()) {
      await setDoc(configRef, {
        ...DEFAULT_CONFIG,
        defaultPositionsCleaned: true,
        createdAt: Date.now()
      });
      shouldCleanLegacyPositions = true;
    } else {
      const data = configSnap.data();
      const updates: Record<string, any> = {};
      const oldNameRegex = /ahia|re[\s-]*election|civicvote/i;

      if (!data.appName || oldNameRegex.test(data.appName)) {
        updates.appName = 'HUDA Election 2027';
      }
      if (!data.electionTitle || oldNameRegex.test(data.electionTitle)) {
        updates.electionTitle = 'HUDA Election 2027';
      }
      if (data.organizationName && oldNameRegex.test(data.organizationName)) {
        updates.organizationName = 'HUDA Student Union';
      }
      if (!data.academicYear || /2026\s*[-–/]\s*2027|^2026$/.test(String(data.academicYear))) {
        updates.academicYear = '2027-2028';
      }
      if (!data.adminUsername || data.adminUsername === 'adminhuda') {
        updates.adminUsername = 'hudacore2027';
      }
      if (
        !data.adminPassword ||
        data.adminPassword === 'admin' ||
        data.adminPassword === 'hudaahiaelection'
      ) {
        updates.adminPassword = 'hudacore2027newbies';
      }
      if (!data.boothPin) {
        updates.boothPin = '2027';
      }
      if (!data.defaultPositionsCleaned) {
        shouldCleanLegacyPositions = true;
        updates.defaultPositionsCleaned = true;
      }

      if (Object.keys(updates).length > 0) {
        await updateDoc(configRef, updates);
      }
    }

    // One-time cleanup of untouched legacy template positions/candidates only
    if (shouldCleanLegacyPositions) {
      const positionsSnap = await getDocs(collection(db, 'positions'));
      const batch = writeBatch(db);
      let hasDeletes = false;

      positionsSnap.forEach((docSnap) => {
        const templateCandIds = LEGACY_TEMPLATE_CANDIDATES[docSnap.id];
        if (!templateCandIds) return;
        const posData = docSnap.data() as Position;
        const cands = posData.candidates || [];
        const allLegacy =
          cands.length > 0 && cands.every((c) => templateCandIds.includes(c.id));
        if (allLegacy) {
          batch.delete(docSnap.ref);
          hasDeletes = true;
        }
      });

      if (hasDeletes) {
        await batch.commit();
      }
    }
  } catch (err) {
    console.warn('Notice: Firestore initial check skipped or operating offline:', err);
  }
}

/**
 * Subscribe to election positions in real-time.
 * Returns the exact list stored in Firestore (empty array if none exist).
 */
export function subscribeToPositions(callback: (positions: Position[]) => void) {
  try {
    const colRef = collection(db, 'positions');
    return onSnapshot(
      colRef,
      (snapshot) => {
        const list: Position[] = [];
        snapshot.forEach((docSnap) => {
          list.push(docSnap.data() as Position);
        });
        list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        callback(list);
      },
      (err) => {
        console.warn('Real-time positions listener error:', err);
        callback([]);
      }
    );
  } catch (err) {
    console.warn('Could not attach positions snapshot listener:', err);
    callback([]);
    return () => {};
  }
}

/**
 * Subscribe to election parties in real-time.
 */
export function subscribeToParties(callback: (parties: Party[]) => void) {
  try {
    const colRef = collection(db, 'parties');
    return onSnapshot(
      colRef,
      (snapshot) => {
        const list: Party[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ ...(docSnap.data() as Party), id: docSnap.id });
        });
        list.sort((a, b) => a.name.localeCompare(b.name));
        callback(list);
      },
      (err) => {
        console.warn('Real-time parties listener error:', err);
        callback([]);
      }
    );
  } catch (err) {
    console.warn('Could not attach parties snapshot listener:', err);
    callback([]);
    return () => {};
  }
}

/**
 * Subscribe to election config.
 */
export function subscribeToConfig(callback: (config: ElectionConfig) => void) {
  try {
    const configRef = doc(db, 'election_config', CONFIG_DOC_ID);
    return onSnapshot(
      configRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          const oldNameRegex = /ahia|re[\s-]*election|civicvote/i;
          callback({
            ...DEFAULT_CONFIG,
            ...data,
            appName:
              !data.appName || oldNameRegex.test(data.appName)
                ? 'HUDA Election 2027'
                : data.appName,
            electionTitle:
              !data.electionTitle || oldNameRegex.test(data.electionTitle)
                ? 'HUDA Election 2027'
                : data.electionTitle,
            organizationName:
              data.organizationName && oldNameRegex.test(data.organizationName)
                ? 'HUDA Student Union'
                : data.organizationName || DEFAULT_CONFIG.organizationName,
            academicYear:
              !data.academicYear || /2026\s*[-–/]\s*2027|^2026$/.test(String(data.academicYear))
                ? '2027-2028'
                : data.academicYear,
            adminUsername:
              !data.adminUsername || data.adminUsername === 'adminhuda'
                ? 'hudacore2027'
                : data.adminUsername,
            adminPassword:
              !data.adminPassword ||
              data.adminPassword === 'admin' ||
              data.adminPassword === 'hudaahiaelection'
                ? 'hudacore2027newbies'
                : data.adminPassword,
            boothPin: data.boothPin || '2027'
          } as ElectionConfig);
        } else {
          callback(DEFAULT_CONFIG);
        }
      },
      (err) => {
        console.warn('Config snapshot error (falling back to defaults):', err);
        callback(DEFAULT_CONFIG);
      }
    );
  } catch (err) {
    console.warn('Could not attach config snapshot listener:', err);
    callback(DEFAULT_CONFIG);
    return () => {};
  }
}

/**
 * Subscribe to all votes in real-time for live admin counting.
 */
export function subscribeToVotes(
  callback: (votes: VoteRecord[]) => void,
  onError?: (err: any) => void
) {
  try {
    const votesCol = collection(db, 'votes');
    const q = query(votesCol, orderBy('submittedAt', 'desc'));
    return onSnapshot(
      q,
      (snapshot) => {
        const votes: VoteRecord[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          votes.push({
            id: docSnap.id,
            voterName: data.voterName || 'Anonymous',
            adNo: data.adNo || data.voterId || 'N/A',
            voterId: data.adNo || data.voterId || 'N/A',
            selections: data.selections || {},
            submittedAt: data.submittedAt || Date.now(),
            verificationHash: data.verificationHash || 'BALLOT-RECORDED',
            avatarUrl: data.avatarUrl
          });
        });
        callback(votes);
      },
      (err) => {
        console.error('Votes snapshot error:', err);
        if (onError) onError(err);
      }
    );
  } catch (err) {
    console.error('Could not attach votes snapshot listener:', err);
    if (onError) onError(err);
    return () => {};
  }
}

/**
 * Submit a ballot with voter selections (including party metadata).
 */
export async function submitBallot(
  voterName: string,
  adNo: string,
  selections: { [positionId: string]: VoteSelection }
): Promise<{ success: boolean; voteId: string; hash: string }> {
  const timestamp = Date.now();
  const cleanName = voterName.trim();
  const cleanAdNo = adNo.trim();

  // Strip undefined properties from selections so Firestore never rejects writes
  const cleanSelections: { [positionId: string]: VoteSelection } = {};
  Object.entries(selections).forEach(([posId, sel]) => {
    const entry: VoteSelection = {
      candidateId: sel.candidateId,
      candidateName: sel.candidateName
    };
    if (sel.partyId) entry.partyId = sel.partyId;
    if (sel.partyName) entry.partyName = sel.partyName;
    cleanSelections[posId] = entry;
  });

  const rawHashString = `${cleanAdNo}-${cleanName}-${timestamp}-${JSON.stringify(cleanSelections)}`;
  let hashNum = 0;
  for (let i = 0; i < rawHashString.length; i++) {
    hashNum = (hashNum << 5) - hashNum + rawHashString.charCodeAt(i);
    hashNum |= 0;
  }
  const verificationHash = 'VOTE-' + Math.abs(hashNum).toString(16).toUpperCase().padStart(8, '0');

  const ballot: VoteRecord = {
    voterName: cleanName,
    adNo: cleanAdNo,
    voterId: cleanAdNo,
    selections: cleanSelections,
    submittedAt: timestamp,
    verificationHash
  };

  const voteDocRef = await addDoc(collection(db, 'votes'), ballot);

  try {
    const batch = writeBatch(db);
    for (const [posId, sel] of Object.entries(cleanSelections)) {
      const tallyRef = doc(db, 'tallies', `${posId}_${sel.candidateId}`);
      batch.set(
        tallyRef,
        {
          positionId: posId,
          candidateId: sel.candidateId,
          candidateName: sel.candidateName,
          partyId: sel.partyId || null,
          partyName: sel.partyName || null,
          voteCount: increment(1),
          lastUpdated: serverTimestamp()
        },
        { merge: true }
      );
    }

    const auditRef = doc(collection(db, 'audit_logs'));
    batch.set(auditRef, {
      action: 'BALLOT_CAST',
      adNoMasked: cleanAdNo.slice(0, 2) + '***' + cleanAdNo.slice(-2),
      voterName: cleanName,
      timestamp,
      verificationHash
    });

    await batch.commit();
  } catch (tallyErr) {
    console.warn('Note: Tallies batch update notice:', tallyErr);
  }

  return { success: true, voteId: voteDocRef.id, hash: verificationHash };
}

/**
 * Update global election settings & web portal name in Firebase.
 */
export async function saveElectionConfig(updates: Partial<ElectionConfig>): Promise<void> {
  const configRef = doc(db, 'election_config', CONFIG_DOC_ID);
  await setDoc(configRef, updates, { merge: true });
}

/**
 * Create or update a party in Firestore.
 */
export async function saveParty(party: Party): Promise<void> {
  const partyRef = doc(db, 'parties', party.id);
  const payload: Party = {
    id: party.id,
    name: party.name.trim(),
    shortCode: (party.shortCode || '').trim(),
    color: party.color || '#0f172a',
    symbolUrl: (party.symbolUrl || '').trim(),
    description: (party.description || '').trim()
  };
  await setDoc(partyRef, payload, { merge: true });
}

/**
 * Delete a party from Firestore.
 */
export async function deleteParty(partyId: string): Promise<void> {
  const partyRef = doc(db, 'parties', partyId);
  await deleteDoc(partyRef);
}

/**
 * Create or update a position in Firestore.
 */
export async function savePosition(position: Position): Promise<void> {
  const positionRef = doc(db, 'positions', position.id);
  await setDoc(positionRef, position, { merge: true });
}

/**
 * Delete a position from Firestore.
 */
export async function deletePosition(positionId: string): Promise<void> {
  const positionRef = doc(db, 'positions', positionId);
  await deleteDoc(positionRef);
}

/**
 * Update or add a candidate inside a position.
 */
export async function saveCandidate(positionId: string, updatedCandidate: Candidate): Promise<void> {
  const positionRef = doc(db, 'positions', positionId);
  const snap = await getDoc(positionRef);
  if (snap.exists()) {
    const posData = snap.data() as Position;
    const existingCandidates = posData.candidates || [];
    const candidateIndex = existingCandidates.findIndex((c) => c.id === updatedCandidate.id);

    const sanitizedCandidate: Candidate = {
      id: updatedCandidate.id,
      name: updatedCandidate.name.trim(),
      department: (updatedCandidate.department || '').trim(),
      tagline: (updatedCandidate.tagline || '').trim(),
      bio: (updatedCandidate.bio || '').trim(),
      avatarUrl: (updatedCandidate.avatarUrl || '').trim(),
      agenda: (updatedCandidate.agenda || []).filter((a) => a.trim().length > 0),
      partyId: updatedCandidate.partyId || '',
      partyName: (updatedCandidate.partyName || '').trim(),
      signUrl: (updatedCandidate.signUrl || '').trim()
    };

    const newCandidates = [...existingCandidates];
    if (candidateIndex >= 0) {
      newCandidates[candidateIndex] = sanitizedCandidate;
    } else {
      newCandidates.push(sanitizedCandidate);
    }
    await setDoc(positionRef, { ...posData, candidates: newCandidates }, { merge: true });
  }
}

/**
 * Delete a candidate from a position.
 */
export async function deleteCandidate(positionId: string, candidateId: string): Promise<void> {
  const positionRef = doc(db, 'positions', positionId);
  const snap = await getDoc(positionRef);
  if (snap.exists()) {
    const posData = snap.data() as Position;
    const newCandidates = (posData.candidates || []).filter((c) => c.id !== candidateId);
    await setDoc(positionRef, { ...posData, candidates: newCandidates }, { merge: true });
  }
}

/**
 * Update an individual ballot (e.g. edit voter name or Ad No typo).
 */
export async function updateVoteRecord(
  voteId: string,
  updatedData: Partial<VoteRecord>
): Promise<void> {
  const voteRef = doc(db, 'votes', voteId);
  await updateDoc(voteRef, updatedData);
}

/**
 * Delete a specific ballot from Firestore.
 */
export async function deleteVoteRecord(voteId: string): Promise<void> {
  const voteRef = doc(db, 'votes', voteId);
  await deleteDoc(voteRef);
}

/**
 * Reset all votes (Admin feature)
 */
export async function resetElectionVotes(): Promise<void> {
  const votesSnap = await getDocs(collection(db, 'votes'));
  const batch = writeBatch(db);
  votesSnap.forEach((d) => {
    batch.delete(d.ref);
  });

  const talliesSnap = await getDocs(collection(db, 'tallies'));
  talliesSnap.forEach((d) => {
    batch.delete(d.ref);
  });

  const auditSnap = await getDocs(collection(db, 'audit_logs'));
  auditSnap.forEach((d) => {
    batch.delete(d.ref);
  });

  await batch.commit();
}

/**
 * Update election status (active / paused / closed)
 */
export async function updateElectionStatus(
  status: 'active' | 'paused' | 'closed'
): Promise<void> {
  const configRef = doc(db, 'election_config', CONFIG_DOC_ID);
  await setDoc(configRef, { status }, { merge: true });
}

/**
 * Restore default election branding and config in Firestore.
 */
export async function restoreDefaultConfig(): Promise<void> {
  const configRef = doc(db, 'election_config', CONFIG_DOC_ID);
  await setDoc(configRef, DEFAULT_CONFIG);
}

/**
 * Seed sample votes across whatever custom positions & candidates the admin created.
 */
export async function seedSampleVotes(positions: Position[], count = 8): Promise<void> {
  const eligiblePositions = positions.filter((p) => (p.candidates || []).length > 0);
  if (eligiblePositions.length === 0) {
    throw new Error('Add at least one position with candidates before generating demo ballots.');
  }

  const sampleVoters = [
    { name: 'Maya Lin', adNo: 'AD-1042' },
    { name: 'Julian Hayes', adNo: 'AD-2189' },
    { name: 'Sarah Jenkins', adNo: 'AD-3310' },
    { name: 'Devon Patel', adNo: 'AD-4055' },
    { name: 'Koa Takahashi', adNo: 'AD-5120' },
    { name: 'Chloe Dubois', adNo: 'AD-6294' },
    { name: 'Aiden Brooks', adNo: 'AD-7811' },
    { name: 'Fatima Al-Mansoor', adNo: 'AD-8923' },
    { name: 'Lucas Rivera', adNo: 'AD-9140' },
    { name: 'Grace Kim', adNo: 'AD-9502' }
  ];

  const votersToUse = sampleVoters.slice(0, count);

  for (const voter of votersToUse) {
    const selections: { [positionId: string]: VoteSelection } = {};
    for (const pos of eligiblePositions) {
      const pick = pos.candidates[Math.floor(Math.random() * pos.candidates.length)];
      selections[pos.id] = {
        candidateId: pick.id,
        candidateName: pick.name,
        partyId: pick.partyId,
        partyName: pick.partyName
      };
    }
    await submitBallot(voter.name, voter.adNo, selections);
  }
}
