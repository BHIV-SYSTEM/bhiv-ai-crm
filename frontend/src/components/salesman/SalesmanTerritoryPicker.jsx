import React, { useState } from 'react';
import { MapPin, Plus, X, Crosshair } from 'lucide-react';
import { MapContainer, TileLayer, Marker, Circle, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { cn } from '@/utils/helpers';

const TERRITORY_PIN = L.divIcon({
  className: '',
  html: `<div style="width:30px;height:30px;background:#2563eb;border-radius:50%;border:3px solid white;box-shadow:0 4px 12px rgba(37,99,235,0.75);display:flex;align-items:center;justify-content:center;">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
  </div>`,
  iconSize: [30, 30],
  iconAnchor: [15, 30],
});

function MapClickSetter({ onPick }) {
  useMapEvents({
    click: (e) => {
      onPick({
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
      });
    },
  });
  return null;
}

/**
 * Reusable territory & area-location selector for Salesman accounts.
 * Used when creating/editing salesmen in Users.jsx and reassigning areas in SalesmanTracking.jsx.
 */
export const SalesmanTerritoryPicker = ({
  assignedAreas = [],
  territoryLocation = {},
  availableAreas = [],
  onChange,
  compact = false,
}) => {
  const [customAreaInput, setCustomAreaInput] = useState('');
  const [showMapPicker, setShowMapPicker] = useState(!compact);

  const loc = {
    label: territoryLocation?.label || '',
    lat: territoryLocation?.lat ?? '',
    lng: territoryLocation?.lng ?? '',
    radiusKm: territoryLocation?.radiusKm ?? 5,
  };

  const hasCoords =
    loc.lat !== '' &&
    loc.lng !== '' &&
    Number.isFinite(Number(loc.lat)) &&
    Number.isFinite(Number(loc.lng));

  const mapCenter = hasCoords
    ? [Number(loc.lat), Number(loc.lng)]
    : availableAreas[0]?.lat && availableAreas[0]?.lng
      ? [availableAreas[0].lat, availableAreas[0].lng]
      : [19.1136, 72.8697];

  const emitChange = (nextAreas, nextLoc) => {
    onChange({
      assignedAreas: nextAreas,
      territoryLocation: nextLoc,
    });
  };

  const toggleAreaChip = (areaObj) => {
    const areaName = areaObj.area;
    const exists = assignedAreas.some(
      (a) => a.toLowerCase() === areaName.toLowerCase()
    );
    const nextAreas = exists
      ? assignedAreas.filter((a) => a.toLowerCase() !== areaName.toLowerCase())
      : [...assignedAreas, areaName];

    // Populate base location from the area's first shop coordinates when adding
    let nextLoc = { ...loc };
    if (!exists && areaObj.lat && areaObj.lng) {
      nextLoc = {
        ...nextLoc,
        label: nextLoc.label || areaName,
        lat: nextLoc.lat || areaObj.lat,
        lng: nextLoc.lng || areaObj.lng,
      };
    }

    emitChange(nextAreas, nextLoc);
  };

  const addCustomArea = () => {
    const parts = customAreaInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;

    const existingLower = new Set(assignedAreas.map((a) => a.toLowerCase()));
    const nextAreas = [...assignedAreas];
    for (const p of parts) {
      if (!existingLower.has(p.toLowerCase())) {
        existingLower.add(p.toLowerCase());
        nextAreas.push(p);
      }
    }
    const nextLoc = {
      ...loc,
      label: loc.label || parts[0],
    };
    setCustomAreaInput('');
    emitChange(nextAreas, nextLoc);
  };

  const removeArea = (areaName) => {
    emitChange(
      assignedAreas.filter((a) => a !== areaName),
      loc
    );
  };

  const updateLocField = (field, val) => {
    emitChange(assignedAreas, { ...loc, [field]: val });
  };

  return (
    <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-emerald-500 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-foreground">
              Assigned Sales Area &amp; Location
            </p>
            <p className="text-[11px] text-muted-foreground">
              Assign specific zones so this salesman sees shops in their territory (leave empty for all company shops).
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowMapPicker((v) => !v)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted text-[11px] font-medium text-foreground transition"
        >
          <Crosshair className="w-3.5 h-3.5 text-primary" />
          {showMapPicker ? 'Hide Map Picker' : 'Pick Location on Map'}
        </button>
      </div>

      {/* Selected Area Badges */}
      {assignedAreas.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {assignedAreas.map((area) => (
            <span
              key={area}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-medium"
            >
              {area}
              <button
                type="button"
                onClick={() => removeArea(area)}
                className="hover:text-rose-500 transition-colors"
                aria-label={`Remove area ${area}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Company PDF Areas Quick Chips */}
      {availableAreas.length > 0 && (
        <div>
          <p className="text-[11px] font-medium text-muted-foreground mb-1.5">
            Available Ledger Areas (click to assign / toggle):
          </p>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
            {availableAreas.map((areaObj) => {
              const selected = assignedAreas.some(
                (a) => a.toLowerCase() === areaObj.area.toLowerCase()
              );
              return (
                <button
                  key={areaObj.area}
                  type="button"
                  onClick={() => toggleAreaChip(areaObj)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg border text-[11px] font-medium transition',
                    selected
                      ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                      : 'bg-background border-border text-muted-foreground hover:text-foreground hover:border-primary/40'
                  )}
                >
                  {areaObj.area} ({areaObj.count})
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Custom Area Add Input */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={customAreaInput}
          onChange={(e) => setCustomAreaInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addCustomArea();
            }
          }}
          placeholder="Add custom area(s), e.g. Andheri West, Bandra"
          className="flex-1 h-9 px-3 rounded-lg border border-input bg-background text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <button
          type="button"
          onClick={addCustomArea}
          className="h-9 px-3 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium text-foreground inline-flex items-center gap-1 shrink-0 transition"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Area
        </button>
      </div>

      {/* Location Hub & Radius Coordinates */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-medium text-muted-foreground mb-1">
            Area Location Name
          </label>
          <input
            type="text"
            value={loc.label}
            onChange={(e) => updateLocField('label', e.target.value)}
            placeholder="e.g. Vile Parle West Zone"
            className="w-full h-9 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-muted-foreground mb-1">
            Latitude
          </label>
          <input
            type="number"
            step="any"
            value={loc.lat}
            onChange={(e) => updateLocField('lat', e.target.value)}
            placeholder="19.1045"
            className="w-full h-9 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-muted-foreground mb-1">
            Longitude
          </label>
          <input
            type="number"
            step="any"
            value={loc.lng}
            onChange={(e) => updateLocField('lng', e.target.value)}
            placeholder="72.8385"
            className="w-full h-9 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] text-muted-foreground">
          Radius when matching by GPS pin: <strong>{loc.radiusKm} km</strong>
        </span>
        <input
          type="range"
          min={1}
          max={25}
          step={0.5}
          value={loc.radiusKm}
          onChange={(e) => updateLocField('radiusKm', Number(e.target.value))}
          className="w-36 accent-primary"
        />
      </div>

      {showMapPicker && (
        <div className="rounded-xl overflow-hidden border border-border/80 h-44 relative isolate z-0">
          <MapContainer
            center={mapCenter}
            zoom={13}
            scrollWheelZoom={false}
            style={{ height: '100%', width: '100%', zIndex: 0 }}
          >
            <TileLayer
              attribution='&copy; OpenStreetMap'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapClickSetter
              onPick={({ lat, lng }) =>
                emitChange(assignedAreas, { ...loc, lat, lng })
              }
            />
            {hasCoords && (
              <>
                <Marker position={[Number(loc.lat), Number(loc.lng)]} icon={TERRITORY_PIN} />
                <Circle
                  center={[Number(loc.lat), Number(loc.lng)]}
                  radius={(Number(loc.radiusKm) || 5) * 1000}
                  pathOptions={{
                    color: '#2563eb',
                    fillColor: '#2563eb',
                    fillOpacity: 0.14,
                    weight: 1.5,
                  }}
                />
              </>
            )}
          </MapContainer>
          <div className="absolute bottom-2 left-2 z-[400] bg-slate-900/85 text-white text-[10px] px-2 py-1 rounded-md pointer-events-none">
            Click anywhere on map to update territory pin
          </div>
        </div>
      )}
    </div>
  );
};

export default SalesmanTerritoryPicker;

