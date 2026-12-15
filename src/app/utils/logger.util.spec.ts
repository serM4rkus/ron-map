import { Logger } from './logger.util';

describe('Logger', () => {
  it('routes development log levels to their matching console methods', () => {
    const log = spyOn(console, 'log');
    const info = spyOn(console, 'info');
    const warn = spyOn(console, 'warn');
    const error = spyOn(console, 'error');

    Logger.log('log message', 1);
    Logger.info('info message');
    Logger.warn('warning');
    Logger.error('error message');

    expect(log).toHaveBeenCalledOnceWith('log message', 1);
    expect(info).toHaveBeenCalledOnceWith('info message');
    expect(warn).toHaveBeenCalledOnceWith('warning');
    expect(error).toHaveBeenCalledOnceWith('error message');
  });
});
