import { useState } from 'react';
import { signInWithGoogle } from '../lib/firebase.ts';

interface LoginViewProps {
  onSignedIn: () => void;
}

export function LoginView({ onSignedIn }: LoginViewProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
      onSignedIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete sign-in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white">
      {/* Left editorial warehouse panel */}
      <div className="relative hidden lg:flex lg:col-span-7 bg-nexora-navy overflow-hidden items-end">
        {!imgFailed ? (
          <img
            src="/src/assets/images/nexora_warehouse_hero_1798117982188.jpg"
            alt="Modern high-bay automotive spare parts distribution warehouse in Dubai"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-80"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-nexora-navy via-nexora-deep to-nexora-ocean" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#021622]/95 via-[#042336]/55 to-[#056674]/25" />
        <div className="relative z-10 p-12 max-w-2xl text-white">
          <div className="text-xs font-semibold tracking-wider uppercase text-[#66e0d5] mb-3">
            One Platform · One Database · One Source of Truth
          </div>
          <h1 className="font-display text-4xl font-semibold leading-tight text-balance mb-4">
            Unified Business Operations for Inventory-Led Enterprises
          </h1>
          <p className="text-slate-200/90 text-base leading-relaxed">
            Immutable stock ledger, FIFO cost layers, multi-warehouse transfers, procurement, sales fulfillment, freight tracking, and executive intelligence connected over a single PostgreSQL source of truth.
          </p>
        </div>
      </div>

      {/* Right clean sign-in panel */}
      <div className="lg:col-span-5 flex flex-col justify-center px-8 sm:px-14 py-12 bg-white">
        <div className="w-full max-w-md mx-auto">
          <div className="mb-8 flex justify-center">
            <img
              src="/assets/aistudio/NEXORA_LOGO_838f0eca.jpg"
              alt="NEXORA — Business Intelligence Suite"
              className="h-32 sm:h-36 w-auto max-w-full object-contain"
            />
          </div>

          <div className="bg-nexora-canvas/70 border border-nexora-border rounded-xl p-8">
            <h2 className="font-display text-xl font-semibold text-nexora-navy mb-2">
              Sign in to workspace
            </h2>
            <p className="text-sm text-slate-600 mb-6 leading-relaxed">
              Authenticate with your authorized Google account to access XYZ Automotive Parts LLC operations, ledger controls, and analytics.
            </p>

            {error && (
              <div className="mb-5 p-3 rounded-md bg-red-50 border border-red-200 text-sm text-red-700">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleSignIn}
              disabled={loading}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 bg-nexora-navy text-white text-sm font-medium rounded-md hover:bg-nexora-navy-hover transition-colors disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#fff" d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.5c-.2 1.2-.9 2.3-2 3v2.5h3.2c1.9-1.7 3.1-4.3 3.1-7.3z" />
                <path fill="#99f6e4" d="M12 22c2.7 0 5-.9 6.7-2.5l-3.2-2.5c-.9.6-2.1 1-3.5 1-2.7 0-4.9-1.8-5.7-4.2H3v2.6C4.7 19.8 8.1 22 12 22z" />
                <path fill="#5eead4" d="M6.3 13.8c-.2-.6-.3-1.2-.3-1.8s.1-1.2.3-1.8V7.6H3C2.4 8.9 2 10.4 2 12s.4 3.1 1 4.4l3.3-2.6z" />
                <path fill="#ccfbf1" d="M12 6c1.5 0 2.8.5 3.9 1.5l2.9-2.9C17 2.9 14.7 2 12 2 8.1 2 4.7 4.2 3 7.6l3.3 2.6C7.1 7.8 9.3 6 12 6z" />
              </svg>
              <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
            </button>

            <div className="mt-6 pt-5 border-t border-nexora-border text-xs text-slate-500 space-y-1.5">
              <div>Role-based access controls enforced server-side.</div>
              <div>Demo automotive spare-parts dataset pre-loads on first sign-in and is clearly tagged.</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
