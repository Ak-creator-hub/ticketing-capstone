export function createClock(initialTime = Date.now()) {
  let currentTime = normalizeTime(initialTime);

  return {
    now() {
      return currentTime;
    },
    set(value) {
      currentTime = normalizeTime(value);
      return currentTime;
    },
    advance(milliseconds) {
      if (!Number.isFinite(milliseconds)) {
        throw new TypeError('Clock advance must be a finite number of milliseconds.');
      }
      currentTime += milliseconds;
      return currentTime;
    }
  };
}

export const systemClock = Object.freeze({ now: () => Date.now() });

function normalizeTime(value) {
  const timestamp = value instanceof Date ? value.getTime() : value;
  if (!Number.isFinite(timestamp)) {
    throw new TypeError('Clock time must be a valid date or timestamp.');
  }
  return timestamp;
}
