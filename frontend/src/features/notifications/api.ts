import {api, withQuery} from '@/lib/api';

export const notificationTypes = ['REQUEST_DECISION', 'POST', 'POLL', 'MANDATORY_EVENT'] as const;
export type NotificationType = (typeof notificationTypes)[number];
export type Preferences = Record<NotificationType, boolean>;
/** RECAP (the semester recap is ready) and BUDDY (an invitation or a buddy's check-in) have no on/off preference. */
export type NotificationItem = {key: string; type: NotificationType | 'RECAP' | 'BUDDY'; title: string; href: string; occurredAt: string; read: boolean};
export type NotificationFeed = {items: NotificationItem[]; unreadCount: number};
export type CalendarStatus = {enabled: boolean; semesterId: string | null};
export type CalendarIssued = {path: string; semesterId: string};

export const notificationPaths = {
  feed: (semester: string) => withQuery('/api/me/notifications', {semesterId: semester}),
  preferences: '/api/me/notifications/preferences',
  calendar: '/api/me/calendar-feed',
};
export const markNotificationsRead = (semesterId: string, keys: string[]) => api.post('/api/me/notifications/read', {semesterId, keys});
export const saveNotificationPreference = (type: NotificationType, enabled: boolean) => api.post(notificationPaths.preferences, {type, enabled});
export const rotateCalendarFeed = (semesterId: string) => api.post<CalendarIssued>('/api/me/calendar-feed/rotate', {semesterId});
export const revokeCalendarFeed = () => api.post('/api/me/calendar-feed/revoke', {});

export const notificationLabels: Record<NotificationType | 'RECAP' | 'BUDDY', string> = {
  REQUEST_DECISION: 'Request decisions',
  POST: 'New bulletin posts',
  POLL: 'New polls',
  MANDATORY_EVENT: 'Upcoming mandatory events',
  RECAP: 'Semester recap',
  BUDDY: 'Accountability buddy',
};
