import React, { useState, useMemo } from 'react';
import {
  Position,
  Party,
  Candidate,
  VoteRecord,
  ElectionConfig,
  DEFAULT_PARTY_COLORS
} from './types';
import {
  RotateCcw,
  Download,
  Search,
  Check,
  ArrowLeft,
  Plus,
  Edit3,
  X,
  Save,
  Trash2,
  Globe,
  FileText,
  Flag,
  Layers,
  BarChart3,
  Users,
  AlertTriangle
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  resetElectionVotes,
  updateElectionStatus,
  seedSampleVotes,
  savePosition,
  deletePosition,
  saveParty,
  deleteParty,
  saveCandidate,
  deleteCandidate,
  updateVoteRecord,
  deleteVoteRecord,
  saveElectionConfig
} from './electionService';
import { downloadFullElectionResultsPDF } from './pdfReportGenerator';
import { AdminCharts, computePartyStandings } from './components/AdminCharts';
import { ImageField } from './components/ImageField';

interface AdminDashboardProps {
  positions: Position[];
  parties: Party[];
  votes: VoteRecord[];
  config: ElectionConfig;
  onBackToVoting: () => void;
  onLogout?: () => void;
}

type AdminTab = 'counts' | 'parties' | 'positions' | 'ballots' | 'branding';

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  positions,
  parties,
  votes,
  config,
  onBackToVoting,
  onLogout
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<AdminTab>('counts');
  const [isResetting, setIsResetting] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [notice, setNotice] = useState<{ text: string; type: 'ok' | 'err' } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [isConfirmBusy, setIsConfirmBusy] = useState(false);

  // Editable Branding & Web Config state
  const [editingConfig, setEditingConfig] = useState<ElectionConfig>({ ...config });
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  // Party modal
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [isAddingParty, setIsAddingParty] = useState(false);
  const [isSavingParty, setIsSavingParty] = useState(false);

  // Position modal
  const [editingPosition, setEditingPosition] = useState<Position | null>(null);
  const [isAddingPosition, setIsAddingPosition] = useState(false);
  const [isSavingPosition, setIsSavingPosition] = useState(false);

  // Candidate modal
  const [editingCandidateData, setEditingCandidateData] = useState<{
    positionId: string;
    positionTitle: string;
    candidate: Candidate;
    isNew?: boolean;
  } | null>(null);
  const [isSavingCandidate, setIsSavingCandidate] = useState(false);

  // Ballot editing modal
  const [editingBallot, setEditingBallot] = useState<VoteRecord | null>(null);
  const [isSavingBallot, setIsSavingBallot] = useState(false);

  React.useEffect(() => {
    setEditingConfig({ ...config });
  }, [config]);

  const showNotice = (text: string, type: 'ok' | 'err' = 'ok') => {
    setNotice({ text, type });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 3600);
  };

  const partyById = useMemo(() => {
    const map = new Map<string, Party>();
    parties.forEach((p) => map.set(p.id, p));
    return map;
  }, [parties]);

  // Compute tallies
  const tallies = useMemo(() => {
    const counts: { [positionId: string]: { [candidateId: string]: number } } = {};
    const totals: { [positionId: string]: number } = {};

    positions.forEach((pos) => {
      counts[pos.id] = {};
      totals[pos.id] = 0;
      (pos.candidates || []).forEach((c) => {
        counts[pos.id][c.id] = 0;
      });
    });

    votes.forEach((v) => {
      if (!v.selections) return;
      Object.entries(v.selections).forEach(([posId, sel]) => {
        if (counts[posId] && counts[posId][sel.candidateId] !== undefined) {
          counts[posId][sel.candidateId] += 1;
          totals[posId] += 1;
        }
      });
    });

    return { counts, totals };
  }, [positions, votes]);

  const partyStandings = useMemo(
    () => computePartyStandings(positions, parties, votes),
    [positions, parties, votes]
  );

  const filteredVotes = useMemo(() => {
    if (!searchTerm.trim()) return votes;
    const term = searchTerm.toLowerCase();
    return votes.filter(
      (v) =>
        (v.voterName && v.voterName.toLowerCase().includes(term)) ||
        (v.adNo && v.adNo.toLowerCase().includes(term)) ||
        (v.voterId && v.voterId.toLowerCase().includes(term)) ||
        (v.verificationHash && v.verificationHash.toLowerCase().includes(term))
    );
  }, [votes, searchTerm]);

  const runConfirmAction = async () => {
    if (!confirmDialog) return;
    try {
      setIsConfirmBusy(true);
      await confirmDialog.onConfirm();
      setConfirmDialog(null);
    } catch (err: any) {
      showNotice(err?.message || 'Action failed. Please try again.', 'err');
    } finally {
      setIsConfirmBusy(false);
    }
  };

  // Config Save
  const handleSaveConfigSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSavingConfig(true);
      await saveElectionConfig(editingConfig);
      showNotice('Settings saved to Firebase.');
    } catch (err: any) {
      showNotice('Error saving settings: ' + err.message, 'err');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleStatusChange = async (newStatus: 'active' | 'paused' | 'closed') => {
    try {
      await updateElectionStatus(newStatus);
      showNotice(`Election status set to ${newStatus}.`);
    } catch (err: any) {
      showNotice('Error updating status: ' + err.message, 'err');
    }
  };

  const handleResetVotes = async () => {
    try {
      setIsResetting(true);
      await resetElectionVotes();
      setShowResetConfirm(false);
      showNotice('All election votes have been cleared.');
    } catch (err: any) {
      showNotice('Error resetting votes: ' + err.message, 'err');
    } finally {
      setIsResetting(false);
    }
  };

  const handleSeedVotes = async () => {
    try {
      setIsSeeding(true);
      await seedSampleVotes(positions, 8);
      showNotice('Added 8 demo ballots.');
    } catch (err: any) {
      showNotice(err?.message || 'Error adding demo ballots.', 'err');
    } finally {
      setIsSeeding(false);
    }
  };

  // Party CRUD
  const handleSavePartySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingParty || !editingParty.name.trim()) return;
    try {
      setIsSavingParty(true);
      await saveParty(editingParty);
      showNotice(`Party "${editingParty.name.trim()}" saved.`);
      setEditingParty(null);
      setIsAddingParty(false);
    } catch (err: any) {
      showNotice('Error saving party: ' + err.message, 'err');
    } finally {
      setIsSavingParty(false);
    }
  };

  const askDeleteParty = (party: Party) => {
    setConfirmDialog({
      title: 'Delete Party',
      message: `Delete "${party.name}" from registered parties? Candidates assigned to it will keep their vote history.`,
      confirmLabel: 'Delete Party',
      onConfirm: async () => {
        await deleteParty(party.id);
        showNotice(`Deleted party "${party.name}".`);
      }
    });
  };

  // Position CRUD
  const handleSavePositionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPosition || !editingPosition.title.trim()) return;
    try {
      setIsSavingPosition(true);
      await savePosition({
        ...editingPosition,
        title: editingPosition.title.trim(),
        subtitle: (editingPosition.subtitle || '').trim(),
        description: (editingPosition.description || '').trim()
      });
      showNotice(`Position "${editingPosition.title.trim()}" saved.`);
      setEditingPosition(null);
      setIsAddingPosition(false);
    } catch (err: any) {
      showNotice('Error saving position: ' + err.message, 'err');
    } finally {
      setIsSavingPosition(false);
    }
  };

  const askDeletePosition = (position: Position) => {
    setConfirmDialog({
      title: 'Delete Position',
      message: `Delete "${position.title}" and its candidate list? This cannot be undone.`,
      confirmLabel: 'Delete Position',
      onConfirm: async () => {
        await deletePosition(position.id);
        showNotice(`Deleted position "${position.title}".`);
      }
    });
  };

  // Candidate CRUD
  const handleSaveCandidateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCandidateData || !editingCandidateData.candidate.name.trim()) return;
    try {
      setIsSavingCandidate(true);
      await saveCandidate(editingCandidateData.positionId, editingCandidateData.candidate);
      showNotice(`Candidate "${editingCandidateData.candidate.name.trim()}" saved.`);
      setEditingCandidateData(null);
    } catch (err: any) {
      showNotice('Error saving candidate: ' + err.message, 'err');
    } finally {
      setIsSavingCandidate(false);
    }
  };

  const askDeleteCandidate = (positionId: string, candidate: Candidate) => {
    setConfirmDialog({
      title: 'Remove Candidate',
      message: `Remove "${candidate.name}" from this position?`,
      confirmLabel: 'Remove',
      onConfirm: async () => {
        await deleteCandidate(positionId, candidate.id);
        showNotice(`Removed "${candidate.name}".`);
      }
    });
  };

  // Ballot CRUD
  const handleSaveBallotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBallot || !editingBallot.id) return;
    try {
      setIsSavingBallot(true);
      await updateVoteRecord(editingBallot.id, {
        voterName: editingBallot.voterName,
        adNo: editingBallot.adNo,
        voterId: editingBallot.adNo
      });
      showNotice('Voter record updated.');
      setEditingBallot(null);
    } catch (err: any) {
      showNotice('Error updating ballot: ' + err.message, 'err');
    } finally {
      setIsSavingBallot(false);
    }
  };

  const askDeleteBallot = (vote: VoteRecord) => {
    if (!vote.id) return;
    setConfirmDialog({
      title: 'Delete Ballot',
      message: `Delete the ballot cast by "${vote.voterName}"?`,
      confirmLabel: 'Delete Ballot',
      onConfirm: async () => {
        await deleteVoteRecord(vote.id!);
        showNotice(`Deleted ballot for "${vote.voterName}".`);
      }
    });
  };

  // Exports
  const handleExportCSV = () => {
    if (votes.length === 0) {
      showNotice('No votes available to export yet.', 'err');
      return;
    }

    const headers = ['Voter Name', 'Admission No', 'Date & Time', 'Receipt Code'];
    positions.forEach((p) => {
      headers.push(p.title);
      headers.push(`${p.title} Party`);
    });

    const rows = votes.map((v) => {
      const row = [
        `"${v.voterName || 'Anonymous'}"`,
        `"${v.adNo || v.voterId || 'N/A'}"`,
        `"${new Date(v.submittedAt).toLocaleString()}"`,
        `"${v.verificationHash || ''}"`
      ];
      positions.forEach((p) => {
        const sel = v.selections?.[p.id];
        row.push(`"${sel?.candidateName || 'N/A'}"`);
        row.push(`"${sel?.partyName || 'Independent'}"`);
      });
      return row.join(',');
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `huda_election_2027_votes_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showNotice('CSV file exported.');
  };

  const handleDownloadPDF = () => {
    try {
      downloadFullElectionResultsPDF(positions, votes, config, tallies, parties);
      showNotice('Full Results PDF with party & position graphs downloaded.');
    } catch (err: any) {
      showNotice('Failed to generate PDF: ' + (err?.message || 'Unknown error'), 'err');
    }
  };

  const tabs: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id: 'counts', label: 'Results & Graphs', icon: <BarChart3 className="w-3.5 h-3.5" /> },
    { id: 'parties', label: `Parties (${parties.length})`, icon: <Flag className="w-3.5 h-3.5" /> },
    { id: 'positions', label: `Positions (${positions.length})`, icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'ballots', label: `Ballots (${votes.length})`, icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'branding', label: 'Settings', icon: <Globe className="w-3.5 h-3.5" /> }
  ];

  const totalCandidatesCount = positions.reduce(
    (acc, p) => acc + (p.candidates?.length || 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Frosted Header & Liquid Sliding Tabs */}
      <div className="glass-panel rounded-[2rem] p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={onBackToVoting}
              className="w-10 h-10 rounded-full bg-white/80 hover:bg-white border border-slate-200/80 text-slate-700 flex items-center justify-center transition-colors shrink-0 cursor-pointer shadow-xs"
              title="Return to Voting Booth"
            >
              <ArrowLeft className="w-4 h-4" />
            </motion.button>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
                Admin Dashboard
              </h1>
              <p className="text-xs text-slate-600 truncate">
                {config.appName || 'HUDA Election 2027'}
                <span aria-hidden="true" className="mx-1.5">·</span>
                <span className="capitalize">{config.status}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={handleDownloadPDF}
              className="h-9 px-4 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer shadow-sm"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Result PDF</span>
            </motion.button>
            {onLogout && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={onLogout}
                className="h-9 px-4 rounded-full bg-white/75 hover:bg-white border border-slate-200/80 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                Log Out
              </motion.button>
            )}
          </div>
        </div>

        {/* Scrollable Responsive Tab Strip with Liquid Sliding Pill */}
        <div className="flex items-center gap-1 p-1.5 rounded-full bg-slate-900/[0.045] border border-white/70 overflow-x-auto no-scrollbar">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className="relative px-3.5 sm:px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {isActive && (
                  <motion.span
                    layoutId="admin-tab-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-white shadow-sm"
                  />
                )}
                <span className={`relative z-10 flex items-center gap-1.5 ${isActive ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}>
                  {tab.icon}
                  <span>{tab.label}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Toast Notice */}
      <AnimatePresence>
        {notice && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            className={`px-4 py-3 rounded-2xl text-xs font-medium flex items-center gap-2 shadow-md ${
              notice.type === 'err'
                ? 'bg-rose-600 text-white'
                : 'bg-slate-900 text-white'
            }`}
          >
            {notice.type === 'err' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{notice.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Responsive Frosted KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          { label: 'Total Ballots', value: votes.length },
          { label: 'Positions', value: positions.length },
          { label: 'Parties', value: parties.length },
          { label: 'Candidates', value: totalCandidatesCount }
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="glass-tile liquid-touch rounded-[1.5rem] p-4 sm:p-5"
          >
            <span className="text-xs text-slate-600 block relative z-10">{kpi.label}</span>
            <span className="text-2xl sm:text-3xl font-bold text-slate-900 font-mono-tabular mt-1 block relative z-10">
              {kpi.value}
            </span>
          </div>
        ))}
      </div>

      {/* Tab Content */}
      <AnimatePresence mode="wait">
        {/* ===================================================================== */}
        {/* TAB 1: RESULTS & PARTY GRAPHS                                         */}
        {/* ===================================================================== */}
        {activeTab === 'counts' && (
          <motion.div
            key="tab-counts"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Live Election Analytics
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSeedVotes}
                  disabled={isSeeding || totalCandidatesCount === 0}
                  className="h-9 px-3.5 text-xs font-medium rounded-full glass-tile text-slate-700 hover:bg-white transition-colors disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                >
                  {isSeeding ? 'Adding...' : '+ Demo Ballots'}
                </button>
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="h-9 px-3.5 text-xs font-medium rounded-full glass-tile text-slate-700 hover:bg-white transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            {/* Responsive Recharts Party & Turnout Graphs */}
            <AdminCharts
              positions={positions}
              parties={parties}
              votes={votes}
              tallies={tallies}
            />

            {/* Position-by-Position Detailed Tallies */}
            <div className="space-y-4">
              {positions.length === 0 ? (
                <div className="glass-panel rounded-[2rem] p-10 text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-900">No positions added yet</p>
                  <p className="text-xs text-slate-600">
                    Go to the Positions tab to create election positions and candidates.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('positions')}
                    className="h-10 px-5 rounded-full bg-slate-900 text-white text-xs font-medium cursor-pointer"
                  >
                    Manage Positions
                  </button>
                </div>
              ) : (
                positions.map((pos) => {
                  const posTotal = tallies.totals[pos.id] || 0;
                  const candidates = pos.candidates || [];
                  const maxCandVotes = candidates.reduce((max, c) => {
                    const v = tallies.counts[pos.id]?.[c.id] || 0;
                    return v > max ? v : max;
                  }, 0);

                  return (
                    <div
                      key={pos.id}
                      className="glass-panel rounded-[1.75rem] p-5 sm:p-6 space-y-4"
                    >
                      <div className="flex items-start justify-between gap-3 border-b border-slate-900/5 pb-3.5">
                        <div className="min-w-0">
                          <h3 className="font-bold text-base text-slate-900 truncate">{pos.title}</h3>
                          {pos.subtitle && (
                            <p className="text-xs text-slate-500 truncate">{pos.subtitle}</p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-lg font-bold font-mono-tabular text-slate-900 block leading-none">
                            {posTotal}
                          </span>
                          <span className="text-[11px] text-slate-500">votes</span>
                        </div>
                      </div>

                      {/* Stacked 100% Share Bar */}
                      {candidates.length > 0 && (
                        <div className="h-3 w-full bg-slate-900/[0.06] rounded-full overflow-hidden flex">
                          {candidates.map((cand, idx) => {
                            const cVotes = tallies.counts[pos.id]?.[cand.id] || 0;
                            const cPct = posTotal > 0 ? (cVotes / posTotal) * 100 : 0;
                            const party = cand.partyId ? partyById.get(cand.partyId) : undefined;
                            const barColor = party?.color || DEFAULT_PARTY_COLORS[idx % DEFAULT_PARTY_COLORS.length];
                            return (
                              <motion.div
                                key={cand.id}
                                initial={{ width: 0 }}
                                animate={{ width: `${cPct}%` }}
                                transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                                style={{ backgroundColor: barColor }}
                                className="h-full"
                                title={`${cand.name}: ${cVotes} votes (${cPct.toFixed(1)}%)`}
                              />
                            );
                          })}
                        </div>
                      )}

                      {/* Candidate Tally Tiles */}
                      {candidates.length === 0 ? (
                        <p className="text-xs text-slate-500">No candidates in this position.</p>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {candidates.map((cand, idx) => {
                            const cVotes = tallies.counts[pos.id]?.[cand.id] || 0;
                            const cPctNum = posTotal > 0 ? (cVotes / posTotal) * 100 : 0;
                            const isLeading = posTotal > 0 && cVotes === maxCandVotes && maxCandVotes > 0;
                            const party = cand.partyId ? partyById.get(cand.partyId) : undefined;
                            const barColor = party?.color || DEFAULT_PARTY_COLORS[idx % DEFAULT_PARTY_COLORS.length];
                            const signSrc = cand.signUrl || party?.symbolUrl || '';

                            return (
                              <div
                                key={cand.id}
                                className="glass-tile liquid-touch rounded-2xl p-4 space-y-3"
                              >
                                <div className="relative z-10 flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    {signSrc ? (
                                      <img
                                        src={signSrc}
                                        alt={cand.name}
                                        referrerPolicy="no-referrer"
                                        className="w-10 h-10 rounded-xl object-contain bg-white border border-slate-200/80 p-1 shrink-0"
                                      />
                                    ) : cand.avatarUrl ? (
                                      <img
                                        src={cand.avatarUrl}
                                        alt={cand.name}
                                        referrerPolicy="no-referrer"
                                        className="w-10 h-10 rounded-xl object-cover border border-white shrink-0"
                                      />
                                    ) : (
                                      <div
                                        className="w-10 h-10 rounded-xl text-white flex items-center justify-center text-xs font-bold shrink-0"
                                        style={{ backgroundColor: barColor }}
                                      >
                                        {cand.name.slice(0, 2).toUpperCase()}
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-slate-900 truncate">
                                        {cand.name}
                                        {isLeading && (
                                          <span className="ml-2 text-[10px] font-semibold text-emerald-700">
                                            Leading
                                          </span>
                                        )}
                                      </p>
                                      <p className="text-xs text-slate-500 truncate">
                                        {cand.partyName || party?.name || 'Independent'}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="text-right font-mono-tabular shrink-0">
                                    <span className="text-base font-bold text-slate-900 block leading-none">
                                      {cVotes}
                                    </span>
                                    <span className="text-[11px] text-slate-600">
                                      {cPctNum.toFixed(1)}%
                                    </span>
                                  </div>
                                </div>

                                <div className="relative z-10 w-full h-2 bg-slate-900/[0.06] rounded-full overflow-hidden">
                                  <motion.div
                                    initial={{ width: 0 }}
                                    animate={{ width: `${cPctNum}%` }}
                                    transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                                    style={{ backgroundColor: barColor }}
                                    className="h-full rounded-full"
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        )}

        {/* ===================================================================== */}
        {/* TAB 2: PARTIES MANAGEMENT                                             */}
        {/* ===================================================================== */}
        {activeTab === 'parties' && (
          <motion.div
            key="tab-parties"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600">
                Create parties with custom colors and symbols to power candidate cards and party graphs.
              </p>
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  setEditingParty({
                    id: 'party_' + Date.now(),
                    name: '',
                    shortCode: '',
                    color: DEFAULT_PARTY_COLORS[parties.length % DEFAULT_PARTY_COLORS.length],
                    symbolUrl: '',
                    description: ''
                  });
                  setIsAddingParty(true);
                }}
                className="h-10 px-4 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>Add Party</span>
              </motion.button>
            </div>

            {parties.length === 0 ? (
              <div className="glass-panel rounded-[2rem] p-10 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-slate-900/5 flex items-center justify-center mx-auto text-slate-600">
                  <Flag className="w-5 h-5" />
                </div>
                <p className="text-sm font-semibold text-slate-900">No parties added yet</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Add student parties or coalitions with their symbol image and color so you can track party-based results graphs.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {parties.map((party) => {
                  const standing = partyStandings.find(
                    (s) => s.name.toLowerCase() === party.name.toLowerCase()
                  );
                  return (
                    <div
                      key={party.id}
                      className="glass-panel liquid-touch rounded-[1.75rem] p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="relative z-10 flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {party.symbolUrl ? (
                            <img
                              src={party.symbolUrl}
                              alt={`${party.name} symbol`}
                              referrerPolicy="no-referrer"
                              className="w-12 h-12 rounded-2xl object-contain bg-white border border-slate-200/80 p-1.5 shrink-0"
                            />
                          ) : (
                            <div
                              className="w-12 h-12 rounded-2xl text-white flex items-center justify-center text-sm font-bold shrink-0 shadow-sm"
                              style={{ backgroundColor: party.color }}
                            >
                              {(party.shortCode || party.name).slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <h3 className="font-bold text-sm text-slate-900 truncate">
                              {party.name}
                            </h3>
                            <p className="text-xs text-slate-500 truncate flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                                style={{ backgroundColor: party.color }}
                              />
                              <span>{party.shortCode || 'Party'}</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingParty({ ...party });
                              setIsAddingParty(false);
                            }}
                            className="p-2 rounded-full bg-white/80 hover:bg-white text-slate-600 hover:text-slate-900 cursor-pointer"
                            title="Edit Party"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => askDeleteParty(party)}
                            className="p-2 rounded-full bg-white/80 hover:bg-rose-50 text-slate-500 hover:text-rose-600 cursor-pointer"
                            title="Delete Party"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {party.description && (
                        <p className="relative z-10 text-xs text-slate-600 line-clamp-2">
                          {party.description}
                        </p>
                      )}

                      <div className="relative z-10 pt-3 border-t border-slate-900/5 flex items-center justify-between text-xs">
                        <span className="text-slate-600 font-mono-tabular">
                          {standing?.candidatesCount || 0} candidates
                        </span>
                        <span className="font-semibold text-slate-900 font-mono-tabular">
                          {standing?.votes || 0} votes ({(standing?.pct || 0).toFixed(1)}%)
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}

        {/* ===================================================================== */}
        {/* TAB 3: POSITIONS & CANDIDATES (FULLY EDITABLE & DELETABLE)            */}
        {/* ===================================================================== */}
        {activeTab === 'positions' && (
          <motion.div
            key="tab-positions"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600">
                Add, edit, or delete any election position, candidate, party, and election sign.
              </p>
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  setEditingPosition({
                    id: 'pos_' + Date.now(),
                    order: positions.length + 1,
                    title: '',
                    subtitle: '',
                    description: '',
                    candidates: []
                  });
                  setIsAddingPosition(true);
                }}
                className="h-10 px-4 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>Add Position</span>
              </motion.button>
            </div>

            {positions.length === 0 ? (
              <div className="glass-panel rounded-[2rem] p-10 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-slate-900/5 flex items-center justify-center mx-auto text-slate-600">
                  <Layers className="w-5 h-5" />
                </div>
                <p className="text-sm font-semibold text-slate-900">No positions created yet</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Default positions have been removed. Click &ldquo;Add Position&rdquo; to create your first election position and add candidates.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {positions.map((position) => (
                  <div
                    key={position.id}
                    className="glass-panel rounded-[1.75rem] p-5 sm:p-6 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-900/5 pb-3.5">
                      <div className="min-w-0">
                        <h3 className="font-bold text-base text-slate-900 truncate">
                          {position.title}
                        </h3>
                        {(position.subtitle || position.description) && (
                          <p className="text-xs text-slate-500 mt-0.5">
                            {position.description || position.subtitle}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPosition({ ...position });
                            setIsAddingPosition(false);
                          }}
                          className="h-8 px-3 rounded-full text-xs font-medium text-slate-700 bg-white/80 hover:bg-white border border-slate-200/80 flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => askDeletePosition(position)}
                          className="h-8 px-3 rounded-full text-xs font-medium text-rose-600 bg-white/80 hover:bg-rose-50 border border-slate-200/80 flex items-center gap-1 cursor-pointer"
                          title="Delete Position"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {(position.candidates || []).map((candidate) => {
                        const party = candidate.partyId ? partyById.get(candidate.partyId) : undefined;
                        const partyLabel = candidate.partyName || party?.name || '';
                        const partyColor = party?.color || '#0f172a';
                        const signSrc = candidate.signUrl || party?.symbolUrl || '';

                        return (
                          <div
                            key={candidate.id}
                            className="glass-tile liquid-touch rounded-2xl p-4 flex flex-col justify-between gap-3"
                          >
                            <div className="relative z-10 flex items-start justify-between gap-2.5">
                              <div className="flex items-center gap-3 min-w-0">
                                {candidate.avatarUrl ? (
                                  <img
                                    src={candidate.avatarUrl}
                                    alt={candidate.name}
                                    referrerPolicy="no-referrer"
                                    className="w-11 h-11 rounded-2xl object-cover border border-white shrink-0"
                                  />
                                ) : (
                                  <div
                                    className="w-11 h-11 rounded-2xl text-white flex items-center justify-center text-xs font-bold shrink-0"
                                    style={{ backgroundColor: partyColor }}
                                  >
                                    {candidate.name.slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <h4 className="font-bold text-sm text-slate-900 truncate">
                                    {candidate.name}
                                  </h4>
                                  <p className="text-xs text-slate-500 truncate">
                                    {partyLabel && (
                                      <span className="font-semibold" style={{ color: partyColor }}>
                                        {partyLabel}
                                      </span>
                                    )}
                                    {partyLabel && candidate.department && (
                                      <span className="mx-1.5 text-slate-400">·</span>
                                    )}
                                    <span>{candidate.department}</span>
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingCandidateData({
                                      positionId: position.id,
                                      positionTitle: position.title,
                                      candidate: { ...candidate, agenda: [...(candidate.agenda || [])] },
                                      isNew: false
                                    })
                                  }
                                  className="px-2.5 py-1 rounded-full text-xs font-medium text-slate-700 bg-white/85 hover:bg-white border border-slate-200/80 cursor-pointer"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => askDeleteCandidate(position.id, candidate)}
                                  className="p-1.5 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="Delete Candidate"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {signSrc && (
                              <div className="relative z-10 flex items-center gap-2.5 pt-2 border-t border-slate-900/5">
                                <img
                                  src={signSrc}
                                  alt={`${candidate.name} sign`}
                                  referrerPolicy="no-referrer"
                                  className="w-9 h-9 rounded-xl object-contain bg-white border border-slate-200/80 p-1 shrink-0"
                                />
                                <span className="text-[11px] text-slate-600">
                                  Election sign attached
                                </span>
                              </div>
                            )}

                            {candidate.tagline && (
                              <p className="relative z-10 text-xs text-slate-600 italic line-clamp-2">
                                “{candidate.tagline}”
                              </p>
                            )}
                          </div>
                        );
                      })}

                      {/* Add Candidate Card */}
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() => {
                          setEditingCandidateData({
                            positionId: position.id,
                            positionTitle: position.title,
                            candidate: {
                              id: 'cand_' + Date.now(),
                              name: '',
                              department: '',
                              tagline: '',
                              bio: '',
                              avatarUrl: '',
                              partyId: '',
                              partyName: '',
                              signUrl: '',
                              agenda: []
                            },
                            isNew: true
                          });
                        }}
                        className="min-h-[112px] rounded-2xl border-2 border-dashed border-slate-300/80 hover:border-slate-900 bg-white/35 hover:bg-white/65 text-slate-700 hover:text-slate-900 flex items-center justify-center gap-2 text-xs font-semibold transition-all cursor-pointer p-4"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add Candidate</span>
                      </motion.button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {/* ===================================================================== */}
        {/* TAB 4: ALL BALLOTS                                                    */}
        {/* ===================================================================== */}
        {activeTab === 'ballots' && (
          <motion.div
            key="tab-ballots"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4"
          >
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search name, Ad No, or code..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full h-10 glass-input rounded-full pl-10 pr-4 text-xs text-slate-900 placeholder-slate-400 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="h-10 px-4 rounded-full glass-tile text-xs font-medium text-slate-700 hover:bg-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPDF}
                  className="h-10 px-4 rounded-full bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Result PDF</span>
                </button>
              </div>
            </div>

            <div className="glass-panel rounded-[1.75rem] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[640px]">
                  <thead className="bg-slate-900/[0.03] text-slate-600 border-b border-slate-900/5 text-[11px]">
                    <tr>
                      <th className="py-3 px-4 font-semibold">#</th>
                      <th className="py-3 px-4 font-semibold">Voter Name</th>
                      <th className="py-3 px-4 font-semibold">Ad No</th>
                      {positions.map((p) => (
                        <th key={p.id} className="py-3 px-4 font-semibold whitespace-nowrap">
                          {p.title}
                        </th>
                      ))}
                      <th className="py-3 px-4 font-semibold">Receipt</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900/5">
                    {filteredVotes.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5 + positions.length}
                          className="text-center py-10 text-slate-500 text-xs"
                        >
                          No ballots recorded yet.
                        </td>
                      </tr>
                    ) : (
                      filteredVotes.map((v, idx) => (
                        <tr key={v.id || idx} className="hover:bg-white/50 transition-colors">
                          <td className="py-3 px-4 text-slate-400 font-mono-tabular">{idx + 1}</td>
                          <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                            {v.voterName || 'Anonymous'}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-slate-700 whitespace-nowrap">
                            {v.adNo || v.voterId || 'N/A'}
                          </td>
                          {positions.map((p) => {
                            const chosen = v.selections?.[p.id];
                            return (
                              <td key={p.id} className="py-3 px-4 text-slate-700 whitespace-nowrap">
                                {chosen?.candidateName ? (
                                  <span>
                                    {chosen.candidateName}
                                    {chosen.partyName && (
                                      <span className="text-slate-400 ml-1">({chosen.partyName})</span>
                                    )}
                                  </span>
                                ) : (
                                  '—'
                                )}
                              </td>
                            );
                          })}
                          <td className="py-3 px-4 font-mono-tabular text-slate-500 text-[11px] whitespace-nowrap">
                            {v.verificationHash}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setEditingBallot({ ...v })}
                              className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 hover:bg-white cursor-pointer mr-1"
                              title="Edit Voter"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {v.id && (
                              <button
                                type="button"
                                onClick={() => askDeleteBallot(v)}
                                className="p-1.5 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Delete Ballot"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </motion.div>
        )}

        {/* ===================================================================== */}
        {/* TAB 5: SETTINGS & BRANDING                                            */}
        {/* ===================================================================== */}
        {activeTab === 'branding' && (
          <motion.div
            key="tab-settings"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4"
          >
            <form
              onSubmit={handleSaveConfigSubmit}
              className="glass-panel rounded-[2rem] p-5 sm:p-7 space-y-5"
            >
              <div className="border-b border-slate-900/5 pb-3">
                <h2 className="text-base font-bold text-slate-900">
                  Election Name & Security Settings
                </h2>
                <p className="text-xs text-slate-600">
                  Changes save directly to Firebase and update the live portal immediately.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Website Name
                  </label>
                  <input
                    type="text"
                    required
                    value={editingConfig.appName}
                    onChange={(e) => setEditingConfig({ ...editingConfig, appName: e.target.value })}
                    placeholder="e.g. HUDA Election 2027"
                    className="w-full h-11 glass-input rounded-2xl px-4 text-sm text-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Election Title
                  </label>
                  <input
                    type="text"
                    required
                    value={editingConfig.electionTitle}
                    onChange={(e) =>
                      setEditingConfig({ ...editingConfig, electionTitle: e.target.value })
                    }
                    placeholder="e.g. HUDA Election 2027"
                    className="w-full h-11 glass-input rounded-2xl px-4 text-sm text-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Organization Name
                  </label>
                  <input
                    type="text"
                    value={editingConfig.organizationName}
                    onChange={(e) =>
                      setEditingConfig({ ...editingConfig, organizationName: e.target.value })
                    }
                    placeholder="e.g. HUDA Student Union"
                    className="w-full h-11 glass-input rounded-2xl px-4 text-sm text-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Academic Year
                  </label>
                  <input
                    type="text"
                    value={editingConfig.academicYear}
                    onChange={(e) =>
                      setEditingConfig({ ...editingConfig, academicYear: e.target.value })
                    }
                    placeholder="e.g. 2027-2028"
                    className="w-full h-11 glass-input rounded-2xl px-4 text-sm font-mono-tabular text-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Announcement Message (Optional)
                </label>
                <input
                  type="text"
                  value={editingConfig.announcement || ''}
                  onChange={(e) =>
                    setEditingConfig({ ...editingConfig, announcement: e.target.value })
                  }
                  placeholder="Optional notice displayed above the ballot"
                  className="w-full h-11 glass-input rounded-2xl px-4 text-sm text-slate-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Admin Username
                  </label>
                  <input
                    type="text"
                    required
                    value={editingConfig.adminUsername ?? ''}
                    onChange={(e) =>
                      setEditingConfig({ ...editingConfig, adminUsername: e.target.value })
                    }
                    placeholder="Enter admin username"
                    className="w-full h-11 glass-input rounded-2xl px-4 text-xs font-mono-tabular text-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Admin Password
                  </label>
                  <input
                    type="password"
                    required
                    value={editingConfig.adminPassword ?? ''}
                    onChange={(e) =>
                      setEditingConfig({ ...editingConfig, adminPassword: e.target.value })
                    }
                    placeholder="Enter admin password"
                    className="w-full h-11 glass-input rounded-2xl px-4 text-xs font-mono-tabular text-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Next-Voter Return PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    required
                    value={editingConfig.boothPin ?? ''}
                    onChange={(e) =>
                      setEditingConfig({
                        ...editingConfig,
                        boothPin: e.target.value.replace(/\D/g, '').slice(0, 4)
                      })
                    }
                    placeholder="4-digit PIN"
                    className="w-full h-11 glass-input rounded-2xl px-4 text-xs font-mono-tabular text-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end border-t border-slate-900/5">
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.97 }}
                  disabled={isSavingConfig}
                  className="h-11 px-6 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer shadow-md"
                >
                  {isSavingConfig ? (
                    <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>Save Settings</span>
                </motion.button>
              </div>
            </form>

            {/* Status & Danger Zone */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="glass-panel rounded-[1.75rem] p-5 sm:p-6 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Election Status</h3>
                <p className="text-xs text-slate-600">
                  Open, pause, or close voting in real time.
                </p>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {(['active', 'paused', 'closed'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => handleStatusChange(st)}
                      className={`h-10 text-xs font-semibold rounded-full capitalize transition-colors cursor-pointer ${
                        config.status === st
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'bg-white/70 hover:bg-white text-slate-700 border border-slate-200/80'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div className="glass-panel rounded-[1.75rem] p-5 sm:p-6 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Reset All Votes</h3>
                <p className="text-xs text-slate-600">
                  Permanently delete all {votes.length} recorded ballots to start a new count.
                </p>
                {!showResetConfirm ? (
                  <button
                    type="button"
                    onClick={() => setShowResetConfirm(true)}
                    className="w-full h-10 rounded-full bg-white/80 hover:bg-rose-50 border border-slate-200/80 text-xs font-semibold text-rose-600 transition-colors cursor-pointer"
                  >
                    Reset Votes ({votes.length})
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={isResetting}
                      onClick={handleResetVotes}
                      className="flex-1 h-10 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      {isResetting ? 'Clearing...' : 'Confirm Reset'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowResetConfirm(false)}
                      className="h-10 px-4 rounded-full bg-white text-slate-700 text-xs font-medium cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ===================================================================== */}
      {/* MODAL: ADD / EDIT PARTY                                               */}
      {/* ===================================================================== */}
      <AnimatePresence>
        {editingParty && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/25 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="glass-panel rounded-[2rem] max-w-md w-full p-6 space-y-5 max-h-[90dvh] overflow-y-auto bg-white/88"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-900/5">
                <h3 className="text-base font-bold text-slate-900">
                  {isAddingParty ? 'Add Party' : 'Edit Party'}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingParty(null)}
                  className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSavePartySubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Party Name
                    </label>
                    <input
                      type="text"
                      required
                      value={editingParty.name}
                      onChange={(e) => setEditingParty({ ...editingParty, name: e.target.value })}
                      placeholder="e.g. Unity Front"
                      className="w-full h-11 glass-input rounded-2xl px-3.5 text-sm text-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Short Code
                    </label>
                    <input
                      type="text"
                      maxLength={8}
                      value={editingParty.shortCode || ''}
                      onChange={(e) =>
                        setEditingParty({ ...editingParty, shortCode: e.target.value })
                      }
                      placeholder="e.g. UF"
                      className="w-full h-11 glass-input rounded-2xl px-3.5 text-sm font-mono-tabular text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Party Graph Color Picker */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Party Color (used in graphs)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {DEFAULT_PARTY_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setEditingParty({ ...editingParty, color: hex })}
                        className={`w-8 h-8 rounded-full transition-transform cursor-pointer ${
                          editingParty.color === hex
                            ? 'ring-2 ring-offset-2 ring-slate-900 scale-110'
                            : 'hover:scale-105'
                        }`}
                        style={{ backgroundColor: hex }}
                        aria-label={`Select color ${hex}`}
                      />
                    ))}
                    <input
                      type="color"
                      value={editingParty.color}
                      onChange={(e) => setEditingParty({ ...editingParty, color: e.target.value })}
                      className="w-8 h-8 rounded-full border border-slate-200 cursor-pointer overflow-hidden bg-transparent"
                      aria-label="Custom party color"
                    />
                  </div>
                </div>

                {/* Party Symbol / Sign Image Upload or URL */}
                <ImageField
                  label="Party Symbol / Sign Image"
                  value={editingParty.symbolUrl || ''}
                  onChange={(url) => setEditingParty({ ...editingParty, symbolUrl: url })}
                  aspect="contain"
                  helperText="Upload PNG/JPG/SVG or paste a link. Used on candidate cards."
                />

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Description (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={editingParty.description || ''}
                    onChange={(e) =>
                      setEditingParty({ ...editingParty, description: e.target.value })
                    }
                    placeholder="Short motto or overview"
                    className="w-full glass-input rounded-2xl p-3.5 text-xs text-slate-900 focus:outline-none resize-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingParty(null)}
                    className="h-10 px-4 rounded-full text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingParty}
                    className="h-10 px-5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer shadow-sm"
                  >
                    {isSavingParty ? 'Saving...' : 'Save Party'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ===================================================================== */}
      {/* MODAL: ADD / EDIT POSITION                                            */}
      {/* ===================================================================== */}
      <AnimatePresence>
        {editingPosition && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/25 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="glass-panel rounded-[2rem] max-w-md w-full p-6 space-y-5 bg-white/88"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-900/5">
                <h3 className="text-base font-bold text-slate-900">
                  {isAddingPosition ? 'Add Position' : 'Edit Position'}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingPosition(null)}
                  className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSavePositionSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Position Title
                  </label>
                  <input
                    type="text"
                    required
                    value={editingPosition.title}
                    onChange={(e) =>
                      setEditingPosition({ ...editingPosition, title: e.target.value })
                    }
                    placeholder="e.g. President"
                    className="w-full h-11 glass-input rounded-2xl px-3.5 text-sm text-slate-900 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Subtitle (Optional)
                    </label>
                    <input
                      type="text"
                      value={editingPosition.subtitle}
                      onChange={(e) =>
                        setEditingPosition({ ...editingPosition, subtitle: e.target.value })
                      }
                      placeholder="Short role subtitle"
                      className="w-full h-11 glass-input rounded-2xl px-3.5 text-xs text-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Order
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={editingPosition.order}
                      onChange={(e) =>
                        setEditingPosition({
                          ...editingPosition,
                          order: Math.max(1, Number(e.target.value) || 1)
                        })
                      }
                      className="w-full h-11 glass-input rounded-2xl px-3.5 text-sm font-mono-tabular text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Description (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={editingPosition.description}
                    onChange={(e) =>
                      setEditingPosition({ ...editingPosition, description: e.target.value })
                    }
                    placeholder="Brief description of this position"
                    className="w-full glass-input rounded-2xl p-3.5 text-xs text-slate-900 focus:outline-none resize-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingPosition(null)}
                    className="h-10 px-4 rounded-full text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingPosition}
                    className="h-10 px-5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer shadow-sm"
                  >
                    {isSavingPosition ? 'Saving...' : 'Save Position'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ===================================================================== */}
      {/* MODAL: ADD / EDIT CANDIDATE (PARTY + ELECTION SIGN IMAGE + PHOTO)     */}
      {/* ===================================================================== */}
      <AnimatePresence>
        {editingCandidateData && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/25 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="glass-panel rounded-[2rem] max-w-lg w-full p-6 space-y-5 max-h-[92dvh] overflow-y-auto bg-white/90"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-900/5">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editingCandidateData.isNew ? 'Add Candidate' : 'Edit Candidate'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {editingCandidateData.positionTitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingCandidateData(null)}
                  className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveCandidateSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Candidate Name
                    </label>
                    <input
                      type="text"
                      required
                      value={editingCandidateData.candidate.name}
                      onChange={(e) =>
                        setEditingCandidateData({
                          ...editingCandidateData,
                          candidate: { ...editingCandidateData.candidate, name: e.target.value }
                        })
                      }
                      placeholder="Full name"
                      className="w-full h-11 glass-input rounded-2xl px-3.5 text-sm text-slate-900 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Class / Department
                    </label>
                    <input
                      type="text"
                      value={editingCandidateData.candidate.department}
                      onChange={(e) =>
                        setEditingCandidateData({
                          ...editingCandidateData,
                          candidate: {
                            ...editingCandidateData.candidate,
                            department: e.target.value
                          }
                        })
                      }
                      placeholder="e.g. BA Economics, Year 3"
                      className="w-full h-11 glass-input rounded-2xl px-3.5 text-xs text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Party Selection & Custom Party Name */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Select Party
                    </label>
                    <select
                      value={editingCandidateData.candidate.partyId || ''}
                      onChange={(e) => {
                        const selectedId = e.target.value;
                        const found = parties.find((p) => p.id === selectedId);
                        setEditingCandidateData({
                          ...editingCandidateData,
                          candidate: {
                            ...editingCandidateData.candidate,
                            partyId: selectedId,
                            partyName: found ? found.name : editingCandidateData.candidate.partyName || '',
                            signUrl:
                              editingCandidateData.candidate.signUrl ||
                              (found?.symbolUrl ? found.symbolUrl : '')
                          }
                        });
                      }}
                      className="w-full h-11 glass-input rounded-2xl px-3.5 text-xs text-slate-900 focus:outline-none cursor-pointer"
                    >
                      <option value="">Independent / Custom</option>
                      {parties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Party Name
                    </label>
                    <input
                      type="text"
                      value={editingCandidateData.candidate.partyName || ''}
                      onChange={(e) =>
                        setEditingCandidateData({
                          ...editingCandidateData,
                          candidate: {
                            ...editingCandidateData.candidate,
                            partyName: e.target.value
                          }
                        })
                      }
                      placeholder="e.g. Unity Front"
                      className="w-full h-11 glass-input rounded-2xl px-3.5 text-xs text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Candidate Sign / Symbol Image Upload or URL */}
                <div className="pt-2 border-t border-slate-900/5 space-y-4">
                  <ImageField
                    label="Candidate Sign / Symbol Image"
                    value={editingCandidateData.candidate.signUrl || ''}
                    onChange={(url) =>
                      setEditingCandidateData({
                        ...editingCandidateData,
                        candidate: { ...editingCandidateData.candidate, signUrl: url }
                      })
                    }
                    aspect="contain"
                    helperText="Upload the election symbol image (PNG/JPG/SVG) or paste an image link."
                  />

                  <ImageField
                    label="Candidate Photo"
                    value={editingCandidateData.candidate.avatarUrl || ''}
                    onChange={(url) =>
                      setEditingCandidateData({
                        ...editingCandidateData,
                        candidate: { ...editingCandidateData.candidate, avatarUrl: url }
                      })
                    }
                    aspect="cover"
                    helperText="Optional portrait photo. Initials appear if left empty."
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Tagline / Slogan (Optional)
                  </label>
                  <input
                    type="text"
                    value={editingCandidateData.candidate.tagline}
                    onChange={(e) =>
                      setEditingCandidateData({
                        ...editingCandidateData,
                        candidate: { ...editingCandidateData.candidate, tagline: e.target.value }
                      })
                    }
                    placeholder="Short campaign slogan"
                    className="w-full h-10 glass-input rounded-2xl px-3.5 text-xs text-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Bio (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={editingCandidateData.candidate.bio}
                    onChange={(e) =>
                      setEditingCandidateData({
                        ...editingCandidateData,
                        candidate: { ...editingCandidateData.candidate, bio: e.target.value }
                      })
                    }
                    placeholder="Short candidate bio"
                    className="w-full glass-input rounded-2xl p-3.5 text-xs text-slate-900 focus:outline-none resize-none"
                  />
                </div>

                {/* Agenda items */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">
                      Agenda Points (Optional)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingCandidateData({
                          ...editingCandidateData,
                          candidate: {
                            ...editingCandidateData.candidate,
                            agenda: [...(editingCandidateData.candidate.agenda || []), '']
                          }
                        })
                      }
                      className="text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                    >
                      + Add item
                    </button>
                  </div>
                  {(editingCandidateData.candidate.agenda || []).map((item, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={item}
                        onChange={(e) => {
                          const updated = [...editingCandidateData.candidate.agenda];
                          updated[idx] = e.target.value;
                          setEditingCandidateData({
                            ...editingCandidateData,
                            candidate: { ...editingCandidateData.candidate, agenda: updated }
                          });
                        }}
                        placeholder={`Point ${idx + 1}`}
                        className="flex-1 h-9 glass-input rounded-full px-3.5 text-xs text-slate-900 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const updated = editingCandidateData.candidate.agenda.filter(
                            (_, i) => i !== idx
                          );
                          setEditingCandidateData({
                            ...editingCandidateData,
                            candidate: { ...editingCandidateData.candidate, agenda: updated }
                          });
                        }}
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-900/5">
                  <button
                    type="button"
                    onClick={() => setEditingCandidateData(null)}
                    className="h-10 px-4 rounded-full text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingCandidate}
                    className="h-10 px-5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer shadow-sm"
                  >
                    {isSavingCandidate ? 'Saving...' : 'Save Candidate'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ===================================================================== */}
      {/* MODAL: EDIT BALLOT                                                    */}
      {/* ===================================================================== */}
      <AnimatePresence>
        {editingBallot && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/25 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="glass-panel rounded-[2rem] max-w-sm w-full p-6 space-y-4 bg-white/90"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-900/5">
                <h3 className="text-base font-bold text-slate-900">Edit Voter Info</h3>
                <button
                  type="button"
                  onClick={() => setEditingBallot(null)}
                  className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveBallotSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={editingBallot.voterName}
                    onChange={(e) =>
                      setEditingBallot({ ...editingBallot, voterName: e.target.value })
                    }
                    className="w-full h-11 glass-input rounded-2xl px-3.5 text-sm text-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Admission Number
                  </label>
                  <input
                    type="text"
                    required
                    value={editingBallot.adNo}
                    onChange={(e) =>
                      setEditingBallot({ ...editingBallot, adNo: e.target.value })
                    }
                    className="w-full h-11 glass-input rounded-2xl px-3.5 text-sm font-mono-tabular text-slate-900 focus:outline-none"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingBallot(null)}
                    className="h-10 px-4 rounded-full text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingBallot}
                    className="h-10 px-5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    {isSavingBallot ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ===================================================================== */}
      {/* MODAL: IN-APP CONFIRM DIALOG (No window.confirm)                      */}
      {/* ===================================================================== */}
      <AnimatePresence>
        {confirmDialog && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/25 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="glass-panel rounded-[2rem] max-w-sm w-full p-6 space-y-4 bg-white/92"
            >
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900">{confirmDialog.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{confirmDialog.message}</p>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isConfirmBusy}
                  onClick={() => setConfirmDialog(null)}
                  className="h-10 px-4 rounded-full text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isConfirmBusy}
                  onClick={runConfirmAction}
                  className="h-10 px-5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer shadow-sm"
                >
                  {isConfirmBusy ? 'Working...' : confirmDialog.confirmLabel}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
