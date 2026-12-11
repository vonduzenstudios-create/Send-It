import { describe, expect, it } from 'vitest';
import { createEventBus } from '../src/core/events';
import { createTimeWarp } from '../src/core/time';

describe('slow motion', () => {
  it('drops quickly to the asked speed, holds, eases back, and resets when the run ends', () => {
    const bus = createEventBus();
    const time = createTimeWarp(bus);
    expect(time.advance(0.1)).toBeCloseTo(0.1);
    bus.emit('time:slowmo', { scale: 0.25, seconds: 1 });
    for (let t = 0; t < 0.5; t += 1 / 60) time.advance(1 / 60);
    expect(time.scale).toBeLessThan(0.27);
    for (let t = 0; t < 0.6; t += 1 / 60) time.advance(1 / 60);
    expect(time.scale).toBeLessThan(0.6);
    for (let t = 0; t < 4; t += 1 / 60) time.advance(1 / 60);
    expect(time.scale).toBe(1);

    bus.emit('time:slowmo', { scale: 0.25, seconds: 5 });
    time.advance(0.5);
    bus.emit('run:end', {} as never);
    expect(time.scale).toBe(1);
  });
});
