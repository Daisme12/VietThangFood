export type UserRole = 'admin' | 'manager' | 'staff' | 'kitchen';

export interface CurrentUser {
  id: number;
  username: string;
  fullName: string;
  email?: string | null;
  avatarUrl?: string | null;
  role: UserRole;
  status?: 'pending' | 'active' | 'rejected';
}

export interface StandardApiEnvelope<T> {
  success: boolean;
  data: T;
  message: string;
  timestamp: string;
}

