import React, { useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Navbar } from './Navbar';
import { MobileNav } from './MobileNav';
import { ToastContainer } from '../common/ToastContainer';
import { JudgeDemoDrawer } from '../common/JudgeDemoDrawer';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    connectionStatus,
    connectionError,
    isInitialLoading,
    isServerReady,
    refreshAll,
  } = useApp();
  const [demoOpen, setDemoOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#FFF9F3] text-[#242424]">
      <Navbar />

      {/* Non-blocking wake indicator while initial server sync runs in background */}
      {isInitialLoading && (
        <div className="bg-[#FFF2E6] border-b border-[#FC8019]/30 py-2">
          <div className="app-container flex items-center gap-2 type-card-meta text-[#E96B10] font-semibold">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>
              Connecting to live Shared Delivery server — you can browse restaurants while live requests sync...
            </span>
          </div>
        </div>
      )}

      {/* Explicit backend connection failure state — never silently falls back to mock data */}
      {connectionStatus === 'error' && (
        <div className="bg-red-50 border-b border-red-200 py-3">
          <div className="app-container flex flex-col sm:flex-row sm:items-center justify-between gap-2 type-card-meta">
            <div className="flex items-start gap-2 text-red-800">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Demo Backend Connection Lost: </span>
                <span>{connectionError || 'Unable to reach API server.'}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void refreshAll()}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white type-btn font-bold shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Connection</span>
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 app-container pt-5 sm:pt-6 pb-36 lg:pb-12">
        {children}
      </main>

      <footer className="border-t border-[#F0E6DC] bg-white/70 py-4 pb-36 lg:pb-4">
        <div className="app-container flex flex-wrap items-center justify-between gap-3 type-card-meta text-[#686868]">
          <span>
            Nearby Shared Delivery — Interactive Multi-User Prototype for Swiggy Food for Thought 2.0.
          </span>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline">
              Live SQLite persistence · 2.5s sync polling.
            </span>
            <button
              type="button"
              disabled={!isServerReady}
              onClick={() => setDemoOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FFF2E6] hover:bg-[#FFE6CE] disabled:opacity-50 text-[#E96B10] type-btn font-bold transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Judge Scenario Controls</span>
            </button>
          </div>
        </div>
      </footer>
      <MobileNav />
      <ToastContainer />
      <JudgeDemoDrawer open={demoOpen} onClose={() => setDemoOpen(false)} />
    </div>
  );
};
