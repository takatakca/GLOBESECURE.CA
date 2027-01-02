export const fieldLimits = Object.freeze({
  name: 100, email: 254, organization: 120, phone: 35, city: 120
});

export function fieldTooLong(name, value) {
  return value.trim().length > fieldLimits[name];
}
