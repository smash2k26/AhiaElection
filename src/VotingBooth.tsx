import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Position, Party, Candidate, VoteSelection, ElectionConfig } from './types';
import {
  Check,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  User,
  Hash,
  AlertCircle,
  Lock,
  ShieldCheck,
  X
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { motion, AnimatePresence } from 'motion/react';
import {
  unlockVoteSound,
  playVoteSuccessSound,
  playUnlockSound,
  playErrorSound
} from './soundEffects';

const LOCKED_BALLOT_STORAGE_KEY = 'huda_election_2027_locked_receipt';

interface CompletedReceipt {
  voterName: string;
  adNo: string;
  receiptHash: string;
}

interface VotingBoothProps {
  positions: Position[];
  parties: Party[];
  config: ElectionConfig;
  onVoteCast: (
    voterName: string,
    adNo: string,
    selections: { [positionId: string]: VoteSelection }
  ) => Promise<{ success: boolean; hash: string }>;
  onGoToAdmin: () => void;
  onLockChange?: (locked: boolean) => void;
  pinFocusTrigger?: number;
}

const CandidateAvatar: React.FC<{ src: string; name: string; size?: string }> = ({
  src,
  name,
  size = 'w-14 h-14'
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  if (!src || imgFailed) {
    return (
      <div
        className={`${size} rounded-2xl bg-slate-900 text-white flex items-center justify-center text-sm font-semibold tracking-tight shrink-0 shadow-sm`}
      >
        {initials || '?'}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${size} rounded-2xl object-cover bg-slate-100 shrink-0 shadow-sm border border-white/80`}
    />
  );
};

const SignBadge: React.FC<{ src?: string; label: string }> = ({ src, label }) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;

  return (
    <div className="w-14 h-14 rounded-2xl bg-white/90 border border-slate-200/80 shadow-xs p-1.5 flex items-center justify-center shrink-0">
      <img
        src={src}
        alt={`${label} election sign`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain rounded-xl"
      />
    </div>
  );
};

export const VotingBooth: React.FC<VotingBoothProps> = ({
  positions,
  parties,
  config,
  onVoteCast,
  onGoToAdmin,
  onLockChange,
  pinFocusTrigger = 0
}) => {
  const [completedBallot, setCompletedBallot] = useState<CompletedReceipt | null>(() => {
    try {
      const saved = sessionStorage.getItem(LOCKED_BALLOT_STORAGE_KEY);
      if (saved) return JSON.parse(saved) as CompletedReceipt;
    } catch {
      // Ignore storage errors
    }
    return null;
  });

  const totalPositions = positions.length;
  const confirmationStep = totalPositions + 1;
  const [currentStep, setCurrentStep] = useState<number>(() =>
    completedBallot ? confirmationStep : 0
  );

  useEffect(() => {
    if (completedBallot) {
      setCurrentStep(positions.length + 1);
      onLockChange?.(true);
    } else {
      onLockChange?.(false);
    }
  }, [completedBallot, positions.length, onLockChange]);

  const partyById = useMemo(() => {
    const map = new Map<string, Party>();
    parties.forEach((p) => map.set(p.id, p));
    return map;
  }, [parties]);

  const [voterName, setVoterName] = useState('');
  const [adNo, setAdNo] = useState('');
  const [selections, setSelections] = useState<{ [positionId: string]: Candidate }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  useEffect(() => {
    if (!showConfirmModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        setShowConfirmModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showConfirmModal, isSubmitting]);

  // Admin 4-digit PIN gate on Confirmation screen
  const expectedBoothPin = (config.boothPin || '2027').trim();
  const [showPinGate, setShowPinGate] = useState(false);
  const [pinDigits, setPinDigits] = useState<string[]>(['', '', '', '']);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinShakeKey, setPinShakeKey] = useState(0);
  const pinRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (pinFocusTrigger > 0 && completedBallot) {
      setShowPinGate(true);
      setTimeout(() => {
        pinRefs.current[0]?.focus();
      }, 60);
    }
  }, [pinFocusTrigger, completedBallot]);

  const activePosition =
    currentStep >= 1 && currentStep <= totalPositions ? positions[currentStep - 1] : undefined;

  const isConfirmationStep = Boolean(completedBallot) && currentStep === confirmationStep;

  const resetToFreshVoter = () => {
    try {
      sessionStorage.removeItem(LOCKED_BALLOT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setVoterName('');
    setAdNo('');
    setSelections({});
    setCompletedBallot(null);
    setErrorMessage(null);
    setShowPinGate(false);
    setPinDigits(['', '', '', '']);
    setPinError(null);
    setCurrentStep(0);
    onLockChange?.(false);
  };

  const handleProceedFromInfo = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (config.status !== 'active') {
      setErrorMessage(`Voting is currently ${config.status}. Submissions are closed.`);
      return;
    }

    if (!voterName.trim()) {
      setErrorMessage('Please enter your full name.');
      return;
    }

    if (!adNo.trim()) {
      setErrorMessage('Please enter your admission number.');
      return;
    }

    if (totalPositions === 0) {
      setErrorMessage('No positions have been added yet. Please ask an admin to configure the election.');
      return;
    }

    setCurrentStep(1);
  };

  const handleSelectCandidate = (positionId: string, candidate: Candidate) => {
    setErrorMessage(null);
    setSelections((prev) => ({
      ...prev,
      [positionId]: candidate
    }));
  };

  const handleNextPosition = () => {
    setErrorMessage(null);
    if (!activePosition) return;
    if (!selections[activePosition.id]) {
      setErrorMessage(`Please select a candidate for ${activePosition.title}.`);
      return;
    }
    if (currentStep < totalPositions) {
      setCurrentStep(currentStep + 1);
    }
  };

  const handleOpenConfirmModal = () => {
    setErrorMessage(null);

    if (config.status !== 'active') {
      setErrorMessage(`Voting is currently ${config.status}. Submissions are closed.`);
      return;
    }

    if (!activePosition || !selections[activePosition.id]) {
      setErrorMessage(`Please select a candidate for ${activePosition?.title || 'this position'}.`);
      return;
    }

    const missingIndex = positions.findIndex((pos) => !selections[pos.id]);
    if (missingIndex !== -1) {
      setCurrentStep(missingIndex + 1);
      setErrorMessage(`Please select a candidate for ${positions[missingIndex].title}.`);
      return;
    }

    setShowConfirmModal(true);
  };

  const handleSubmitVote = async () => {
    setErrorMessage(null);

    const missingIndex = positions.findIndex((pos) => !selections[pos.id]);
    if (missingIndex !== -1) {
      setShowConfirmModal(false);
      setCurrentStep(missingIndex + 1);
      setErrorMessage(`Please select a candidate for ${positions[missingIndex].title}.`);
      return;
    }

    const formattedSelections: { [positionId: string]: VoteSelection } = {};
    Object.entries(selections).forEach(([posId, candidate]) => {
      const resolvedParty = candidate.partyId ? partyById.get(candidate.partyId) : undefined;
      formattedSelections[posId] = {
        candidateId: candidate.id,
        candidateName: candidate.name,
        partyId: candidate.partyId || resolvedParty?.id || '',
        partyName: candidate.partyName || resolvedParty?.name || ''
      };
    });

    try {
      // Unlock Web Audio synchronously inside the click gesture for reliable loud 2.1s playback
      unlockVoteSound();
      setIsSubmitting(true);
      const result = await onVoteCast(voterName.trim(), adNo.trim(), formattedSelections);

      if (result.success) {
        const receipt: CompletedReceipt = {
          voterName: voterName.trim(),
          adNo: adNo.trim(),
          receiptHash: result.hash
        };

        try {
          sessionStorage.setItem(LOCKED_BALLOT_STORAGE_KEY, JSON.stringify(receipt));
        } catch {
          // Ignore storage errors
        }

        // Clear raw selections so no candidate choice is exposed on confirmation
        setShowConfirmModal(false);
        setSelections({});
        setCompletedBallot(receipt);
        setShowPinGate(false);
        setPinDigits(['', '', '', '']);
        setPinError(null);
        setCurrentStep(confirmationStep);
        onLockChange?.(true);

        // Loud 2.1-second confirmation chime
        playVoteSuccessSound();

        try {
          confetti({
            particleCount: 75,
            spread: 68,
            origin: { y: 0.55 },
            colors: ['#059669', '#10b981', '#0f172a', '#3b82f6']
          });
        } catch {
          // Ignore confetti errors
        }
      }
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.message || 'Could not save your vote. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const verifyPin = (enteredPin: string) => {
    if (enteredPin === expectedBoothPin) {
      playUnlockSound();
      resetToFreshVoter();
    } else {
      playErrorSound();
      setPinError('Incorrect password. Please ask an admin to unlock the voting booth.');
      setPinShakeKey((prev) => prev + 1);
      setPinDigits(['', '', '', '']);
      setTimeout(() => {
        pinRefs.current[0]?.focus();
      }, 40);
    }
  };

  const handlePinDigitChange = (index: number, rawValue: string) => {
    const cleaned = rawValue.replace(/\D/g, '');
    setPinError(null);

    if (!cleaned) {
      const next = [...pinDigits];
      next[index] = '';
      setPinDigits(next);
      return;
    }

    if (cleaned.length > 1) {
      const next = cleaned.slice(0, 4).split('');
      while (next.length < 4) next.push('');
      setPinDigits(next);
      if (cleaned.length >= 4) {
        verifyPin(next.join(''));
      } else {
        pinRefs.current[cleaned.length]?.focus();
      }
      return;
    }

    const next = [...pinDigits];
    next[index] = cleaned;
    setPinDigits(next);

    if (index < 3) {
      pinRefs.current[index + 1]?.focus();
    } else if (next.every((d) => d.length === 1)) {
      verifyPin(next.join(''));
    }
  };

  const handlePinKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !pinDigits[index] && index > 0) {
      const next = [...pinDigits];
      next[index - 1] = '';
      setPinDigits(next);
      pinRefs.current[index - 1]?.focus();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const entered = pinDigits.join('');
      if (entered.length === 4) {
        verifyPin(entered);
      } else {
        setPinError('Please enter all 4 digits.');
      }
    }
  };

  const handleOpenPinGate = () => {
    unlockVoteSound();
    setShowPinGate(true);
    setPinError(null);
    setPinDigits(['', '', '', '']);
    setTimeout(() => {
      pinRefs.current[0]?.focus();
    }, 60);
  };

  const handlePinSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const entered = pinDigits.join('');
    if (entered.length < 4) {
      setPinError('Please enter all 4 digits.');
      return;
    }
    verifyPin(entered);
  };

  const stepLabels = [
    'Voter Info',
    ...positions.map((pos, idx) => pos.title.split(' ')[0] || `Pos ${idx + 1}`),
    'Done'
  ];

  const totalStepsCount = stepLabels.length;
  const activeStepDisplay = Math.min(currentStep + 1, totalStepsCount);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header & Liquid Progress Bar */}
      <div className="glass-panel rounded-[2rem] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 truncate">
              {config.electionTitle || 'HUDA Election 2027'}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 mt-1">
              <span>{config.organizationName || 'HUDA Student Union'}</span>
              {config.academicYear && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{config.academicYear}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="capitalize">
                {config.status === 'active' ? 'Voting Open' : `Voting ${config.status}`}
              </span>
            </div>
          </div>

          <span className="text-xs font-semibold text-slate-600 font-mono-tabular whitespace-nowrap shrink-0">
            Step {activeStepDisplay} of {totalStepsCount}
          </span>
        </div>

        {config.announcement && !isConfirmationStep && (
          <p className="text-xs text-slate-700 py-2.5 px-4 rounded-2xl bg-white/60 border border-white/80">
            {config.announcement}
          </p>
        )}

        {/* Smooth Rounded Progress Segments */}
        <div className="space-y-2">
          <div
            className="grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${Math.max(1, totalStepsCount)}, minmax(0, 1fr))` }}
          >
            {stepLabels.map((_, idx) => (
              <div
                key={idx}
                className="h-2 rounded-full bg-slate-900/10 overflow-hidden"
              >
                <motion.div
                  initial={false}
                  animate={{
                    scaleX: currentStep >= idx ? 1 : 0,
                    backgroundColor:
                      currentStep > idx
                        ? '#059669'
                        : currentStep === idx
                        ? '#0f172a'
                        : 'transparent'
                  }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  style={{ originX: 0 }}
                  className="h-full w-full rounded-full"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-between gap-2 text-[11px] text-slate-500 overflow-x-auto no-scrollbar">
            {stepLabels.map((label, idx) => (
              <span
                key={idx}
                className={`whitespace-nowrap ${
                  currentStep === idx
                    ? 'text-slate-900 font-semibold'
                    : currentStep > idx
                    ? 'text-emerald-700 font-medium'
                    : ''
                }`}
              >
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Inline error notice */}
      <AnimatePresence>
        {errorMessage && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            className="p-3.5 rounded-2xl bg-red-50/90 backdrop-blur-md border border-red-200 text-red-900 text-xs flex items-center gap-2.5 shadow-sm"
          >
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ========================================================================= */}
      {/* EMPTY STATE: No Positions Configured Yet                                  */}
      {/* ========================================================================= */}
      {!completedBallot && totalPositions === 0 && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-panel rounded-[2rem] p-8 sm:p-12 text-center space-y-5"
        >
          <div className="w-16 h-16 rounded-3xl bg-slate-900/5 border border-white/80 flex items-center justify-center mx-auto text-slate-600">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-xl font-bold text-slate-900">Ballot Not Configured Yet</h2>
            <p className="text-sm text-slate-600">
              No positions or candidates have been added yet. Open the Admin Dashboard to create parties, positions, and candidates.
            </p>
          </div>
          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            onClick={onGoToAdmin}
            className="h-11 px-6 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors cursor-pointer shadow-md"
          >
            Open Admin Dashboard
          </motion.button>
        </motion.div>
      )}

      {/* ========================================================================= */}
      {/* STEP 0: VOTER IDENTIFICATION                                              */}
      {/* ========================================================================= */}
      <AnimatePresence mode="wait">
        {currentStep === 0 && !completedBallot && totalPositions > 0 && (
          <motion.div
            key="step-info"
            initial={{ opacity: 0, y: 16, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.985 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="glass-panel rounded-[2rem] p-6 sm:p-10"
          >
            <div className="max-w-lg mx-auto space-y-6">
              <div className="space-y-1.5">
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                  Voter Sign-In
                </h2>
                <p className="text-sm text-slate-600">
                  Enter your full name and student admission number to start voting.
                </p>
              </div>

              <form onSubmit={handleProceedFromInfo} className="space-y-4">
                <div>
                  <label
                    htmlFor="voter-full-name"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                    <input
                      id="voter-full-name"
                      type="text"
                      required
                      autoFocus
                      value={voterName}
                      onChange={(e) => {
                        setVoterName(e.target.value);
                        setErrorMessage(null);
                      }}
                      placeholder="Enter your full name"
                      className="w-full h-12 glass-input rounded-2xl pl-11 pr-4 text-sm text-slate-900 placeholder-slate-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="voter-ad-no"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Admission Number
                  </label>
                  <div className="relative">
                    <Hash className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                    <input
                      id="voter-ad-no"
                      type="text"
                      required
                      value={adNo}
                      onChange={(e) => {
                        setAdNo(e.target.value);
                        setErrorMessage(null);
                      }}
                      placeholder="Enter your admission number"
                      className="w-full h-12 glass-input rounded-2xl pl-11 pr-4 text-sm font-mono-tabular text-slate-900 placeholder-slate-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <motion.button
                    type="submit"
                    whileHover={{ scale: 1.015 }}
                    whileTap={{ scale: 0.97 }}
                    className="w-full h-12 px-6 rounded-full bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-md"
                  >
                    <span>Start Voting</span>
                    <ArrowRight className="w-4 h-4" />
                  </motion.button>
                </div>
              </form>
            </div>
          </motion.div>
        )}

        {/* ========================================================================= */}
        {/* STEPS 1..N: POSITION BALLOT SCREENS                                       */}
        {/* ========================================================================= */}
        {activePosition && !completedBallot && (
          <motion.div
            key={`step-pos-${activePosition.id}`}
            initial={{ opacity: 0, y: 16, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.985 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="glass-panel rounded-[2rem] p-5 sm:p-8 space-y-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-5 border-b border-slate-900/5">
              <div className="space-y-1">
                <p className="text-xs font-medium text-slate-500">
                  Position {currentStep} of {totalPositions}
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  {activePosition.title}
                </h2>
                {activePosition.description && (
                  <p className="text-sm text-slate-600 max-w-xl">
                    {activePosition.description}
                  </p>
                )}
              </div>

              <div className="text-xs text-slate-500 sm:text-right shrink-0">
                <span className="font-semibold text-slate-900 block">{voterName}</span>
                <span className="font-mono-tabular text-slate-500">{adNo}</span>
              </div>
            </div>

            {activePosition.candidates.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                No candidates added for this position yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                {activePosition.candidates.map((candidate) => {
                  const isSelected = selections[activePosition.id]?.id === candidate.id;
                  const resolvedParty = candidate.partyId
                    ? partyById.get(candidate.partyId)
                    : undefined;
                  const partyName = candidate.partyName || resolvedParty?.name || '';
                  const partyColor = resolvedParty?.color || '#0f172a';
                  const signToShow = candidate.signUrl || resolvedParty?.symbolUrl || '';

                  return (
                    <motion.button
                      key={candidate.id}
                      type="button"
                      whileTap={{ scale: 0.975 }}
                      onClick={() => handleSelectCandidate(activePosition.id, candidate)}
                      aria-pressed={isSelected}
                      className={`liquid-touch text-left rounded-[1.5rem] p-5 border flex flex-col justify-between gap-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                        isSelected
                          ? 'bg-white/92 border-slate-900 ring-2 ring-slate-900/90 shadow-lg'
                          : 'bg-white/62 border-white/85 hover:bg-white/82 shadow-sm'
                      }`}
                    >
                      <div className="relative z-10 space-y-3.5 w-full">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3.5 min-w-0">
                            <CandidateAvatar src={candidate.avatarUrl} name={candidate.name} />
                            <div className="min-w-0">
                              <h3 className="font-bold text-base text-slate-900 truncate">
                                {candidate.name}
                              </h3>
                              {(partyName || candidate.department) && (
                                <p className="text-xs text-slate-600 truncate mt-0.5">
                                  {partyName && (
                                    <span
                                      className="font-semibold"
                                      style={{ color: partyColor }}
                                    >
                                      {partyName}
                                    </span>
                                  )}
                                  {partyName && candidate.department && (
                                    <span className="mx-1.5 text-slate-400">·</span>
                                  )}
                                  <span>{candidate.department}</span>
                                </p>
                              )}
                            </div>
                          </div>

                          <div
                            className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 transition-all ${
                              isSelected
                                ? 'border-emerald-600 bg-emerald-600 text-white scale-105'
                                : 'border-slate-300 bg-white/80'
                            }`}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>
                        </div>

                        {/* Candidate Election Sign / Symbol */}
                        {signToShow && (
                          <div className="flex items-center gap-3 pt-2 border-t border-slate-900/5">
                            <SignBadge src={signToShow} label={candidate.name} />
                            <div className="min-w-0">
                              <span className="text-[11px] text-slate-500 block">
                                Election Symbol
                              </span>
                              <span className="text-xs font-semibold text-slate-800 block truncate">
                                {partyName || candidate.name}
                              </span>
                            </div>
                          </div>
                        )}

                        {candidate.tagline && (
                          <p className="text-xs font-medium text-slate-700 leading-relaxed">
                            “{candidate.tagline}”
                          </p>
                        )}

                        {candidate.bio && (
                          <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
                            {candidate.bio}
                          </p>
                        )}

                        {candidate.agenda && candidate.agenda.length > 0 && (
                          <ul className="space-y-1 text-xs text-slate-600">
                            {candidate.agenda.slice(0, 2).map((item, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <span className="text-slate-400 select-none">·</span>
                                <span className="line-clamp-1">{item}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div
                        className={`relative z-10 w-full py-2.5 px-4 rounded-full text-xs font-semibold text-center transition-colors ${
                          isSelected
                            ? 'bg-slate-900 text-white shadow-sm'
                            : 'bg-slate-900/[0.06] text-slate-700'
                        }`}
                      >
                        {isSelected ? 'Selected' : 'Choose Candidate'}
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            )}

            {/* Navigation Footer */}
            <div className="pt-4 flex items-center justify-between gap-3 border-t border-slate-900/5">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                disabled={isSubmitting}
                onClick={() => setCurrentStep(currentStep - 1)}
                className="h-11 px-4 rounded-full text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-white/70 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </motion.button>

              {currentStep < totalPositions ? (
                <motion.button
                  type="button"
                  whileHover={{ scale: selections[activePosition.id] ? 1.02 : 1 }}
                  whileTap={{ scale: selections[activePosition.id] ? 0.96 : 1 }}
                  onClick={handleNextPosition}
                  disabled={!selections[activePosition.id]}
                  className={`h-11 px-6 rounded-full text-sm font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    selections[activePosition.id]
                      ? 'bg-slate-900 hover:bg-slate-800 text-white cursor-pointer shadow-md'
                      : 'bg-slate-900/10 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <span>Next Position</span>
                  <ArrowRight className="w-4 h-4" />
                </motion.button>
              ) : (
                <motion.button
                  type="button"
                  whileHover={{ scale: selections[activePosition.id] && !isSubmitting ? 1.02 : 1 }}
                  whileTap={{ scale: selections[activePosition.id] && !isSubmitting ? 0.96 : 1 }}
                  disabled={isSubmitting || !selections[activePosition.id]}
                  onClick={handleOpenConfirmModal}
                  className={`h-11 px-7 rounded-full text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                    isSubmitting
                      ? 'bg-slate-900/10 text-slate-500 cursor-wait'
                      : selections[activePosition.id]
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer shadow-md'
                      : 'bg-slate-900/10 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  {isSubmitting ? (
                    <>
                      <RotateCcw className="w-4 h-4 animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <span>Review &amp; Submit</span>
                      <Check className="w-4 h-4 stroke-[2.5]" />
                    </>
                  )}
                </motion.button>
              )}
            </div>
          </motion.div>
        )}

        {/* ========================================================================= */}
        {/* FINAL STEP: PRIVATE CONFIRMATION + 4-DIGIT ADMIN RETURN PIN               */}
        {/* ========================================================================= */}
        {isConfirmationStep && completedBallot && (
          <motion.div
            key="step-confirmation"
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="glass-panel rounded-[2rem] p-6 sm:p-12 space-y-8 text-center"
          >
            {/* Animated Ticking Checkmark Badge (NO selected candidates revealed) */}
            <div className="relative w-28 h-28 mx-auto flex items-center justify-center">
              <motion.span
                initial={{ scale: 0.6, opacity: 0.6 }}
                animate={{ scale: 1.7, opacity: 0 }}
                transition={{ duration: 1.3, ease: 'easeOut', delay: 0.12 }}
                className="absolute inset-0 rounded-full bg-emerald-500/20"
              />
              <motion.span
                initial={{ scale: 0.72, opacity: 0.48 }}
                animate={{ scale: 1.45, opacity: 0 }}
                transition={{ duration: 1.15, ease: 'easeOut', delay: 0.34 }}
                className="absolute inset-0 rounded-full border-2 border-emerald-500/40"
              />

              <motion.div
                initial={{ scale: 0.35, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 240, damping: 16 }}
                className="relative w-24 h-24 rounded-full bg-emerald-50/90 border border-white shadow-md flex items-center justify-center"
              >
                <svg viewBox="0 0 52 52" className="w-24 h-24" fill="none" aria-hidden="true">
                  <motion.circle
                    cx="26"
                    cy="26"
                    r="23"
                    stroke="#10b981"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.52, ease: 'easeOut' }}
                  />
                  <motion.path
                    d="M15 26.5L22.5 34L37.5 18.5"
                    stroke="#059669"
                    strokeWidth="3.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.42, ease: 'easeOut', delay: 0.38 }}
                  />
                </svg>
              </motion.div>
            </div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.35 }}
              className="space-y-2"
            >
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                Thank you, {completedBallot.voterName}
              </h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Your ballot for {config.appName || 'HUDA Election 2027'} has been recorded securely. Your selections remain confidential.
              </p>
            </motion.div>

            {/* Minimal Privacy-First Receipt (NO Candidate Choices Shown) */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.48 }}
              className="max-w-md mx-auto pt-6 border-t border-slate-900/8 grid grid-cols-3 gap-3 text-center"
            >
              <div className="min-w-0">
                <span className="text-[11px] text-slate-500 block mb-0.5">Voter</span>
                <span className="text-xs font-semibold text-slate-900 block truncate">
                  {completedBallot.voterName}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-[11px] text-slate-500 block mb-0.5">Admission No</span>
                <span className="text-xs font-semibold font-mono-tabular text-slate-900 block truncate">
                  {completedBallot.adNo}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-[11px] text-slate-500 block mb-0.5">Receipt Code</span>
                <span className="text-xs font-semibold font-mono-tabular text-slate-900 block truncate">
                  {completedBallot.receiptHash}
                </span>
              </div>
            </motion.div>

            {/* Admin 4-Digit Password Gate to Return to Voting */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.3, delay: 0.6 }}
              className="pt-6 border-t border-slate-900/8 space-y-4"
            >
              {!showPinGate ? (
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={handleOpenPinGate}
                    className="w-full sm:w-auto h-12 px-6 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-md"
                  >
                    <Lock className="w-4 h-4" />
                    <span>Return to Voting Page</span>
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={onGoToAdmin}
                    className="w-full sm:w-auto h-12 px-6 rounded-full bg-white/65 hover:bg-white text-slate-700 hover:text-slate-900 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border border-white/80"
                  >
                    Admin Dashboard
                  </motion.button>
                </div>
              ) : (
                <motion.form
                  key={pinShakeKey}
                  initial={pinError ? { x: -8 } : { opacity: 0, y: 8 }}
                  animate={pinError ? { x: [0, -8, 8, -6, 6, 0] } : { opacity: 1, y: 0 }}
                  transition={{ duration: pinError ? 0.35 : 0.25 }}
                  onSubmit={handlePinSubmitForm}
                  className="max-w-xs mx-auto space-y-4"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900 flex items-center justify-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-slate-600" />
                      <span>Admin Password Required</span>
                    </p>
                    <p className="text-xs text-slate-600">
                      Enter the 4-digit admin password to unlock for the next voter.
                    </p>
                  </div>

                  <div className="flex items-center justify-center gap-2.5 sm:gap-3">
                    {pinDigits.map((digit, idx) => (
                      <input
                        key={idx}
                        ref={(el) => {
                          pinRefs.current[idx] = el;
                        }}
                        type="password"
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={4}
                        aria-label={`PIN digit ${idx + 1}`}
                        value={digit}
                        onChange={(e) => handlePinDigitChange(idx, e.target.value)}
                        onKeyDown={(e) => handlePinKeyDown(idx, e)}
                        className={`w-13 h-14 sm:w-14 sm:h-16 text-center text-xl font-mono-tabular font-semibold rounded-2xl glass-input text-slate-900 focus:outline-none ${
                          pinError ? 'border-red-400 focus:border-red-500' : ''
                        }`}
                      />
                    ))}
                  </div>

                  {pinError && (
                    <p className="text-xs text-red-600 font-medium">{pinError}</p>
                  )}

                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPinGate(false);
                        setPinDigits(['', '', '', '']);
                        setPinError(null);
                      }}
                      className="h-10 px-4 rounded-full text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-white/70 transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <motion.button
                      type="submit"
                      whileTap={{ scale: 0.96 }}
                      className="h-10 px-5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
                    >
                      Unlock Next Ballot
                    </motion.button>
                  </div>
                </motion.form>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ========================================================================= */}
      {/* PRE-SUBMIT VERIFICATION & CONFIRMATION POPUP                              */}
      {/* ========================================================================= */}
      <AnimatePresence>
        {showConfirmModal && !completedBallot && (
          <motion.div
            key="confirm-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => {
              if (!isSubmitting) setShowConfirmModal(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/45 backdrop-blur-md"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-ballot-title"
          >
            <motion.div
              key="confirm-modal-card"
              initial={{ opacity: 0, scale: 0.94, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 14 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-[2rem] bg-white/92 backdrop-blur-2xl border border-white/90 shadow-2xl overflow-hidden"
            >
              {/* Modal Header */}
              <div className="p-5 sm:p-6 pb-4 border-b border-slate-900/8 flex items-start justify-between gap-3 shrink-0">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0 shadow-xs">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="confirm-ballot-title"
                      className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight"
                    >
                      Confirm Your Ballot
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      Please verify your selected candidates carefully. You cannot change your vote after submitting.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowConfirmModal(false)}
                  aria-label="Close confirmation dialog"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-900/5 transition-colors shrink-0 cursor-pointer disabled:opacity-40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Verification Summary */}
              <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
                {/* Voter Details */}
                <div className="rounded-2xl bg-slate-900/[0.04] border border-slate-900/6 px-4 py-3 grid grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-500 block">Voter Name</span>
                    <span className="text-sm font-semibold text-slate-900 block truncate">
                      {voterName.trim()}
                    </span>
                  </div>
                  <div className="min-w-0 text-right">
                    <span className="text-[11px] text-slate-500 block">Admission No</span>
                    <span className="text-sm font-semibold font-mono-tabular text-slate-900 block truncate">
                      {adNo.trim()}
                    </span>
                  </div>
                </div>

                {/* Inline error if submission fails */}
                {errorMessage && (
                  <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                {/* Selected Candidates List */}
                <div className="space-y-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-1">
                    Your Selections ({positions.length})
                  </p>

                  {positions.map((pos, idx) => {
                    const selected = selections[pos.id];
                    if (!selected) return null;
                    const resolvedParty = selected.partyId
                      ? partyById.get(selected.partyId)
                      : undefined;
                    const partyName = selected.partyName || resolvedParty?.name || '';
                    const partyColor = resolvedParty?.color || '#0f172a';
                    const signToShow = selected.signUrl || resolvedParty?.symbolUrl || '';

                    return (
                      <div
                        key={pos.id}
                        className="rounded-2xl bg-white/85 border border-slate-200/80 shadow-xs p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <CandidateAvatar
                            src={selected.avatarUrl}
                            name={selected.name}
                            size="w-11 h-11"
                          />
                          <div className="min-w-0">
                            <span className="text-[11px] font-medium text-slate-500 block truncate">
                              {pos.title}
                            </span>
                            <span className="text-sm font-bold text-slate-900 block truncate">
                              {selected.name}
                            </span>
                            {(partyName || selected.department) && (
                              <span className="text-[11px] text-slate-600 block truncate">
                                {partyName && (
                                  <span
                                    className="font-semibold"
                                    style={{ color: partyColor }}
                                  >
                                    {partyName}
                                  </span>
                                )}
                                {partyName && selected.department && (
                                  <span className="mx-1 text-slate-400">·</span>
                                )}
                                {selected.department}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {signToShow && (
                            <div className="w-9 h-9 rounded-xl bg-white border border-slate-200/80 p-1 flex items-center justify-center">
                              <img
                                src={signToShow}
                                alt={`${selected.name} sign`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain rounded-lg"
                              />
                            </div>
                          )}
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => {
                              setShowConfirmModal(false);
                              setCurrentStep(idx + 1);
                            }}
                            className="h-8 px-3 rounded-full text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-900/[0.05] hover:bg-slate-900/10 transition-colors cursor-pointer disabled:opacity-40"
                          >
                            Change
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Modal Actions Footer */}
              <div className="p-5 sm:p-6 pt-4 border-t border-slate-900/8 flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5 shrink-0 bg-white/60">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  disabled={isSubmitting}
                  onClick={() => setShowConfirmModal(false)}
                  className="w-full sm:w-auto h-11 px-5 rounded-full bg-slate-900/[0.06] hover:bg-slate-900/10 text-slate-700 hover:text-slate-900 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40"
                >
                  Go Back &amp; Edit
                </motion.button>

                <motion.button
                  type="button"
                  whileHover={{ scale: isSubmitting ? 1 : 1.02 }}
                  whileTap={{ scale: isSubmitting ? 1 : 0.96 }}
                  disabled={isSubmitting}
                  onClick={handleSubmitVote}
                  className="w-full sm:w-auto h-11 px-6 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-md cursor-pointer disabled:bg-emerald-600/70 disabled:cursor-wait"
                >
                  {isSubmitting ? (
                    <>
                      <RotateCcw className="w-4 h-4 animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>Confirm &amp; Submit Vote</span>
                    </>
                  )}
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
