import { describe, expect, it } from 'vitest';
import { isIos } from './InstallButton';

describe('isIos', () => {
  it('spots iPhone Safari', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15')).toBe(true);
  });
  it('ignores Android Chrome', () => {
    expect(isIos('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120.0')).toBe(false);
  });
});
