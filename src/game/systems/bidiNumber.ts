/**
 * One number, isolated, for use inside an Arabic sentence.
 *
 * A numeric run inside an RTL context is reordered by the bidi algorithm unless it is isolated:
 * "3 من 7" otherwise renders with the two digits collapsed together and the word on the wrong
 * side of them. The span carries direction and isolation; the word من stays outside it, in the
 * sentence's own direction. Never put a direction on the parent element instead: that reorders
 * the word too, which is the fault this replaces.
 */
export function bidiNumber(value: number | string): string {
  return '<span class="bidi-num">' + value + '</span>';
}
