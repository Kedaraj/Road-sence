import { useState } from 'react';
import {
  ChevronDown,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Navigation,
  Shield,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { api } from '../../../api';
import { AUTHORITY_DEPARTMENTS, type AuthorityDepartment } from './authorityConfig';

interface AuthoritySignInPageProps {
  onSuccess: (role: string) => void;
  onOpenAuthoritySignUp: () => void;
  onSwitchToCitizenSignIn: () => void;
}

const AUTHORITY_ROLES = new Set(['police', 'ambulance', 'construction', 'admin']);

export function AuthoritySignInPage({
  onSuccess,
  onOpenAuthoritySignUp,
  onSwitchToCitizenSignIn,
}: AuthoritySignInPageProps) {
  const [selectedDept, setSelectedDept] = useState<AuthorityDepartment>(AUTHORITY_DEPARTMENTS[0]);
  const [showDeptDropdown, setShowDeptDropdown] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState(AUTHORITY_DEPARTMENTS[0].email);
  const [password, setPassword] = useState('password123');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSelectDept = (dept: AuthorityDepartment) => {
    setSelectedDept(dept);
    setEmail(dept.email);
    setPassword('password123');
    setShowDeptDropdown(false);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Official email and password are required');
      return;
    }

    setLoading(true);
    try {
      const data = await api.login(email.trim(), password);
      if (!AUTHORITY_ROLES.has(data.role)) {
        api.clearToken();
        setError('This account is a Citizen account. Please use Citizen Sign In (/signin/citizen).');
        return;
      }
      onSuccess(data.role);
    } catch (err: any) {
      setError(err.message || 'Sign in failed. Please check your credentials.');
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
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-slate-900 rounded-2xl flex items-center justify-center shadow-sm">
                <Navigation className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-black tracking-tight">CivicConnect</h1>
                <p className="text-xs text-slate-400">Official Command Portal</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-slate-900 text-white">
              <Shield className="w-3 h-3" />
              Authority
            </span>
          </div>

          <div className="mb-6">
            <h2 className="text-2xl font-extrabold text-black mb-1">Authority Portal Sign In</h2>
            <p className="text-xs text-slate-500">
              Official login for Traffic Police, Ambulance, PWD Construction & City Admin
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Department Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Select Authority Department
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
                          onClick={() => handleSelectDept(dept)}
                          className={`w-full px-4 py-3 text-left hover:bg-slate-50 transition-colors flex items-center justify-between text-black ${
                            selectedDept.id === dept.id ? 'bg-blue-50/70 font-semibold' : ''
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-2xl">{dept.icon}</span>
                            <div>
                              <div className="text-sm font-semibold">{dept.name}</div>
                              <div className="text-xs text-slate-400">{dept.email}</div>
                            </div>
                          </div>
                          <span className="text-[11px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-mono font-medium">
                            Quick Select
                          </span>
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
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
                  placeholder="department@civic.com"
                  required
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl pl-12 pr-12 py-3.5 text-black placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="Enter password"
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
              className="w-full py-4 bg-slate-900 hover:bg-black text-white font-semibold rounded-2xl transition-all shadow-md disabled:opacity-60 text-base"
            >
              {loading ? 'Signing In...' : `Sign In as ${selectedDept.name}`}
            </motion.button>
          </form>

          {/* Footer Links */}
          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-col gap-2 text-center text-xs text-slate-500">
            <p>
              New authority officer?{' '}
              <button
                type="button"
                onClick={onOpenAuthoritySignUp}
                className="text-slate-900 font-bold underline underline-offset-2"
              >
                Authority Sign Up
              </button>
            </p>
            <p>
              Public citizen?{' '}
              <button
                type="button"
                onClick={onSwitchToCitizenSignIn}
                className="text-emerald-700 font-semibold underline underline-offset-2"
              >
                Citizen Sign In →
              </button>
            </p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

export default AuthoritySignInPage;
