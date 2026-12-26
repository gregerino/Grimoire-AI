/**
 * Holds back the DM's control blocks (```gamestate, ```speech, ```suggestions)
 * while a reply streams, so hidden information never reaches the browser.
 */
export class ControlBlockFilter {
  private buffer = ''
  private insideBlock = false

  push(chunk: string): string {
    this.buffer += chunk
    let visible = ''

    for (;;) {
      const fence = this.buffer.indexOf('```')
      if (fence === -1) {
        // Up to two trailing backticks may be the start of a fence.
        const held = this.buffer.match(/`{1,2}$/)?.[0].length ?? 0
        if (!this.insideBlock) visible += this.buffer.slice(0, this.buffer.length - held)
        this.buffer = held ? this.buffer.slice(-held) : ''
        return visible
      }
      if (!this.insideBlock) visible += this.buffer.slice(0, fence)
      this.buffer = this.buffer.slice(fence + 3)
      this.insideBlock = !this.insideBlock
    }
  }

  /** Call when the reply is complete. */
  flush(): string {
    const rest = this.insideBlock ? '' : this.buffer
    this.buffer = ''
    return rest
  }
}
