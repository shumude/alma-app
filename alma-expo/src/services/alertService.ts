/**
 * Alert Service - Global alert/confirm dialogs
 * Allows showing dialogs from anywhere in the app, including services
 */

type ConfirmOptions = {
  title?: string;
  message: string;
  cancelText?: string;
  confirmText?: string;
  icon?: string;
  iconColor?: string;
};

type ConfirmCallback = (options: ConfirmOptions) => Promise<boolean>;

class AlertService {
  private confirmCallback: ConfirmCallback | null = null;

  /**
   * Register the confirm callback (called by AlmaConfirmProvider)
   */
  registerConfirm(callback: ConfirmCallback) {
    this.confirmCallback = callback;
  }

  /**
   * Show a confirmation dialog
   * Returns a promise that resolves to true if confirmed, false if cancelled
   */
  async confirm(options: ConfirmOptions): Promise<boolean> {
    if (!this.confirmCallback) {
      console.warn('AlmaConfirm not registered, falling back to default confirm');
      return Promise.resolve(true); // Default to allowing the action
    }

    return this.confirmCallback(options);
  }
}

export const alertService = new AlertService();
