/**
 * Hands out the letters in order, whichever flower is touched first.
 * A flower keeps the letter it gave, so it can be read again.
 */
export class LetterBox {
  constructor(letters, { last = "blue", centre = "moonflower" } = {}) {
    this.letters = letters;
    this.last = last;     // the flower that keeps the last letter
    this.centre = centre; // gives it where the second garden cannot be reached
    this.alone = false;
    this.reset();
  }

  reset() {
    this.given = new Map();
    this.read = new Set();
  }

  /** The number of the last letter. The ones before it belong to the first garden. */
  get end() { return this.letters.length - 1; }
  /** How many letters of the first garden are still closed. */
  get left() { return this.end - [...this.read].filter(number => number < this.end).length; }
  get finished() { return this.read.has(this.end); }

  open(id) {
    const { end, left } = this;
    if (id === this.last || (this.alone && id === this.centre && !left)) this.given.set(id, end);
    else if (!this.given.has(id)) this.given.set(id, Math.min(end - left, end - 1));
    const number = this.given.get(id), again = this.read.has(number);
    this.read.add(number);
    const letter = { ...this.letters[number], ...(this.alone ? this.letters[number].alone : null) };
    return { number, again, open: letter.open, body: [...letter.body, ...(letter.next && !this.finished ? [letter.next] : [])], sign: letter.sign ?? "" };
  }

  /** The letter in this flower counts as unread again. */
  close(id) {
    this.read.delete(this.given.get(id));
    this.given.delete(id);
  }
}
