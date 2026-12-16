export const SUPPORT_PHONE = '+91 90361 38732';
export const SUPPORT_EMAIL = 'desiibites1@gmail.com';

export const supportContactMessage = (context?: string): string =>
  [context, `Phone: ${SUPPORT_PHONE}`, `Email: ${SUPPORT_EMAIL}`, 'Support hours may vary.']
    .filter(Boolean)
    .join('\n');
