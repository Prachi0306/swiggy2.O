import React, { useState } from 'react';
import {
  Info,
  Lock,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LocationModal } from '../components/layout/LocationModal';

export const ProfilePage: React.FC = () => {
  const {
    profile,
    currentLocation,
    customLocationLabel,
    updateProfile,
    resetDemo,
  } = useApp();
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [nameInput, setNameInput] = useState(profile.name);

  const handleNameSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (nameInput.trim()) {
      updateProfile({ name: nameInput.trim() });
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl font-extrabold text-[#242424]">
          Student Profile &amp; Preferences
        </h1>
        <p className="text-sm text-[#686868]">
          Manage your accommodation cluster, matching preference, and privacy controls.
        </p>
      </div>

      {/* Student Identity Card */}
      <div className="bg-white rounded-3xl border border-[#F0E6DC] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div
            className="w-14 h-14 rounded-2xl text-white text-xl font-extrabold flex items-center justify-center shrink-0"
            style={{ backgroundColor: profile.avatarColor }}
          >
            {profile.initials}
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-[#242424]">{profile.name}</h2>
            <p className="text-xs font-semibold text-[#16834A] inline-flex items-center gap-1 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{profile.trustGroup} · Verified Student Demo Profile</span>
            </p>
            <p className="text-xs text-[#686868] mt-1">
              {currentLocation.clusterName} ({currentLocation.accommodationLabel})
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setLocModalOpen(true)}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#F0E6DC] bg-[#FFF9F3] hover:border-[#FC8019] text-xs font-bold text-[#242424]"
        >
          <MapPin className="w-3.5 h-3.5 text-[#FC8019]" />
          <span>Change Area ({customLocationLabel.split('—')[0].trim()})</span>
        </button>
      </div>

      {/* Editable Display Name */}
      <form
        onSubmit={handleNameSave}
        className="bg-white rounded-2xl border border-[#F0E6DC] p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3"
      >
        <div className="flex-1">
          <label
            htmlFor="student-display-name"
            className="block text-xs font-bold text-[#242424] mb-1.5"
          >
            Display Name
          </label>
          <input
            id="student-display-name"
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Enter your name"
            className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#F0E6DC] focus:outline-none focus:border-[#FC8019]"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-xs font-bold shrink-0"
        >
          Update Name
        </button>
      </form>

      {/* Matching & Privacy Settings */}
      <div className="bg-white rounded-2xl border border-[#F0E6DC] p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[#FC8019]" />
          <h3 className="text-sm font-bold text-[#242424]">
            Default Matching Preference
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => updateProfile({ defaultPreference: 'trusted_first' })}
            className={`p-3.5 rounded-xl border text-left transition-all ${
              profile.defaultPreference === 'trusted_first'
                ? 'border-[#16834A] bg-emerald-50/70'
                : 'border-[#F0E6DC] bg-white'
            }`}
          >
            <p className="text-xs font-extrabold text-[#242424]">
              Trusted Circle First
            </p>
            <p className="text-[11px] text-[#686868] mt-0.5">
              Prioritise same PG, apartment, or known student circle requests.
            </p>
          </button>

          <button
            type="button"
            onClick={() => updateProfile({ defaultPreference: 'nearby_all' })}
            className={`p-3.5 rounded-xl border text-left transition-all ${
              profile.defaultPreference === 'nearby_all'
                ? 'border-[#FC8019] bg-[#FFF2E6]'
                : 'border-[#F0E6DC] bg-white'
            }`}
          >
            <p className="text-xs font-extrabold text-[#242424]">
              Nearby Students
            </p>
            <p className="text-[11px] text-[#686868] mt-0.5">
              Match with any compatible student in nearby PGs or rented flats.
            </p>
          </button>
        </div>

        <div className="pt-3 border-t border-[#F0E6DC] space-y-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#16834A]" />
            <h3 className="text-sm font-bold text-[#242424]">Privacy Settings</h3>
          </div>

          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FFF9F3] border border-[#F0E6DC] cursor-pointer">
            <div>
              <p className="text-xs font-bold text-[#242424]">
                Share approximate cluster area only
              </p>
              <p className="text-[11px] text-[#686868]">
                Other students see &ldquo;{currentLocation.clusterName}&rdquo; instead of your street address.
              </p>
            </div>
            <input
              type="checkbox"
              checked={profile.shareApproximateAreaOnly}
              onChange={(e) =>
                updateProfile({ shareApproximateAreaOnly: e.target.checked })
              }
              className="w-4 h-4 accent-[#FC8019]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FFF9F3] border border-[#F0E6DC] cursor-pointer">
            <div>
              <p className="text-xs font-bold text-[#242424]">
                Hide exact flat / room number
              </p>
              <p className="text-[11px] text-[#686868]">
                Only the delivery partner sees your exact drop-off instructions upon dispatch.
              </p>
            </div>
            <input
              type="checkbox"
              checked={profile.hideExactFlatNumber}
              onChange={(e) =>
                updateProfile({ hideExactFlatNumber: e.target.checked })
              }
              className="w-4 h-4 accent-[#FC8019]"
            />
          </label>
        </div>
      </div>

      {/* Prototype Transparency & Demo Reset */}
      <div className="bg-white rounded-2xl border border-[#F0E6DC] p-5 space-y-4">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[#FC8019] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[#242424]">
              Prototype Assumptions &amp; Demo Controls
            </h3>
            <p className="text-xs text-[#686868] leading-relaxed">
              This interactive prototype demonstrates customer-initiated matching for Swiggy Food for Thought 2.0. Restaurants, menus, rider dispatch, route feasibility, and payments are simulated with deterministic demo data. Savings shown are illustrative estimates and depend on route feasibility and final confirmation.
            </p>
          </div>
        </div>

        <div className="pt-2 border-t border-[#F0E6DC] flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#242424]">
              Reset Hackathon Demo State
            </p>
            <p className="text-[11px] text-[#686868]">
              Restores initial student requests, carts, and sample orders for a clean walkthrough.
            </p>
          </div>
          <button
            type="button"
            onClick={resetDemo}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#242424] hover:bg-black text-white text-xs font-bold transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Demo</span>
          </button>
        </div>
      </div>

      <LocationModal open={locModalOpen} onClose={() => setLocModalOpen(false)} />
    </div>
  );
};
