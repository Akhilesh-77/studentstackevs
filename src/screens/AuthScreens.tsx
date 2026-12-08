import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Leaf,
  Lock,
  Mail,
  Repeat,
  Shield,
  Sparkles,
  Users,
} from 'lucide-react';
import { StudentStackLogo, SafeImage } from '../components/BrandUI';
import { apiFetch, setAuthToken } from '../lib/api';
import type { User } from '../types';

const HERO_IMG = '/src/assets/images/hero_campus_resources_1796746456320.jpg';

const DEMO_USERS = [
  {
    label: 'Student 1 · Aarav (ECE)',
    email: 'student1@rvc.edu.in',
    password: 'Student@12345',
    role: 'STUDENT',
    color: 'bg-[#36DDA5]',
  },
  {
    label: 'Student 2 · Diya (CSE)',
    email: 'student2@rvc.edu.in',
    password: 'Student@12345',
    role: 'STUDENT',
    color: 'bg-[#20C5DC]',
  },
  {
    label: 'Student 3 · Rohan (EEE)',
    email: 'student3@rvc.edu.in',
    password: 'Student@12345',
    role: 'STUDENT',
    color: 'bg-[#FF438F] text-white',
  },
  {
    label: 'Admin · Prof. Meera',
    email: 'admin@rvc.edu.in',
    password: 'Admin@12345',
    role: 'ADMIN',
    color: 'bg-[#FFE500]',
  },
];

export const WelcomeScreen: React.FC<{ onContinue: () => void }> = ({ onContinue }) => {
  return (
    <div className="min-h-screen bg-[#FAF7EF] relative overflow-hidden flex flex-col justify-between">
      {/* Subtle playful geometric decorations */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-12 -right-12 w-48 h-48 rounded-full bg-[#36DDA5] border-[3px] border-[#151515] opacity-80 animate-float-slow"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-16 -left-10 w-36 h-36 rounded-3xl rotate-12 bg-[#FF438F] border-[3px] border-[#151515] opacity-80 animate-float-slow"
      />

      <header className="relative z-10 max-w-6xl w-full mx-auto px-5 py-6 flex items-center justify-between gap-4">
        <StudentStackLogo />
        <button
          type="button"
          onClick={onContinue}
          className="nb-btn bg-[#FFE500] text-[#151515] px-5 py-2.5 text-sm min-h-[44px] whitespace-nowrap"
        >
          Sign In
        </button>
      </header>

      <main className="relative z-10 max-w-6xl w-full mx-auto px-5 py-6 lg:py-10 flex-1 flex items-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch w-full">
          <div className="lg:col-span-7 nb-card-lg bg-[#FFE500] p-7 sm:p-10 flex flex-col justify-between">
            <div>
              <p className="font-mono text-xs font-bold tracking-wider uppercase text-[#151515]/80">
                RV Campus · EVS Experiential Learning · SDG 12
              </p>
              <h1 className="font-display font-extrabold text-4xl sm:text-5xl lg:text-6xl leading-[1.03] tracking-tight text-[#151515] mt-4">
                Share More.
                <br />
                Waste Less.
              </h1>
              <p className="text-base sm:text-lg font-medium text-[#151515]/90 mt-5 max-w-xl leading-relaxed">
                Student Stack is your campus-only exchange to buy, sell, rent, borrow, swap, and
                donate calculators, multimeters, Arduino kits, lab gear, and textbooks.
              </p>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onContinue}
                className="nb-btn bg-[#151515] text-[#FFE500] px-6 py-3.5 text-base inline-flex items-center gap-2.5 min-h-[48px]"
              >
                Enter Campus Exchange
                <ArrowRight className="w-5 h-5" />
              </button>
              <span className="text-xs font-bold text-[#151515]/80 px-2">
                6 exchange modes · Real-time student chat · StackMate AI
              </span>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col gap-5">
            <div className="nb-card-lg overflow-hidden bg-[#FFE500] aspect-[16/10] lg:flex-1">
              <SafeImage
                src={HERO_IMG}
                alt="Campus engineering tools, Arduino kits, multimeter, calculator, and textbooks"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="nb-card bg-[#36DDA5] p-3.5">
                <Repeat className="w-5 h-5 text-[#151515] mb-1.5" />
                <div className="font-display font-extrabold text-sm">6 Modes</div>
                <div className="text-[11px] font-semibold text-[#151515]/80">Buy to Donate</div>
              </div>
              <div className="nb-card bg-[#FF438F] text-white p-3.5">
                <Sparkles className="w-5 h-5 mb-1.5" />
                <div className="font-display font-extrabold text-sm">StackMate</div>
                <div className="text-[11px] font-semibold text-white/90">Smart AI Finder</div>
              </div>
              <div className="nb-card bg-[#20C5DC] p-3.5">
                <Leaf className="w-5 h-5 text-[#151515] mb-1.5" />
                <div className="font-display font-extrabold text-sm">SDG 12</div>
                <div className="text-[11px] font-semibold text-[#151515]/80">Zero Waste</div>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 max-w-6xl w-full mx-auto px-5 py-5 text-xs font-semibold text-[#55524B] flex flex-wrap justify-between gap-2">
        <span>Student Stack — Campus Resource Exchange</span>
        <span>Built for SDG 12: Responsible Consumption and Production</span>
      </footer>
    </div>
  );
};

export const LoginScreen: React.FC<{
  onLoginSuccess: (user: User, token: string) => void;
  onBackToWelcome: () => void;
}> = ({ onLoginSuccess, onBackToWelcome }) => {
  const [email, setEmail] = useState('student1@rvc.edu.in');
  const [password, setPassword] = useState('Student@12345');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const performLogin = async (targetEmail: string, targetPassword: string) => {
    setError('');
    if (!targetEmail.trim() || !targetPassword) {
      setError('Please enter both your college email and password.');
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{ user: User; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail.trim(), password: targetPassword }),
      });
      setAuthToken(data.token);
      onLoginSuccess(data.user, data.token);
    } catch (err: any) {
      setError(err.message || 'Sign in failed. Please verify your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLogin(email, password);
  };

  const handleQuickLogin = (demoEmail: string, demoPassword: string) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    performLogin(demoEmail, demoPassword);
  };

  return (
    <div className="min-h-screen bg-[#FAF7EF] relative overflow-hidden flex items-center justify-center p-4 sm:p-6">
      {/* Decorative neo-brutalist shapes */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-8 left-8 w-28 h-28 rounded-3xl rotate-12 bg-[#FFE500] border-[3px] border-[#151515] hidden md:block animate-float-slow"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-10 right-10 w-36 h-36 rounded-full bg-[#20C5DC] border-[3px] border-[#151515] hidden md:block animate-float-slow"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/3 right-12 w-16 h-16 rounded-2xl -rotate-12 bg-[#FF438F] border-[3px] border-[#151515] hidden lg:block animate-float-slow"
      />

      <div className="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Login Form */}
        <div className="lg:col-span-7 nb-card-lg bg-white p-6 sm:p-9">
          <div className="flex items-center justify-between gap-3">
            <StudentStackLogo />
            <button
              type="button"
              onClick={onBackToWelcome}
              className="text-xs font-bold underline text-[#4B4840] hover:text-[#151515] min-h-[40px] px-2"
            >
              About App
            </button>
          </div>

          <div className="mt-6">
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#151515] leading-tight">
              Welcome back to campus!
            </h1>
            <p className="text-sm text-[#4B4840] mt-2">
              Sign in with your verified RV College demonstration account to explore, borrow, or
              list academic gear.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-5 p-3.5 rounded-xl bg-[#FF438F] text-white border-2 border-[#151515] shadow-[3px_3px_0px_#151515] text-sm font-bold"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
                College Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#55524B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student1@rvc.edu.in"
                  autoComplete="email"
                  required
                  className="nb-input w-full pl-10 pr-4 py-3 text-sm font-semibold min-h-[48px]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-extrabold uppercase tracking-wide mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#55524B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  autoComplete="current-password"
                  required
                  className="nb-input w-full pl-10 pr-12 py-3 text-sm font-semibold min-h-[48px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-[#FAF7EF]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="nb-btn w-full bg-[#FFE500] text-[#151515] py-3.5 text-base flex items-center justify-center gap-2 min-h-[50px]"
            >
              {loading ? 'Signing In...' : 'Sign In to Student Stack'}
              {!loading && <ArrowRight className="w-4 h-4 stroke-[2.5]" />}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t-2 border-[#151515]/10 text-xs text-[#55524B] flex items-start gap-2">
            <Shield className="w-4 h-4 shrink-0 text-[#8954F6] mt-0.5" />
            <span>
              <strong>College Demo Notice:</strong> Public registration is disabled and roles are
              assigned strictly from the backend database. Shared demo accounts are for academic
              demonstration only and not intended for public production use.
            </span>
          </div>
        </div>

        {/* Right: One-Tap Demo Accounts */}
        <div className="lg:col-span-5 nb-card-lg bg-[#FFE500] p-6 sm:p-7 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide bg-white border-2 border-[#151515] px-3 py-1 rounded-xl shadow-[2px_2px_0px_#151515]">
              <Users className="w-3.5 h-3.5" />
              Quick Demo Access
            </div>
            <h2 className="font-display font-extrabold text-2xl text-[#151515] mt-3">
              Tap to Sign In Instantly
            </h2>
            <p className="text-xs font-semibold text-[#151515]/80 mt-1">
              Populates credentials and runs full server-side password verification and session creation.
            </p>

            <div className="mt-5 space-y-3">
              {DEMO_USERS.map((demo) => (
                <button
                  key={demo.email}
                  type="button"
                  disabled={loading}
                  onClick={() => handleQuickLogin(demo.email, demo.password)}
                  className={`nb-btn w-full text-left p-3.5 flex items-center justify-between gap-3 ${demo.color}`}
                >
                  <div className="min-w-0">
                    <div className="font-display font-extrabold text-sm truncate">{demo.label}</div>
                    <div className="font-mono text-[11px] opacity-85 truncate mt-0.5">
                      {demo.email} · {demo.password}
                    </div>
                  </div>
                  <span className="text-xs font-extrabold underline shrink-0">Login</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 bg-white border-2 border-[#151515] rounded-2xl p-3.5 text-xs font-semibold text-[#151515] flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#36DDA5] shrink-0" />
            <span>
              Try switching between <strong>Student 1</strong>, <strong>Student 2</strong>, and{' '}
              <strong>Admin</strong> to test requests, live chat, and moderation!
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
