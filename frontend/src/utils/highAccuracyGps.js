/**
 * High-accuracy HTML5 Geolocation utility.
 * Collects multiple satellite/network fixes, rejects stale or coarse fallback spikes,
 * and computes an inverse-variance weighted centroid for sharper coordinate locks.
 */

export function haversineMeters(pointA, pointB) {
  if (!pointA || !pointB) return null;
  const lat1Num = Number(pointA.lat);
  const lng1Num = Number(pointA.lng);
  const lat2Num = Number(pointB.lat);
  const lng2Num = Number(pointB.lng);
  if (
    !Number.isFinite(lat1Num) ||
    !Number.isFinite(lng1Num) ||
    !Number.isFinite(lat2Num) ||
    !Number.isFinite(lng2Num)
  ) {
    return null;
  }

  const toRad = (x) => (x * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2Num - lat1Num);
  const dLng = toRad(lng2Num - lng1Num);
  const lat1 = toRad(lat1Num);
  const lat2 = toRad(lat2Num);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Compute inverse-variance weighted position from filtered samples.
 */
function combineBestSamples(samples) {
  if (!samples || samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a.accuracyMeters - b.accuracyMeters);
  const best = sorted[0];

  // Keep only samples within 2x accuracy of the sharpest reading (capped reasonably)
  const accuracyCutoff = Math.max(best.accuracyMeters * 2, best.accuracyMeters + 15);
  const selected = sorted.filter((s) => s.accuracyMeters <= accuracyCutoff).slice(0, 5);

  let weightSum = 0;
  let latSum = 0;
  let lngSum = 0;

  for (const s of selected) {
    const acc = Math.max(s.accuracyMeters, 3);
    const weight = 1 / (acc * acc);
    weightSum += weight;
    latSum += s.lat * weight;
    lngSum += s.lng * weight;
  }

  return {
    lat: Number((latSum / weightSum).toFixed(7)),
    lng: Number((lngSum / weightSum).toFixed(7)),
    accuracyMeters: Math.round(best.accuracyMeters),
    sampleCount: selected.length,
    timestamp: best.timestamp,
  };
}

/**
 * Acquire the sharpest GPS fix possible within `maxWaitMs`.
 * Resolves early once `targetAccuracyMeters` is reached.
 */
export function acquireBestGpsFix({
  targetAccuracyMeters = 20,
  maxWaitMs = 6000,
  staleAgeMs = 15000,
} = {}) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject({ code: 0, message: 'GPS geolocation is not supported on this device.' });
      return;
    }

    const samples = [];
    let settled = false;
    let watchId = null;
    let hardTimer = null;
    let settleTimer = null;

    const cleanup = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      if (hardTimer) clearTimeout(hardTimer);
      if (settleTimer) clearTimeout(settleTimer);
    };

    const finish = (fallbackError = null) => {
      if (settled) return;
      settled = true;
      cleanup();
      const combined = combineBestSamples(samples);
      if (combined) {
        resolve(combined);
      } else {
        reject(
          fallbackError || {
            code: 3,
            message: 'Unable to acquire a GPS fix within timeout.',
          }
        );
      }
    };

    hardTimer = setTimeout(() => finish(), maxWaitMs);

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const age = Date.now() - (pos.timestamp || Date.now());
        if (age > staleAgeMs && samples.length > 0) return;

        const sample = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy || 50),
          timestamp: pos.timestamp || Date.now(),
        };
        samples.push(sample);

        if (sample.accuracyMeters <= targetAccuracyMeters && !settleTimer) {
          // Give GPS radio 350ms to emit one more refined reading, then lock
          const delay = sample.accuracyMeters <= 12 ? 150 : 350;
          settleTimer = setTimeout(() => finish(), delay);
        }
      },
      (err) => {
        if (err?.code === 1) {
          finish(err);
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: maxWaitMs,
      }
    );
  });
}

/**
 * Filter continuous watchPosition updates so coarse Wi-Fi/cell spikes
 * cannot overwrite an active high-accuracy satellite lock.
 */
export function shouldAcceptGpsUpdate(prevFix, nextFix) {
  if (!nextFix || !Number.isFinite(nextFix.lat) || !Number.isFinite(nextFix.lng)) {
    return false;
  }
  if (!prevFix || !prevFix.timestamp) return true;

  const elapsedSec = Math.max(1, (Date.now() - prevFix.timestamp) / 1000);
  // Always replace stale locks (> 45s old)
  if (elapsedSec > 45) return true;

  const prevAcc = Number(prevFix.accuracyMeters || 9999);
  const nextAcc = Number(nextFix.accuracyMeters || 9999);

  // Reject sudden coarse accuracy regression while we hold a solid lock
  if (prevAcc <= 80 && nextAcc > Math.max(prevAcc * 2.5, 180)) {
    return false;
  }

  // Reject impossible teleportation jumps unless accuracy improved sharply
  const dist = haversineMeters(prevFix, nextFix);
  if (dist !== null) {
    const impliedSpeedMps = dist / elapsedSec;
    if (impliedSpeedMps > 55 && dist > 250 && nextAcc > prevAcc * 0.5) {
      return false;
    }
  }

  return true;
}

export function classifyGpsSignal(accuracyMeters, hasRealFix = true) {
  if (!hasRealFix || accuracyMeters == null) {
    return {
      label: 'Locking GPS...',
      tier: 'locking',
      badgeClass: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
      hint: 'Acquiring high-accuracy GPS fix...',
    };
  }

  const acc = Number(accuracyMeters);
  if (acc <= 20) {
    return {
      label: `Exact GPS (±${acc}m)`,
      tier: 'exact',
      badgeClass: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
      hint: '',
    };
  }
  if (acc <= 75) {
    return {
      label: `High GPS (±${acc}m)`,
      tier: 'high',
      badgeClass: 'bg-sky-500/15 text-sky-500 border-sky-500/30',
      hint: '',
    };
  }
  if (acc <= 300) {
    return {
      label: `Wi-Fi / Cell (±${acc}m)`,
      tier: 'medium',
      badgeClass: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
      hint: 'Move outdoors or enable High-Accuracy Location on your device for tighter GPS lock.',
    };
  }
  return {
    label: `Coarse Signal (±${acc}m)`,
    tier: 'coarse',
    badgeClass: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
    hint: 'Device is using coarse IP/network location instead of GPS satellites. Turn on Phone GPS / Location Services and tap Reverify GPS.',
  };
}

