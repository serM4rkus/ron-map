import { rafThrottle } from './performance.util';

describe('rafThrottle', () => {
  it('runs the latest scheduled frame once and permits a later frame', () => {
    const callbacks: FrameRequestCallback[] = [];
    spyOn(window, 'requestAnimationFrame').and.callFake(callback => {
      callbacks.push(callback);
      return callbacks.length;
    });
    const action = jasmine.createSpy('action');
    const throttled = rafThrottle(action);

    throttled('first');
    throttled('ignored');
    expect(action).not.toHaveBeenCalled();
    expect(callbacks.length).toBe(1);

    callbacks[0](0);
    expect(action).toHaveBeenCalledOnceWith('first');
    throttled('next frame');
    expect(callbacks.length).toBe(2);
    callbacks[1](16);
    expect(action).toHaveBeenCalledWith('next frame');
    expect(action).toHaveBeenCalledTimes(2);
  });
});
