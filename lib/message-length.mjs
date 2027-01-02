export const messageLimits = {
  contact: { min: 15, max: 3000 },
  careers: { min: 20, max: 2000 },
};

// Native maxlength counts every UTF-16 code unit. The server trims the
// message before validating the minimum. Neither check measures JSON bytes.
export function messageProgress(kind, value) {
  const { min, max } = messageLimits[kind];
  return {
    missing: Math.max(0, min - value.trim().length),
    remaining: Math.max(0, max - value.length),
  };
}

// Only change live text when crossing a threshold, in either direction.
export function messageAnnouncement(kind, { missing, remaining }) {
  if (remaining === messageLimits[kind].max) return "";
  const minimum = missing ? "Minimum non atteint." : "Minimum atteint.";
  if (!remaining) return missing
    ? "Limite atteinte. Retirez des espaces au début ou à la fin pour compléter le message."
    : "Minimum atteint. Limite de caractères atteinte.";
  if (remaining <= 20) return minimum + " Il reste au plus 20 caractères.";
  if (remaining <= 100) return minimum + " Il reste au plus 100 caractères.";
  return minimum;
}
