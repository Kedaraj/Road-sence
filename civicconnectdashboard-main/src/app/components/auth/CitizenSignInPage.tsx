import { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, Navigation, User } from 'lucide-react';
import { motion } from 'motion/react';
import { api } from '../../../api';

interface CitizenSignInPageProps {
  onSuccess: (role: string) => void;
  onOpenCitizenSignUp: () => void;
}

export function CitizenSignInPage({
  onSuccess,
  onOpenCitizenSignUp,
}: CitizenSignInPageProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Email and password are required');
      return;
    }

    setLoading(true);
    try {
      const data = await api.login(email.trim(), password);
      if (data.role && data.role !== 'user') {
        api.clearToken();
        setError('This is an Authority account. Please use Authority Portal Sign In (/signin/authority).');
        return;
      }
      onSuccess(data.role || 'user');
    } catch (err: any) {
      setError(err.message || 'Sign in failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-emerald-50/40 overflow-auto">
      <div className="min-h-full flex items-center justify-center p-6 py-10">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-white border border-emerald-100 rounded-3xl p-6 shadow-sm"
        >
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-black rounded-2xl flex items-center justify-center shadow-sm">
                <Navigation className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-black tracking-tight">CivicConnect</h1>
                <p className="text-xs text-gray-400">Citizen Mobility Portal</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-emerald-600 text-white">
              <User className="w-3 h-3" />
              Citizen
            </span>
          </div>

          <div className="mb-6">
            <h2 className="text-2xl font-extrabold text-black mb-1">Citizen Sign In</h2>
            <p className="text-xs text-gray-400">
              Sign in to report road hazards, view live alerts & plan smart routes
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Email */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-2xl pl-12 pr-4 py-3.5 text-black placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-black"
                  placeholder="Enter your email address"
                  required
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-2xl pl-12 pr-12 py-3.5 text-black placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-black"
                  placeholder="Enter your password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2"
                >
                  {showPassword ? (
                    <EyeOff className="w-5 h-5 text-gray-400" />
                  ) : (
                    <Eye className="w-5 h-5 text-gray-400" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div className="text-red-600 text-sm font-medium text-center bg-red-50 border border-red-200 py-2.5 px-4 rounded-xl">
                ⚠️ {error}
              </div>
            )}

            <motion.button
              type="submit"
              disabled={loading}
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.99 }}
              className="w-full py-4 bg-black text-white font-semibold rounded-2xl transition-all shadow-md disabled:opacity-60 text-base"
            >
              {loading ? 'Signing In...' : 'Sign In as Citizen'}
            </motion.button>
          </form>

          {/* Footer Link */}
          <div className="mt-5 pt-4 border-t border-gray-100 text-center text-xs text-gray-500">
            <p>
              New citizen?{' '}
              <button
                type="button"
                onClick={onOpenCitizenSignUp}
                className="text-emerald-700 font-bold underline underline-offset-2"
              >
                Citizen Sign Up
              </button>
            </p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

export default CitizenSignInPage;
