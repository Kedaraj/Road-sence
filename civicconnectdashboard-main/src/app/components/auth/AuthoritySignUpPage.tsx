import { useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  ChevronDown,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Shield,
  User,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { api } from '../../../api';
import { AUTHORITY_DEPARTMENTS, type AuthorityDepartment } from './authorityConfig';

interface AuthoritySignUpPageProps {
  onSuccess: (role: string) => void;
  onBackToLogin: () => void;
  onSwitchToCitizenSignUp: () => void;
}

export function AuthoritySignUpPage({
  onSuccess,
  onBackToLogin,
  onSwitchToCitizenSignUp,
}: AuthoritySignUpPageProps) {
  const [selectedDept, setSelectedDept] = useState<AuthorityDepartment>(AUTHORITY_DEPARTMENTS[0]);
  const [showDeptDropdown, setShowDeptDropdown] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [badge, setBadge] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!name.trim()) {
      setError('Official full name is required');
      return;
    }
    if (!email.trim() || !password) {
      setError('Official email and password are required');
      return;
    }

    setLoading(true);
    try {
      const data = await api.register(name.trim(), email.trim(), password, selectedDept.id, {
        ...(badge.trim() ? { badge: badge.trim() } : {}),
        ...(inviteCode.trim() ? { inviteCode: inviteCode.trim() } : {}),
        department: selectedDept.department,
      });
      setSuccess(`${selectedDept.name} account created! Opening command dashboard...`);
      setTimeout(() => onSuccess(data.role || selectedDept.id), 700);
    } catch (err: any) {
      setError(err.message || 'Authority registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-50 overflow-auto">
      <div className="min-h-full flex items-center justify-center p-6 py-10">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-white border border-slate-200 rounded-3xl p-6 shadow-sm"
        >
          {/* Top Bar */}
          <div className="flex items-center justify-between mb-6">
            <button
              type="button"
              onClick={onBackToLogin}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-black bg-slate-100 hover:bg-slate-200 px-3 py-2 rounded-xl transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Sign In
            </button>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-slate-900 text-white">
              <Shield className="w-3 h-3" />
              Authority Portal
            </span>
          </div>

          {/* Header */}
          <div className="mb-6">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center text-2xl shadow-sm">
                {selectedDept.icon}
              </div>
              <div>
                <h1 className="text-2xl font-extrabold text-black tracking-tight">
                  Authority Sign Up
                </h1>
                <p className="text-xs text-slate-500">
                  Official account registration for city command & emergency units
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Department Selection */}
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Authority Department
              </label>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowDeptDropdown(!showDeptDropdown)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3.5 text-left flex items-center justify-between focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  <span className="text-black font-semibold flex items-center gap-2.5">
                    <span className="text-lg">{selectedDept.icon}</span>
                    <span>{selectedDept.name}</span>
                  </span>
                  <ChevronDown
                    className={`w-5 h-5 text-slate-400 transition-transform ${
                      showDeptDropdown ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <AnimatePresence>
                  {showDeptDropdown && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="absolute top-full mt-2 w-full bg-white border border-slate-200 rounded-2xl overflow-hidden z-20 shadow-xl"
                    >
                      {AUTHORITY_DEPARTMENTS.map((dept) => (
                        <button
                          key={dept.id}
                          type="button"
                          onClick={() => {
                            setSelectedDept(dept);
                            setShowDeptDropdown(false);
                            setError('');
                          }}
                          className={`w-full px-4 py-3 text-left hover:bg-slate-50 transition-colors flex items-center gap-3 text-black ${
                            selectedDept.id === dept.id ? 'bg-blue-50/70 font-semibold' : ''
                          }`}
                        >
                          <span className="text-2xl">{dept.icon}</span>
                          <div>
                            <div className="text-sm font-semibold">{dept.name}</div>
                            <div className="text-xs text-slate-400">{dept.department}</div>
                          </div>
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Officer Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Officer / Official Name
              </label>
              <div className="relative">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-12 pr-4 py-3.5 text-black placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="Enter official full name"
                  required
                />
              </div>
            </div>

            {/* Badge / Staff ID */}
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Badge / Staff ID (Optional)
              </label>
              <div className="relative">
                <BadgeCheck className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                  type="text"
                  value={badge}
                  onChange={(e) => setBadge(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-12 pr-4 py-3.5 text-black placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder={`e.g. ${selectedDept.badgeHint}`}
                />
              </div>
            </div>

            {/* Department Invite Code */}
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Department Authorization Code (If Configured)
              </label>
              <div className="relative">
                <Shield className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                  type="password"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-12 pr-4 py-3.5 text-black placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="Enter department invite code if required"
                />
              </div>
            </div>

            {/* Official Email */}
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Official Email
              </label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-12 pr-4 py-3.5 text-black placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="officer@civic.com"
                  required
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Create Password
              </label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-12 pr-12 py-3.5 text-black placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="Create a secure password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2"
                >
                  {showPassword ? (
                    <EyeOff className="w-5 h-5 text-slate-400" />
                  ) : (
                    <Eye className="w-5 h-5 text-slate-400" />
                  )}
                </button>
              </div>
            </div>

            {/* Department Info Badge */}
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-2xl flex items-center gap-2.5 text-xs text-blue-900">
              <Building2 className="w-4 h-4 text-blue-700 shrink-0" />
              <span>
                Department: <strong>{selectedDept.department}</strong> ({selectedDept.name})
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
              className="w-full py-4 bg-slate-900 hover:bg-black text-white font-semibold rounded-2xl transition-all shadow-md disabled:opacity-60 text-base"
            >
              {loading ? 'Creating Authority Account...' : `Register ${selectedDept.name}`}
            </motion.button>
          </form>

          {/* Footer links */}
          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-col gap-2 text-center text-xs text-slate-500">
            <p>
              Not an authority officer?{' '}
              <button
                type="button"
                onClick={onSwitchToCitizenSignUp}
                className="text-emerald-700 font-bold underline underline-offset-2"
              >
                Go to Citizen Sign Up
              </button>
            </p>
            <p>
              Already have an authority account?{' '}
              <button
                type="button"
                onClick={onBackToLogin}
                className="text-black font-semibold underline underline-offset-2"
              >
                Authority Sign In
              </button>
            </p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

export default AuthoritySignUpPage;
