import React, { useState } from 'react';
import { LogIn, ShieldCheck, X, CheckCircle2 } from 'lucide-react';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: {
    email: string;
    fullName: string;
    role: string;
    isDemoSession: boolean;
  } | null;
  onGoogleSignIn: () => Promise<void>;
  onContinueDemoSession?: () => Promise<void>;
  onSwitchToDemo?: () => Promise<void>;
}

/**
 * Split-layout textile manufacturing authentication screen / modal with a high-contrast
 * industrial textile backdrop overlay, Firebase Google Sign-In, and Evaluator Demo Workspace access.
 */
export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  user,
  onGoogleSignIn,
  onContinueDemoSession,
  onSwitchToDemo,
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  if (!isOpen) return null;

  const handleGoogle = async () => {
    setSubmitting(true);
    try {
      await onGoogleSignIn();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async () => {
    setSubmitting(true);
    try {
      const fn = onSwitchToDemo || onContinueDemoSession;
      if (fn) {
        await fn();
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ordermind-login-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1220]/75 backdrop-blur-xs p-4"
    >
      <div className="relative w-full max-w-4xl rounded-2xl overflow-hidden border border-[#E2E8F0] dark:border-[#293548] bg-[#FFFFFF] dark:bg-[#172235] shadow-2xl grid grid-cols-1 lg:grid-cols-12">
        {/* Left Column: Textile Manufacturing Hero Backdrop with Strong Contrast Overlay */}
        <div className="relative lg:col-span-6 min-h-[240px] lg:min-h-[460px] flex flex-col justify-between p-6 sm:p-8 text-white overflow-hidden">
          {!imgFailed ? (
            <img
              src="/images/textile-manufacturing-hero.webp"
              alt="Combed cotton Oxford fabric rolls and precision weaving looms inside textile factory"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#0B1220] via-[#101827] to-[#0F766E]" />
          )}
          {/* High-contrast dark translucent gradient overlay for guaranteed readability */}
          <div
            className="absolute inset-0 bg-gradient-to-t from-[#0B1220]/95 via-[#0B1220]/80 to-[#0B1220]/65"
            aria-hidden="true"
          />

          <div className="relative z-10 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#0F766E] text-white flex items-center justify-center font-display font-bold text-sm">
              OM
            </div>
            <div>
              <span className="font-display font-bold text-base tracking-tight text-white block leading-none">
                ORDERMIND
              </span>
              <span className="text-[11px] text-teal-300 block mt-0.5">
                Manufacturing Intelligence & Recovery
              </span>
            </div>
          </div>

          <div className="relative z-10 space-y-3 my-auto py-6">
            <div className="text-xs font-semibold tracking-wide text-teal-300">
              Textile & Batch Manufacturing Platform
            </div>
            <h2 className="text-2xl font-bold text-white tracking-tight leading-snug">
              Understand. Analyse. Recover.
            </h2>
            <p className="text-xs text-slate-200 leading-relaxed">
              Manage multi-material garment bills of materials, supplier fabric batches, row-locked
              material reservations, shared-batch delay propagation, and deterministic INR recovery
              scenarios.
            </p>
          </div>

          <div className="relative z-10 text-[11px] text-slate-300 flex items-center gap-2">
            <span>Cloud SQL PostgreSQL</span>
            <span aria-hidden="true">·</span>
            <span>Row-Locked Inventory Ledger</span>
            <span aria-hidden="true">·</span>
            <span>Server-Side Gemini AI</span>
          </div>
        </div>

        {/* Right Column: Workspace Authentication & Session Selector */}
        <div className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-between bg-[#FFFFFF] dark:bg-[#172235]">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3
                id="ordermind-login-title"
                className="text-lg font-bold text-[#172B4D] dark:text-[#F1F5F9]"
              >
                Workspace Authentication
              </h3>
              <p className="text-xs text-[#64748B] dark:text-[#A7B4C7] mt-0.5">
                Sign in with Firebase Authentication or evaluate the pre-seeded textile
                manufacturing workspace.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close workspace authentication dialog"
              className="p-1.5 rounded-lg text-[#64748B] hover:text-[#172B4D] dark:text-[#A7B4C7] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-4 my-6">
            {user && (
              <div className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-[#293548] bg-[#F5F7FA] dark:bg-[#111827] space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#172B4D] dark:text-[#F1F5F9] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80]" />
                    Active Session: {user.fullName}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[#0F766E] dark:text-[#2DD4BF]">
                    Role: {user.role}
                  </span>
                </div>
                <div className="text-[11px] text-[#64748B] dark:text-[#A7B4C7]">
                  {user.email} ·{' '}
                  {user.isDemoSession
                    ? 'Synthetic Evaluator Workspace'
                    : 'Isolated Firebase Organization'}
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogle}
              className="w-full py-3 px-4 rounded-xl text-xs font-semibold text-white bg-[#0F766E] hover:bg-teal-800 transition-colors flex items-center justify-center gap-2 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-50"
            >
              <LogIn className="w-4 h-4" />
              Sign in with Google (Firebase Auth)
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={handleDemo}
              className="w-full py-3 px-4 rounded-xl text-xs font-semibold text-[#172B4D] dark:text-[#F1F5F9] bg-[#F5F7FA] dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#293548] hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4 text-[#0F766E] dark:text-[#2DD4BF]" />
              Continue with Synthetic Textile Demo Workspace
            </button>
          </div>

          <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#293548] text-[11px] text-[#64748B] dark:text-[#A7B4C7]">
            Every workspace is isolated server-side in PostgreSQL by <code className="font-mono-tabular">organization_id</code>.
          </div>
        </div>
      </div>
    </div>
  );
};
