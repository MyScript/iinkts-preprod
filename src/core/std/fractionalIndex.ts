/**
 * Fractional indexing: string keys that sort with plain `<` and between which another key always
 * fits, so an item moves by rewriting its own key alone.
 *
 * A port of David Greenspan's algorithm ("Implementing Fractional Indexing", Observable, 2020), as
 * published in the public domain (CC0) by the `fractional-indexing` package. Written here rather
 * than depended on because the library keeps a single runtime dependency.
 *
 * A key is an integer part then a fraction. The integer part's first character, its head, gives
 * its length: `a`–`z` are 2 to 27 characters long and grow upwards, `A`–`Z` the same downwards.
 * Digits are base 62. A fraction never ends with `0`, so that every key has exactly one spelling.
 */

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
const ZERO = DIGITS[0]
const LAST_DIGIT = DIGITS[DIGITS.length - 1]
/** The smallest integer part: nothing can be placed before a key starting with it, but in its fraction */
const SMALLEST_INTEGER = "A" + ZERO.repeat(26)

function integerLength(head: string): number {
  if (head >= "a" && head <= "z") {
    return head.charCodeAt(0) - "a".charCodeAt(0) + 2
  }
  if (head >= "A" && head <= "Z") {
    return "Z".charCodeAt(0) - head.charCodeAt(0) + 2
  }
  throw new Error(`Invalid order key head: ${head}`)
}

function integerPart(key: string): string {
  const length = integerLength(key[0] ?? "")
  if (length > key.length) {
    throw new Error(`Invalid order key: ${key}`)
  }
  return key.slice(0, length)
}

function validateKey(key: string): void {
  if (key === SMALLEST_INTEGER) {
    throw new Error(`Invalid order key: ${key}`)
  }
  const fraction = key.slice(integerPart(key).length)
  if (fraction.endsWith(ZERO)) {
    throw new Error(`Invalid order key: ${key}`)
  }
}

/** A fraction strictly between `a` and `b` (`null`: no upper bound), both without trailing zero. */
function midpoint(a: string, b: string | null): string {
  if (b !== null) {
    let n = 0
    while ((a[n] ?? ZERO) === b[n]) {
      n++
    }
    if (n > 0) {
      return b.slice(0, n) + midpoint(a.slice(n), b.slice(n))
    }
  }
  const digitA = a ? DIGITS.indexOf(a[0]) : 0
  const digitB = b !== null ? DIGITS.indexOf(b[0]) : DIGITS.length
  if (digitB - digitA > 1) {
    return DIGITS[Math.round((digitA + digitB) / 2)]
  }
  if (b !== null && b.length > 1) {
    return b.slice(0, 1)
  }
  return DIGITS[digitA] + midpoint(a.slice(1), null)
}

/** The next integer part, growing a digit past the largest of a length; null past the largest key. */
function incrementInteger(integer: string): string | null {
  const [head, ...digits] = integer.split("")
  for (let i = digits.length - 1; i >= 0; i--) {
    const next = DIGITS.indexOf(digits[i]) + 1
    if (next < DIGITS.length) {
      digits[i] = DIGITS[next]
      return head + digits.join("")
    }
    digits[i] = ZERO
  }
  if (head === "Z") {
    return "a" + ZERO
  }
  if (head === "z") {
    return null
  }
  const nextHead = String.fromCharCode(head.charCodeAt(0) + 1)
  return nextHead > "a" ? nextHead + digits.join("") + ZERO : nextHead + digits.slice(1).join("")
}

/** The previous integer part, the mirror of {@link incrementInteger}; null before the smallest key. */
function decrementInteger(integer: string): string | null {
  const [head, ...digits] = integer.split("")
  for (let i = digits.length - 1; i >= 0; i--) {
    const previous = DIGITS.indexOf(digits[i]) - 1
    if (previous >= 0) {
      digits[i] = DIGITS[previous]
      return head + digits.join("")
    }
    digits[i] = LAST_DIGIT
  }
  if (head === "a") {
    return "Z" + LAST_DIGIT
  }
  if (head === "A") {
    return null
  }
  const previousHead = String.fromCharCode(head.charCodeAt(0) - 1)
  return previousHead < "Z" ? previousHead + digits.join("") + LAST_DIGIT : previousHead + digits.slice(1).join("")
}

function keyBefore(b: string): string {
  const integer = integerPart(b)
  if (integer === SMALLEST_INTEGER) {
    return integer + midpoint("", b.slice(integer.length))
  }
  if (integer < b) {
    return integer
  }
  const previous = decrementInteger(integer)
  if (previous === null) {
    throw new Error("Cannot place a key before the smallest one")
  }
  return previous
}

function keyAfter(a: string): string {
  const integer = integerPart(a)
  return incrementInteger(integer) ?? integer + midpoint(a.slice(integer.length), null)
}

/**
 * @group Core
 * @remarks A key that sorts strictly between `a` and `b` with plain string comparison. `null`
 * stands for no bound: `(null, null)` starts a list, `(last, null)` appends, `(null, first)`
 * prepends. Throws when `a` is not below `b`, or when either is not a key this function made.
 */
export function generateKeyBetween(a: string | null, b: string | null): string {
  if (a !== null) {
    validateKey(a)
  }
  if (b !== null) {
    validateKey(b)
  }
  if (a !== null && b !== null && a >= b) {
    throw new Error(`Order keys out of order: ${a} >= ${b}`)
  }
  if (a === null) {
    return b === null ? "a" + ZERO : keyBefore(b)
  }
  if (b === null) {
    return keyAfter(a)
  }
  const integerA = integerPart(a)
  const integerB = integerPart(b)
  if (integerA === integerB) {
    return integerA + midpoint(a.slice(integerA.length), b.slice(integerB.length))
  }
  const next = incrementInteger(integerA)
  return next !== null && next < b ? next : integerA + midpoint(a.slice(integerA.length), null)
}
