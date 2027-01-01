/** Small snapshot store that works with React useSyncExternalStore. */
export class Observable<T> {
  private listeners = new Set<() => void>()
  private value: T

  constructor(initial: T) {
    this.value = initial
  }

  getSnapshot = (): T => this.value

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  set(next: T): void {
    this.value = next
    for (const listener of Array.from(this.listeners)) listener()
  }

  update(patch: Partial<T>): void {
    this.set({ ...this.value, ...patch })
  }
}
