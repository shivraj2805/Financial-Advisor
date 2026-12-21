/**
 * Lightweight per-user TTL & transaction-signature cache for Expense Intelligence
 * and Gemini AI explanations. Automatically invalidates whenever a user's
 * transactions or intelligence preferences change.
 */

const DEFAULT_COMPUTE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const DEFAULT_AI_TTL_MS = 10 * 60 * 1000; // 10 minutes

const store = new Map();

function buildCacheKey(userId, namespace, signature = '') {
  return `${String(userId)}::${namespace}::${signature}`;
}

function getCached(userId, namespace, signature) {
  const key = buildCacheKey(userId, namespace, signature);
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(userId, namespace, signature, value, ttlMs = DEFAULT_COMPUTE_TTL_MS) {
  const key = buildCacheKey(userId, namespace, signature);
  store.set(key, {
    value,
    expiresAt: Date.now() + ttlMs
  });

  // Cap total entries cleanly in memory
  if (store.size > 500) {
    const oldestKey = store.keys().next().value;
    if (oldestKey) store.delete(oldestKey);
  }
}

function invalidateUserCache(userId) {
  const prefix = `${String(userId)}::`;
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}

module.exports = {
  DEFAULT_COMPUTE_TTL_MS,
  DEFAULT_AI_TTL_MS,
  getCached,
  setCached,
  invalidateUserCache
};
