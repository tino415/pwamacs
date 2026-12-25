export const maxReplayLength = 512 * 1024;

export class ReplayBuffer {
  private text = "";
  private headDropped = false;

  constructor(private readonly maxLength = maxReplayLength) {}

  append(data: string): void {
    this.text += data;
    if (this.text.length > 2 * this.maxLength) {
      this.text = this.text.slice(-this.maxLength);
      this.headDropped = true;
    }
  }

  contents(): string {
    if (!this.headDropped && this.text.length <= this.maxLength) return this.text;
    const tail = this.text.slice(-this.maxLength);
    const lineBreak = tail.indexOf("\n");
    return lineBreak === -1 ? tail : tail.slice(lineBreak + 1);
  }
}
