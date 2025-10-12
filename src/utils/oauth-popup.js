/**
 * Reusable OAuth Popup Handler
 * Works for any platform (X, Meta, Instagram, etc.)
 */

export class OAuthPopup {
  constructor(url, options = {}) {
    this.url = url;
    this.width = options.width || 600;
    this.height = options.height || 700;
    this.popup = null;
    this.checkInterval = null;
  }

  /**
   * Open OAuth popup centered on screen
   */
  open() {
    const left = window.screenX + (window.outerWidth - this.width) / 2;
    const top = window.screenY + (window.outerHeight - this.height) / 2;

    this.popup = window.open(
      this.url,
      'OAuth',
      `width=${this.width},height=${this.height},left=${left},top=${top},scrollbars=yes,resizable=yes`
    );

    return this;
  }

  /**
   * Poll popup to detect when it closes
   * @param {Function} onClose - Callback when popup closes
   */
  onClose(callback) {
    this.checkInterval = setInterval(() => {
      if (!this.popup || this.popup.closed) {
        clearInterval(this.checkInterval);
        callback();
      }
    }, 500);

    return this;
  }

  /**
   * Listen for messages from popup (success/error)
   * @param {Function} onMessage - Callback with message data
   */
  onMessage(callback) {
    const messageHandler = (event) => {
      // Security: Only accept messages from same origin
      if (event.origin !== window.location.origin) return;

      // Check if it's an OAuth message
      if (event.data && event.data.type === 'oauth-callback') {
        callback(event.data);
        window.removeEventListener('message', messageHandler);
        
        // Close popup after successful message
        if (this.popup && !this.popup.closed) {
          this.popup.close();
        }
      }
    };

    window.addEventListener('message', messageHandler);

    return this;
  }

  /**
   * Close popup manually
   */
  close() {
    if (this.popup && !this.popup.closed) {
      this.popup.close();
    }
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
    }
  }
}

/**
 * Helper function to open OAuth popup
 * @param {string} platform - Platform name (x, meta, instagram)
 * @param {Object} callbacks - { onSuccess, onError, onClose }
 * @returns {OAuthPopup} - Popup instance
 */
export function openOAuthPopup(platform, callbacks = {}) {
  const { onSuccess, onError, onClose } = callbacks;

  const popup = new OAuthPopup(`/api/integrations/${platform}/authorize`);

  popup
    .open()
    .onMessage((data) => {
      if (data.success) {
        onSuccess?.(data);
      } else {
        onError?.(data);
      }
    })
    .onClose(() => {
      onClose?.();
    });

  return popup;
}

