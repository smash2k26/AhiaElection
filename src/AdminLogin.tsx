import React, { useState } from 'react';
import { ArrowLeft, Lock, User, AlertCircle } from 'lucide-react';
import { motion } from 'motion/react';

interface AdminLoginProps {
  onSuccess: () => void;
  onCancel: () => void;
  configuredUsername?: string;
  configuredPassword?: string;
}

export const AdminLogin: React.FC<AdminLoginProps> = ({
  onSuccess,
  onCancel,
  configuredUsername = 'hudacore2027',
  configuredPassword = 'hudacore2027newbies'
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(false);

  const expectedUsername = configuredUsername || 'hudacore2027';
  const expectedPassword = configuredPassword || 'hudacore2027newbies';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      username.trim() === expectedUsername.trim() &&
      password === expectedPassword
    ) {
      onSuccess();
    } else {
      setError(true);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto pt-4 sm:pt-10">
      <div className="glass-panel rounded-[2rem] p-6 sm:p-9 space-y-6">
        <div className="flex items-center justify-between pb-4 border-b border-slate-900/5">
          <button
            type="button"
            onClick={onCancel}
            className="text-slate-600 hover:text-slate-900 transition-colors flex items-center gap-1.5 text-xs font-medium cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          <span className="text-xs text-slate-500">Admin Access</span>
        </div>

        <div className="text-center space-y-2.5">
          <motion.div
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 280, damping: 20 }}
            className="w-14 h-14 rounded-2xl bg-slate-900 text-white flex items-center justify-center mx-auto shadow-md"
          >
            <Lock className="w-5 h-5" />
          </motion.div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Admin Sign In
          </h2>
          <p className="text-xs text-slate-500">
            Enter your administrator credentials to manage the election.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="admin-username"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Username
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                id="admin-username"
                type="text"
                autoFocus
                required
                placeholder="Enter username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setError(false);
                }}
                className="w-full h-12 glass-input rounded-2xl pl-11 pr-4 text-sm text-slate-900 font-mono-tabular placeholder-slate-400 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                id="admin-password"
                type="password"
                required
                placeholder="Enter password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(false);
                }}
                className="w-full h-12 glass-input rounded-2xl pl-11 pr-4 text-sm text-slate-900 font-mono-tabular placeholder-slate-400 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <motion.div
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: [0, -6, 6, -4, 4, 0] }}
              transition={{ duration: 0.3 }}
              className="p-3 rounded-2xl bg-red-50/90 border border-red-200 text-red-900 text-xs flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>Invalid username or password. Please try again.</span>
            </motion.div>
          )}

          <div className="pt-2 flex gap-2.5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={onCancel}
              className="flex-1 h-12 rounded-full border border-slate-300/70 bg-white/70 text-slate-700 font-medium text-sm hover:bg-white transition-colors cursor-pointer whitespace-nowrap"
            >
              Cancel
            </motion.button>
            <motion.button
              type="submit"
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.97 }}
              className="flex-1 h-12 rounded-full bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm transition-colors cursor-pointer whitespace-nowrap shadow-md"
            >
              Sign In
            </motion.button>
          </div>
        </form>
      </div>
    </div>
  );
};
