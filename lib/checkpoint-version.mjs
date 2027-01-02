// Keep all six PostgreSQL fractional digits. A JavaScript Date is only
// used to reject impossible calendar values, never as the version itself.
export function validCheckpointVersion(value) {
  if (typeof value !== "string" || value.startsWith("0000-") ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(value)) return false;
  const milliseconds = value.slice(0, 23) + "Z";
  const time = Date.parse(milliseconds);
  return Number.isFinite(time) && new Date(time).toISOString() === milliseconds;
}

// An unrelated directory page says nothing about this receipt. Once the
// point is seen with another version, discard the one-time code for good.
export function reconcileCheckpointReceipt(receipt, checkpoints) {
  if (!receipt?.code) return receipt;
  const point = checkpoints.find(item => item.id === receipt.id);
  if (point && (!point.active || point.version !== receipt.version || point.site_id !== receipt.site_id ||
      point.label !== receipt.label)) return { outdated: true };
  if (point && (point.site_active !== receipt.site_active || point.site_name !== receipt.site_name)) {
    return { ...receipt, site_active: point.site_active, site_name: point.site_name };
  }
  return receipt;
}
