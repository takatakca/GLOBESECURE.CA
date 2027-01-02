export function chooseService(options, pair, index, key) {
  if ((index !== 0 && index !== 1) || pair.includes(key) ||
      !options.some(option => option.key === key)) return pair;
  return pair.map((current, i) => i === index ? key : current);
}
