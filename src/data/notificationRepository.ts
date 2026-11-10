import type { AttendanceRecord, BodyMeasurement, Student } from '../domain/student';
import { deriveNotificationCandidates, reconcileNotifications, type GymNotification } from '../domain/notifications.ts';

export interface NotificationRepository {
  list(): GymNotification[];
  refresh(students: Student[], attendances: AttendanceRecord[], measurements: BodyMeasurement[], now?: Date): GymNotification[];
  setRead(id: string, read: boolean, now?: Date): GymNotification[];
}

const STORAGE_KEY = 'forma.notifications.v1';

class LocalNotificationRepository implements NotificationRepository {
  list(): GymNotification[] {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error();
      return parsed as GymNotification[];
    } catch {
      throw new Error('No se pudo leer el estado de notificaciones guardado. Los datos originales se conservaron.');
    }
  }

  refresh(students: Student[], attendances: AttendanceRecord[], measurements: BodyMeasurement[], now = new Date()) {
    const next = reconcileNotifications(this.list(), deriveNotificationCandidates(students, attendances, measurements, now), now);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
  }

  setRead(id: string, read: boolean, now = new Date()) {
    const next = this.list().map(notification => notification.id === id && notification.status === 'active'
      ? { ...notification, readAt: read ? now.toISOString() : null }
      : notification);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
  }
}

export const notificationRepository: NotificationRepository = new LocalNotificationRepository();
