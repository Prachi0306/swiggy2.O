import React, { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Navbar } from './Navbar';
import { MobileNav } from './MobileNav';
import { ToastContainer } from '../common/ToastContainer';
import { JudgeDemoDrawer } from '../common/JudgeDemoDrawer';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [demoOpen, setDemoOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#FFF9F3] text-[#242424]">
      <Navbar />
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 pt-5 pb-28 lg:pb-12">
        {children}
      </main>
      <footer className="border-t border-[#F0E6DC] bg-white/70 py-4 px-4 pb-20 lg:pb-4">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-[#686868]">
          <span>
            Nearby Shared Delivery — Interactive Prototype for Swiggy Food for Thought 2.0 (Not an official Swiggy service).
          </span>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline">
              Simulated rider dispatch &amp; mock payments.
            </span>
            <button
              type="button"
              onClick={() => setDemoOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFF2E6] hover:bg-[#FFE6CE] text-[#E96B10] font-bold transition-colors"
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
