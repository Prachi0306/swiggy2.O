import React, { useEffect, useRef, useState } from 'react';
import { Check, MapPin, Navigation, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

import { StudentLocation } from '../../types';

const SEEDED_DEFAULT_AREA_LABELS = new Set([
  'Narmada Residency PG, Kolar Rd',
  'Maple Shared Apartments, Bawadiya',
  'Shantiniketan Rented Flats, Neelbad',
  'IIIT Study Circle — Kolar Rd Phase 2',
  'MP Nagar Zone II (Opposite Corridor)',
]);

function getInitialCustomInput(label: string, locations: StudentLocation[]): string {
  const trimmed = label.trim();
  if (!trimmed) return '';
  const isPresetDefault = locations.some(
    (loc) => loc.name === trimmed || loc.clusterName === trimmed
  );
  if (isPresetDefault || SEEDED_DEFAULT_AREA_LABELS.has(trimmed)) {
    return '';
  }
  return trimmed;
}

interface LocationModalProps {
  open: boolean;
  onClose: () => void;
}

export const LocationModal: React.FC<LocationModalProps> = ({ open, onClose }) => {
  const { locations, currentLocation, customLocationLabel, updateLocation } = useApp();
  const [selectedId, setSelectedId] = useState(currentLocation.id);
  const [customText, setCustomText] = useState(() =>
    getInitialCustomInput(customLocationLabel, locations)
  );
  const [saving, setSaving] = useState(false);
  const wasOpenRef = useRef(false);

  // Sync form fields only when modal transitions open so background polling never overwrites active typing
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setSelectedId(currentLocation.id);
      setCustomText(getInitialCustomInput(customLocationLabel, locations));
    }
    wasOpenRef.current = open;
  }, [open, currentLocation.id, customLocationLabel, locations]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await updateLocation(selectedId, customText.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-4">
      <div className="bg-white rounded-2xl border border-[#F0E6DC] shadow-xl max-w-md w-full max-h-[90vh] overflow-y-auto p-4 sm:p-5 animate-fade-up">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#FFF2E6] flex items-center justify-center text-[#FC8019]">
              <MapPin className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#242424]">
                Student Accommodation Area
              </h2>
              <p className="text-xs text-[#686868]">
                Only your approximate cluster is visible to nearby students
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#686868] hover:bg-[#FFF9F3]"
            aria-label="Close location modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <div className="space-y-2">
            {locations.map((loc) => {
              const active = selectedId === loc.id;
              return (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(loc.id);
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-all flex items-start justify-between gap-2 ${
                    active
                      ? 'border-[#FC8019] bg-[#FFF9F3]'
                      : 'border-[#F0E6DC] hover:border-[#FC8019]/50 bg-white'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#242424]">
                        {loc.clusterName}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                          loc.isDistantOutlier
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-[#FFF2E6] text-[#E96B10]'
                        }`}
                      >
                        {loc.accommodationLabel}
                      </span>
                    </div>
                    <p className="text-xs text-[#686868] mt-0.5">{loc.name}</p>
                  </div>
                  {active && (
                    <span className="w-5 h-5 rounded-full bg-[#FC8019] text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="pt-1">
            <label className="block text-xs font-semibold text-[#242424] mb-1">
              Editable display area name (demo)
            </label>
            <div className="relative">
              <Navigation className="w-4 h-4 text-[#686868] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
                placeholder="e.g. Bawadiya Kalan — Shared Apartments"
                className="w-full pl-9 pr-3 py-2 text-sm text-[#242424] placeholder:text-gray-400 rounded-xl border border-[#F0E6DC] focus:outline-none focus:border-[#FC8019]"
              />
            </div>
            <p className="text-[11px] text-[#686868] mt-1">
              Your display area may be visible to nearby students. Do not enter flat or room numbers.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-semibold text-[#686868] hover:text-[#242424] rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold bg-[#FC8019] hover:bg-[#E96B10] disabled:opacity-60 text-white rounded-xl transition-colors"
            >
              {saving ? 'Saving...' : 'Save Area'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
