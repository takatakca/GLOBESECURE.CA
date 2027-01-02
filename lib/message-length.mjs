export const messageLimits = {
  contact: { min: 15, max: 3000 },
  careers: { min: 20, max: 2000 },
};

// Both validators count UTF-16 units after trimming. The serialized request
// has a separate byte budget. Never cut the text to fit either limit.
export function messageProgress(kind, value) {
  const { min, max } = messageLimits[kind];
  const length = value.trim().length;
  return {
    missing: Math.max(0, min - length),
    remaining: Math.max(0, max - length),
    excess: Math.max(0, length - max),
  };
}

// Only change live text when crossing a threshold, in either direction.
export function messageAnnouncement(kind, { missing, remaining, excess }) {
  if (remaining === messageLimits[kind].max) return "";
  if (excess) return "Limite dépassée. Raccourcissez le texte avant de l’envoyer.";
  const minimum = missing ? "Minimum non atteint." : "Minimum atteint.";
  if (!remaining) return "Minimum atteint. Limite de caractères atteinte.";
  if (remaining <= 20) return minimum + " Il reste au plus 20 caractères.";
  if (remaining <= 100) return minimum + " Il reste au plus 100 caractères.";
  return minimum;
}
