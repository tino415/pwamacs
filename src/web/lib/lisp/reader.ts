import {
  ReadError,
  type Comment,
  type PrefixKind,
  type SyntaxNode,
  type SyntaxTree,
} from "./syntax";
import { isDelimiter, looksLikeNumber } from "./tokens";

export class EndOfInputError extends ReadError {}

export function readSource(source: string): SyntaxTree {
  return new Reader(source).readAll();
}

const STRING_ESCAPES: Record<string, string> = {
  n: "\n",
  t: "\t",
  r: "\r",
  e: "\x1b",
  s: " ",
  "\\": "\\",
  '"': '"',
  "\n": "",
};

const CHARACTER_ESCAPES: Record<string, number> = {
  n: 10,
  t: 9,
  r: 13,
  e: 27,
  s: 32,
  d: 127,
};

class Reader {
  private position = 0;
  private readonly comments: Comment[] = [];

  constructor(private readonly source: string) {}

  readAll(): SyntaxTree {
    const forms: SyntaxNode[] = [];
    while (this.skipBlanks()) forms.push(this.readForm());
    return { source: this.source, forms, comments: this.comments };
  }

  private readForm(): SyntaxNode {
    if (!this.skipBlanks()) throw new EndOfInputError("End of input", this.position);
    const start = this.position;
    const char = this.source[start];
    switch (char) {
      case "(":
        return this.readList(start);
      case "[":
        return this.readVector(start);
      case ")":
      case "]":
        throw new ReadError(`Unexpected ${char}`, start);
      case '"':
        return this.readString(start);
      case "'":
        return this.readPrefix(start, "quote", 1);
      case "`":
        return this.readPrefix(start, "backquote", 1);
      case ",":
        return this.source[start + 1] === "@"
          ? this.readPrefix(start, "unquote-splicing", 2)
          : this.readPrefix(start, "unquote", 1);
      case "#":
        if (this.source[start + 1] === "'") return this.readPrefix(start, "function", 2);
        throw new ReadError("Invalid # syntax", start);
      case "?":
        return this.readCharacter(start);
      default:
        return this.readAtom(start);
    }
  }

  private skipBlanks(): boolean {
    while (this.position < this.source.length) {
      const char = this.source[this.position] as string;
      if (char === ";") this.readComment();
      else if (/\s/.test(char)) this.position += 1;
      else return true;
    }
    return false;
  }

  private readComment(): void {
    const start = this.position;
    const newline = this.source.indexOf("\n", start);
    const end = newline === -1 ? this.source.length : newline;
    this.comments.push({ text: this.source.slice(start, end), start, end });
    this.position = end;
  }

  private readPrefix(start: number, prefix: PrefixKind, length: number): SyntaxNode {
    this.position = start + length;
    if (!this.skipBlanks()) throw new EndOfInputError("Nothing after the prefix", start);
    const target = this.readForm();
    return { kind: "prefix", prefix, target, start, end: target.end };
  }

  private readList(start: number): SyntaxNode {
    this.position = start + 1;
    const children: SyntaxNode[] = [];
    for (;;) {
      this.expectMore(")", start);
      const char = this.source[this.position];
      if (char === ")") {
        this.position += 1;
        return { kind: "list", children, start, end: this.position };
      }
      if (char === "]") throw new ReadError("Unexpected ]", this.position);
      if (this.atDot()) return this.readDottedTail(start, children);
      children.push(this.readForm());
    }
  }

  private readDottedTail(start: number, children: SyntaxNode[]): SyntaxNode {
    const dot = this.position;
    if (children.length === 0) throw new ReadError("Nothing before .", dot);
    this.position += 1;
    this.expectMore(")", start);
    if (this.source[this.position] === ")") throw new ReadError("Nothing after .", dot);
    const dottedTail = this.readForm();
    this.expectMore(")", start);
    if (this.source[this.position] !== ")") {
      throw new ReadError("More than one form after .", this.position);
    }
    this.position += 1;
    return { kind: "list", children, dottedTail, start, end: this.position };
  }

  private readVector(start: number): SyntaxNode {
    this.position = start + 1;
    const children: SyntaxNode[] = [];
    for (;;) {
      this.expectMore("]", start);
      const char = this.source[this.position];
      if (char === "]") {
        this.position += 1;
        return { kind: "vector", children, start, end: this.position };
      }
      if (char === ")") throw new ReadError("Unexpected )", this.position);
      children.push(this.readForm());
    }
  }

  private expectMore(closer: string, opener: number): void {
    if (!this.skipBlanks()) throw new EndOfInputError(`Missing ${closer}`, opener);
  }

  private atDot(): boolean {
    return this.source[this.position] === "." && isDelimiter(this.source[this.position + 1]);
  }

  private readString(start: number): SyntaxNode {
    let value = "";
    let index = start + 1;
    while (index < this.source.length) {
      const char = this.source[index] as string;
      if (char === '"') {
        this.position = index + 1;
        return { kind: "string", value, start, end: this.position };
      }
      if (char === "\\") {
        const escaped = this.source[index + 1];
        if (escaped === undefined) break;
        value += STRING_ESCAPES[escaped] ?? escaped;
        index += 2;
      } else {
        value += char;
        index += 1;
      }
    }
    throw new EndOfInputError("Unterminated string", start);
  }

  private readCharacter(start: number): SyntaxNode {
    const first = this.codePointAt(start + 1, start);
    let value = first.code;
    let end = start + 1 + first.length;
    if (first.code === 92) {
      const escaped = this.codePointAt(end, start);
      value = CHARACTER_ESCAPES[String.fromCodePoint(escaped.code)] ?? escaped.code;
      end += escaped.length;
    }
    if (!isDelimiter(this.source[end])) throw new ReadError("Invalid character literal", start);
    this.position = end;
    return { kind: "number", value, start, end };
  }

  private codePointAt(index: number, literalStart: number): { code: number; length: number } {
    const code = this.source.codePointAt(index);
    if (code === undefined) throw new EndOfInputError("Missing character after ?", literalStart);
    return { code, length: code > 0xffff ? 2 : 1 };
  }

  private readAtom(start: number): SyntaxNode {
    let name = "";
    let escaped = false;
    let index = start;
    while (!isDelimiter(this.source[index])) {
      if (this.source[index] === "\\") {
        const next = this.source[index + 1];
        if (next === undefined) throw new EndOfInputError("Backslash at end of input", index);
        name += next;
        escaped = true;
        index += 2;
      } else {
        name += this.source[index];
        index += 1;
      }
    }
    this.position = index;
    if (name === "." && !escaped) throw new ReadError("Unexpected .", start);
    if (!escaped && looksLikeNumber(name)) {
      return { kind: "number", value: Number(name), start, end: index };
    }
    return { kind: "symbol", name, start, end: index };
  }
}
