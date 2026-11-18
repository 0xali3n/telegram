type Listener = (item: unknown) => void;

class Hub {
  private subs = new Set<Listener>();

  subscribe(listener: Listener) {
    this.subs.add(listener);
    return () => this.subs.delete(listener);
  }

  publish(item: unknown) {
    for (const listener of [...this.subs]) {
      try {
        listener(item);
      } catch {
        this.subs.delete(listener);
      }
    }
  }
}

export const hub = new Hub();
