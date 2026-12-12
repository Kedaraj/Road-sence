import { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, Navigation, Phone, User, UserCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { api } from '../../../api';

interface CitizenSignUpPageProps {
  onSuccess: (role: string) => void;
  onBackToLogin: () => void;
}

export function CitizenSignUpPage({
  onSuccess,
  onBackToLogin,
}: CitizenSignUpPageProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!name.trim()) {
      setError('Full name is required');
      return;
    }
    if (!email.trim() || !password) {
      setError('Email and password are required');
      return;
    }

    setLoading(true);
    try {
      const data = await api.register(name.trim(), email.trim(), password, 'user', {
        ...(phone.trim() ? { phone: phone.trim() } : {}),
      });
      setSuccess('Citizen account created successfully! Logging you in...');
      setTimeout(() => onSuccess(data.role || 'user'), 700);
    } catch (err: any) {
      setError(err.message || 'Citizen registration failed');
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
          {/* Top Bar */}
          <div className="flex items-center justify-between mb-6">
            <button
              type="button"
              onClick={onBackToLogin}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 hover:text-black bg-gray-100 hover:bg-gray-200 px-3 py-2 rounded-xl transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Sign In
            </button>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-emerald-600 text-white">
              <UserCheck className="w-3 h-3" />
              Citizen User
            </span>
          </div>

          {/* Header */}
          <div className="mb-6">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-12 h-12 rounded-2xl bg-black text-white flex items-center justify-center shadow-sm">
                <Navigation className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl font-extrabold text-black tracking-tight">
                  Citizen Sign Up
                </h1>
                <p className="text-xs text-gray-400">
                  Report road hazards, plan smart routes & receive live city alerts
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Full Name */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">
                Your Full Name
              </label>
              <div className="relative">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-2xl pl-12 pr-4 py-3.5 text-black placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-black"
                  placeholder="Enter your full name"
                  required
                />
              </div>
            </div>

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

            {/* Mobile Number */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">
                Mobile Number
              </label>
              <div className="relative">
                <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-2xl pl-12 pr-4 py-3.5 text-black placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-black"
                  placeholder="Enter your mobile number"
                  required
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">
                Create Password
              </label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-2xl pl-12 pr-12 py-3.5 text-black placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-black"
                  placeholder="Create a secure password"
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

            {/* Role Badge */}
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-2 text-xs text-emerald-800">
              <span className="text-base">👤</span>
              <span>
                Registering as <strong>Citizen / Public User</strong>
              </span>
            </div>

            {error && (
              <div className="text-red-600 text-sm font-medium text-center bg-red-50 border border-red-200 py-2.5 px-4 rounded-xl">
                ⚠️ {error}
              </div>
            )}

            {success && (
              <div className="text-emerald-700 text-sm font-medium text-center bg-emerald-50 border border-emerald-200 py-2.5 px-4 rounded-xl">
                ✅ {success}
              </div>
            )}

            <motion.button
              type="submit"
              disabled={loading}
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.99 }}
              className="w-full py-4 bg-black text-white font-semibold rounded-2xl transition-all shadow-md disabled:opacity-60 text-base"
            >
              {loading ? 'Creating Citizen Account...' : 'Create Citizen Account'}
            </motion.button>
          </form>

          {/* Footer link */}
          <div className="mt-5 pt-4 border-t border-gray-100 text-center text-xs text-gray-500">
            <p>
              Already registered as citizen?{' '}
              <button
                type="button"
                onClick={onBackToLogin}
                className="text-black font-semibold underline underline-offset-2"
              >
                Citizen Sign In
              </button>
            </p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

export default CitizenSignUpPage;
