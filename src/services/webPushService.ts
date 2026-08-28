// Web Push & Browser Notifications Service (§₹0 Cost Rule)

export interface PushStatus {
  isSupported: boolean;
  permission: NotificationPermission;
  isEnabled: boolean;
}

const STORAGE_KEY = 'atlas_push_notifications_enabled';

class WebPushService {
  private swRegistration: ServiceWorkerRegistration | null = null;

  constructor() {
    this.initServiceWorker();
  }

  private async initServiceWorker(): Promise<void> {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    try {
      this.swRegistration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      if (import.meta.env.DEV) {
        console.log('[Atlas WebPush] Service Worker registered successfully');
      }
    } catch (err) {
      if (import.meta.env.DEV) {
        console.warn('[Atlas WebPush] Service Worker registration failed:', err);
      }
    }
  }

  public isSupported(): boolean {
    return typeof window !== 'undefined' && 'Notification' in window;
  }

  public getStatus(): PushStatus {
    const supported = this.isSupported();
    if (!supported) {
      return { isSupported: false, permission: 'denied', isEnabled: false };
    }
    const permission = Notification.permission;
    const pref = localStorage.getItem(STORAGE_KEY);
    const isEnabled = permission === 'granted' && pref === 'true';
    return { isSupported: true, permission, isEnabled };
  }

  /**
   * Explicit user-triggered permission request.
   */
  public async requestPermission(): Promise<boolean> {
    if (!this.isSupported()) return false;

    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        localStorage.setItem(STORAGE_KEY, 'true');
        // Show initial confirmation test
        this.showNotification({
          title: 'Atlas Desktop Notifications Enabled',
          body: 'You will now receive live alerts for tasks, meetings, and mentions.',
          linkUrl: '/notifications'
        });
        return true;
      } else {
        localStorage.setItem(STORAGE_KEY, 'false');
        return false;
      }
    } catch (err) {
      console.warn('[Atlas WebPush] Permission request error:', err);
      return false;
    }
  }

  public setEnabled(enabled: boolean): void {
    localStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false');
  }

  /**
   * Dispatches a native browser notification.
   */
  public async showNotification(item: {
    title: string;
    body?: string | null;
    linkUrl?: string | null;
    icon?: string;
  }): Promise<void> {
    if (!this.isSupported() || Notification.permission !== 'granted') return;
    if (localStorage.getItem(STORAGE_KEY) === 'false') return;

    const title = item.title || 'Atlas Notification';
    const options: NotificationOptions = {
      body: item.body || 'You have an update in Atlas.',
      icon: item.icon || '/favicon.svg',
      badge: '/favicon.svg',
      data: {
        url: item.linkUrl || '/'
      }
    };

    try {
      if (this.swRegistration && 'showNotification' in this.swRegistration) {
        await this.swRegistration.showNotification(title, options);
      } else {
        const notif = new Notification(title, options);
        if (item.linkUrl) {
          notif.onclick = () => {
            window.focus();
            window.location.hash = item.linkUrl!;
          };
        }
      }
    } catch (err) {
      if (import.meta.env.DEV) {
        console.warn('[Atlas WebPush] Could not display browser notification:', err);
      }
    }
  }
}

export const webPushService = new WebPushService();
