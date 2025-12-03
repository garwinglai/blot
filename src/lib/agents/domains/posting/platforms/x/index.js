/**
 * X Platform Module Exports
 * 
 * Re-exports X-specific posting functionality.
 */

export * from './executor.js';
export * from './scheduler.js';

// Platform metadata
export const platformInfo = {
  id: 'x',
  name: 'X (Twitter)',
  maxLength: 280,
  supportsMedia: true,
  supportsScheduling: true,
};

