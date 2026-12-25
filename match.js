// Suburb matching. No screens and no stored state: answers in, results out.
// Limits (rent, train time) decide who is in. Wishes (beach, feel) decide the order.
export const NEAR_RENT = 0.1; // up to 10% over the rent limit is "just over"
export const NEAR_TRAIN = 10; // up to 10 minutes over the train limit is "just over"

export const monthly = (weekly) => Math.round((weekly * 52) / 12);

const trainMinutes = (s) => (s.train && Number.isFinite(s.train.minutes) ? s.train.minutes : null);

// answers: { home: 'unit2'|'house3'|'house4', maxRent, maxTrain: number|null, wishes: ['coastal'|'lively'|'quiet'] }
export function assess(suburb, answers) {
  const rent = suburb.rent[answers.home];
  if (rent == null) return null;
  const train = trainMinutes(suburb);
  const checks = [{ key: 'rent', limit: true, ok: rent <= answers.maxRent, by: answers.maxRent - rent }];
  if (answers.maxTrain != null) {
    checks.push({ key: 'train', limit: true, ok: train != null && train <= answers.maxTrain, by: train == null ? null : answers.maxTrain - train });
  }
  for (const wish of answers.wishes ?? []) {
    checks.push({ key: wish, limit: false, ok: wish === 'coastal' ? suburb.coastal : suburb.feel === wish });
  }
  return { suburb, rent, train, checks, met: checks.filter((c) => c.ok).length, of: checks.length };
}

function justOver(result, answers) {
  const missed = result.checks.filter((c) => c.limit && !c.ok);
  if (missed.length !== 1) return false;
  const [m] = missed;
  if (m.by == null) return false;
  return m.key === 'rent' ? -m.by <= answers.maxRent * NEAR_RENT : -m.by <= NEAR_TRAIN;
}

const order = (answers) => (a, b) =>
  b.met - a.met ||
  (answers.maxTrain != null ? a.train - b.train : 0) ||
  a.rent - b.rent ||
  a.suburb.id.localeCompare(b.suburb.id);

export function match(suburbs, answers) {
  const known = suburbs.map((s) => assess(s, answers)).filter(Boolean);
  const inLimits = (r) => r.checks.every((c) => !c.limit || c.ok);
  return {
    matches: known.filter(inLimits).sort(order(answers)),
    near: known.filter((r) => justOver(r, answers)).sort(order(answers)),
    noRentData: suburbs.filter((s) => s.rent[answers.home] == null),
  };
}

export const countInRent = (suburbs, home, maxRent) =>
  suburbs.filter((s) => s.rent[home] != null && s.rent[home] <= maxRent).length;

// One very dear suburb stretches a plain slider so far that every other rent is squeezed into its
// start. Then the first half of the slider ends near the middle suburb instead. Null: no need.
export function bend(suburbs, home, min, max) {
  const rents = suburbs.map((s) => s.rent[home]).filter((r) => r != null).sort((a, b) => a - b);
  const middle = Math.ceil(rents[Math.floor(rents.length / 2)] / 100) * 100;
  return middle > min && (min + max) / 2 > middle * 1.25 ? middle : null;
}
export const SLIDER = 1000; // slider positions, 0 to 1000
export function toPosition(rent, { min, mid, max }) {
  const m = mid ?? (min + max) / 2, half = SLIDER / 2;
  return rent <= m ? ((rent - min) / (m - min)) * half : half + ((rent - m) / (max - m)) * half;
}
export function toRent(position, { min, mid, max }) {
  const m = mid ?? (min + max) / 2, half = SLIDER / 2;
  const rent = position <= half ? min + (position / half) * (m - min) : m + ((position - half) / half) * (max - m);
  return Math.min(max, Math.max(min, Math.round(rent / 10) * 10));
}

export function rentRange(suburbs, home) {
  const rents = suburbs.map((s) => s.rent[home]).filter((r) => r != null);
  return { min: Math.min(...rents), max: Math.max(...rents) };
}

// For an empty result: the smallest single change that gives at least one match.
export function easiestChange(suburbs, answers) {
  const options = [];
  for (const s of suburbs) {
    const r = assess(s, answers);
    if (!r) continue;
    const missed = r.checks.filter((c) => c.limit && !c.ok);
    if (missed.length !== 1 || missed[0].by == null) continue;
    const { key } = missed[0];
    options.push(key === 'rent' ? { key, to: r.rent, cost: -missed[0].by / answers.maxRent } : { key, to: r.train, cost: -missed[0].by / answers.maxTrain });
  }
  return options.sort((a, b) => a.cost - b.cost)[0] ?? null;
}
