// Minimal publish/subscribe bus. This is how modules react to each other
// without importing each other's files directly — e.g. WeatherModule
// listens for the clock's 'clock-timeJumped' event instead of ClockModule
// calling into WeatherModule by hand.
class EventBus {
  constructor() {
    this.listeners = new Map();
  }

  on(event, handler) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(handler);
  }

  emit(event, payload) {
    const handlers = this.listeners.get(event);
    if (!handlers || !handlers.length) return;
    // Copy before iterating so a handler registering/removing a listener
    // mid-emit can't corrupt this pass.
    for (const handler of handlers.slice()) {
      handler(payload);
    }
  }
}

module.exports = { EventBus };
