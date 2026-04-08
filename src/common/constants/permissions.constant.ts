export enum Permission {
  // Patients
  PATIENT_CREATE = 'patient:create',
  PATIENT_READ = 'patient:read',
  PATIENT_UPDATE = 'patient:update',
  PATIENT_DELETE = 'patient:delete',

  // Appointments
  APPOINTMENT_CREATE = 'appointment:create',
  APPOINTMENT_READ = 'appointment:read',
  APPOINTMENT_UPDATE = 'appointment:update',
  APPOINTMENT_DELETE = 'appointment:delete',
  APPOINTMENT_MANAGE = 'appointment:manage',

  // Payments
  PAYMENT_CREATE = 'payment:create',
  PAYMENT_READ = 'payment:read',
  PAYMENT_MANAGE = 'payment:manage',

  // Reports
  REPORT_VIEW = 'report:view',

  // Users / Staff
  USER_MANAGE = 'user:manage',
  USER_CREATE = 'user:create',
  USER_READ = 'user:read',
  USER_UPDATE = 'user:update',
  USER_DELETE = 'user:delete',

  // Audit
  AUDIT_VIEW = 'audit:view',
}

export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  SUPER_ADMIN: Object.values(Permission),

  DOCTOR: [
    Permission.PATIENT_CREATE,
    Permission.PATIENT_READ,
    Permission.PATIENT_UPDATE,
    Permission.APPOINTMENT_CREATE,
    Permission.APPOINTMENT_READ,
    Permission.APPOINTMENT_UPDATE,
    Permission.APPOINTMENT_MANAGE,
    Permission.PAYMENT_READ,
    Permission.REPORT_VIEW,
    Permission.USER_CREATE, // faqat ASSISTANT yaratish uchun
    Permission.USER_READ,
  ],

  ASSISTANT: [
    Permission.PATIENT_CREATE,
    Permission.PATIENT_READ,
    Permission.PATIENT_UPDATE,
    Permission.APPOINTMENT_CREATE,
    Permission.APPOINTMENT_READ,
    Permission.APPOINTMENT_UPDATE,
    Permission.PAYMENT_READ,
  ],

  PATIENT: [
    Permission.PATIENT_READ,
    Permission.APPOINTMENT_CREATE,
    Permission.APPOINTMENT_READ,
    Permission.PAYMENT_READ,
  ],
};