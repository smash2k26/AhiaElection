/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Position,
  Party,
  VoteRecord,
  VoteSelection,
  ElectionConfig,
  DEFAULT_CONFIG
} from './types';
import {
  initializeElectionData,
  subscribeToPositions,
  subscribeToParties,
  subscribeToConfig,
  subscribeToVotes,
  submitBallot
} from './electionService';
import { VotingBooth } from './VotingBooth';
import { AdminDashboard } from './AdminDashboard';
import { AdminLogin } from './AdminLogin';
import { motion, AnimatePresence } from 'motion/react';

export default function App() {
  const [view, setView] = useState<'voting' | 'admin_login' | 'admin'>('voting');
  const [positions, setPositions] = useState<Position[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [config, setConfig] = useState<ElectionConfig>(DEFAULT_CONFIG);
  const [votes, setVotes] = useState<VoteRecord[]>([]);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => {
    return sessionStorage.getItem('civicvote_admin_auth') === 'true';
  });
  const [isInitializing, setIsInitializing] = useState(true);
  const [isBoothLocked, setIsBoothLocked] = useState(false);
  const [pinFocusTrigger, setPinFocusTrigger] = useState(0);

  useEffect(() => {
    let unsubscribePositions: (() => void) | undefined;
    let unsubscribeParties: (() => void) | undefined;
    let unsubscribeConfig: (() => void) | undefined;
    let unsubscribeVotes: (() => void) | undefined;

    const safetyTimer = setTimeout(() => {
      setIsInitializing(false);
    }, 650);

    async function setup() {
      try {
        await initializeElectionData();
      } catch (e) {
        console.warn('Initial setup notice:', e);
      }

      unsubscribePositions = subscribeToPositions((pos) => {
        setPositions(pos);
      });

      unsubscribeParties = subscribeToParties((list) => {
        setParties(list);
      });

      unsubscribeConfig = subscribeToConfig((cfg) => {
        if (cfg) {
          setConfig(cfg);
          document.title = cfg.appName || 'HUDA Election 2027';
        }
      });

      unsubscribeVotes = subscribeToVotes(
        (v) => {
          setVotes(v);
          setIsInitializing(false);
        },
        (err) => {
          console.warn('Votes subscription notice:', err);
          setIsInitializing(false);
        }
      );
    }

    setup();

    return () => {
      clearTimeout(safetyTimer);
      if (unsubscribePositions) unsubscribePositions();
      if (unsubscribeParties) unsubscribeParties();
      if (unsubscribeConfig) unsubscribeConfig();
      if (unsubscribeVotes) unsubscribeVotes();
    };
  }, []);

  const handleVoteSubmit = async (
    voterName: string,
    adNo: string,
    selections: { [positionId: string]: VoteSelection }
  ) => {
    return await submitBallot(voterName, adNo, selections);
  };

  const handleVotingNavClick = () => {
    setView('voting');
    if (isBoothLocked) {
      setPinFocusTrigger((prev) => prev + 1);
    }
  };

  const handleAdminClick = () => {
    if (isAdminAuthenticated) {
      setView('admin');
    } else {
      setView('admin_login');
    }
  };

  const handleAdminLoginSuccess = () => {
    setIsAdminAuthenticated(true);
    sessionStorage.setItem('civicvote_admin_auth', 'true');
    setView('admin');
  };

  const handleAdminLogout = () => {
    setIsAdminAuthenticated(false);
    sessionStorage.removeItem('civicvote_admin_auth');
    setView('voting');
  };

  const handleLockChange = useCallback((locked: boolean) => {
    setIsBoothLocked(locked);
  }, []);

  const brandName = config.appName || 'HUDA Election 2027';

  return (
    <div className="relative min-h-[100dvh] text-slate-900 flex flex-col overflow-x-clip selection:bg-slate-900 selection:text-white">
      {/* Ambient Liquid Drifting Gradient Background */}
      <div className="fixed inset-0 -z-10 pointer-events-none overflow-hidden" aria-hidden="true">
        <div className="liquid-orb-a absolute -top-24 -left-24 w-[44vw] min-w-[280px] max-w-[620px] aspect-square rounded-full bg-gradient-to-br from-sky-200/70 via-blue-100/50 to-indigo-200/40 blur-3xl" />
        <div className="liquid-orb-b absolute top-1/3 -right-28 w-[42vw] min-w-[260px] max-w-[580px] aspect-square rounded-full bg-gradient-to-bl from-emerald-200/60 via-teal-100/45 to-cyan-100/35 blur-3xl" />
        <div className="liquid-orb-c absolute -bottom-32 left-1/4 w-[48vw] min-w-[280px] max-w-[640px] aspect-square rounded-full bg-gradient-to-tr from-violet-200/45 via-slate-100/40 to-sky-100/45 blur-3xl" />
      </div>

      {/* Frosted Glass Sticky Top Bar */}
      <header className="sticky top-0 z-40 glass-header">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={handleVotingNavClick}
            className="text-sm sm:text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded-full px-2 py-1 -ml-2 transition-opacity hover:opacity-80"
          >
            {brandName}
          </button>

          <nav className="hidden md:flex items-center gap-1 p-1 rounded-full bg-slate-900/[0.04] border border-white/70">
            <button
              type="button"
              onClick={handleVotingNavClick}
              className="relative px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {view === 'voting' && (
                <motion.span
                  layoutId="top-nav-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-white shadow-sm"
                />
              )}
              <span className={`relative z-10 ${view === 'voting' ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}>
                Voting Booth
              </span>
            </button>
            <button
              type="button"
              onClick={handleAdminClick}
              className="relative px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {(view === 'admin' || view === 'admin_login') && (
                <motion.span
                  layoutId="top-nav-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-white shadow-sm"
                />
              )}
              <span className={`relative z-10 ${view === 'admin' || view === 'admin_login' ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}>
                Results
              </span>
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={handleAdminClick}
              className="h-9 px-4 sm:px-5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              Admin
            </motion.button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
        {isInitializing && votes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-28 text-center space-y-4">
            <div className="w-12 h-12 rounded-full glass-tile flex items-center justify-center">
              <div className="w-5 h-5 border-2 border-slate-900 border-t-transparent rounded-full animate-spin" />
            </div>
            <p className="text-xs font-medium text-slate-600">Loading {brandName}...</p>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            {view === 'voting' ? (
              <motion.div
                key="view-voting"
                initial={{ opacity: 0, y: 12, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.99 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
                <VotingBooth
                  positions={positions}
                  parties={parties}
                  config={config}
                  onVoteCast={handleVoteSubmit}
                  onGoToAdmin={handleAdminClick}
                  onLockChange={handleLockChange}
                  pinFocusTrigger={pinFocusTrigger}
                />
              </motion.div>
            ) : view === 'admin_login' ? (
              <motion.div
                key="view-admin-login"
                initial={{ opacity: 0, y: 12, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.99 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
                <AdminLogin
                  configuredUsername={config.adminUsername || 'hudacore2027'}
                  configuredPassword={config.adminPassword || 'hudacore2027newbies'}
                  onSuccess={handleAdminLoginSuccess}
                  onCancel={handleVotingNavClick}
                />
              </motion.div>
            ) : (
              <motion.div
                key="view-admin"
                initial={{ opacity: 0, y: 12, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.99 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
                <AdminDashboard
                  positions={positions}
                  parties={parties}
                  votes={votes}
                  config={config}
                  onBackToVoting={handleVotingNavClick}
                  onLogout={handleAdminLogout}
                />
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </main>

      {/* Minimal Frosted Footer */}
      <footer className="mt-8 border-t border-white/60 bg-white/40 backdrop-blur-md py-5">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-800">{brandName}</span>
          <span>Confidential Digital Ballot</span>
        </div>
      </footer>
    </div>
  );
}
