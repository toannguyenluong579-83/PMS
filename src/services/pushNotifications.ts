import { SmartAlert } from '../core/pmsEngine';

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export function getBrowserNotificationPermission(): NotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  const res = await Notification.requestPermission();
  return res;
}

export function isWithinQuietHours(quietHoursEnabled: boolean, now: Date = new Date()): boolean {
  if (!quietHoursEnabled) return false;
  const hour = now.getHours();
  return hour >= 22 || hour < 6;
}

export function dispatchSmartPushNotification(
  alert: SmartAlert,
  opts: {
    notificationsEnabled: boolean;
    notifyOnCriticalOnly: boolean;
    quietHoursEnabled: boolean;
  }
): boolean {
  if (!opts.notificationsEnabled) return false;
  if (opts.notifyOnCriticalOnly && alert.severity !== 'R') return false;
  if (isWithinQuietHours(opts.quietHoursEnabled)) return false;
  if (getBrowserNotificationPermission() !== 'granted') return false;

  try {
    const n = new Notification(`PMS · ${alert.title}`, {
      body: alert.message,
      icon: '/pwa-192x192.png',
      tag: alert.id,
    });
    setTimeout(() => n.close(), 6000);
    return true;
  } catch {
    return false;
  }
}

export function sendTestSmartNotification(): boolean {
  if (getBrowserNotificationPermission() !== 'granted') return false;
  try {
    const n = new Notification('PMS · Thông báo thông minh đã kích hoạt', {
      body: 'Bạn sẽ nhận cảnh báo tự động khi có hồ sơ chờ duyệt quá hạn, vượt tổng mức hoặc thay đổi đồng bộ.',
      icon: '/pwa-192x192.png',
      tag: 'pms-test-notification',
    });
    setTimeout(() => n.close(), 6000);
    return true;
  } catch {
    return false;
  }
}
