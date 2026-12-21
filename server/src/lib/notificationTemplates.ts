// Notification copy. Pure functions, unit-tested. No contact details are
// included: pre-acceptance privacy rules still apply inside notifications.

export type NotificationType =
  | 'NEW_BID' | 'MATCH_ACCEPTED' | 'MATCH_DECLINED' | 'MATCH_CANCELLED'
  | 'MATCH_WITHDRAWN' | 'NO_SHOW' | 'DISPUTED' | 'PLACED'
  | 'CLOCKED_IN' | 'SHIFT_COMPLETED' | 'ACCOUNT_ACTIVATED' | 'CREDENTIAL_VERIFIED';

export interface NotificationCopy { title: string; body: string }

export function notificationCopy(
  type: NotificationType,
  ctx: { clinicName?: string; shiftStart?: Date | null } = {},
): NotificationCopy {
  const clinic = ctx.clinicName ?? 'The clinic';
  const when = ctx.shiftStart
    ? ` on ${ctx.shiftStart.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}`
    : '';
  switch (type) {
    case 'NEW_BID':
      return { title: 'New application', body: `An assistant applied to your posting${when}. Review it in DentalMatch.` };
    case 'MATCH_ACCEPTED':
      return { title: 'You are booked', body: `${clinic} accepted you for the shift${when}.` };
    case 'MATCH_DECLINED':
      return { title: 'Application update', body: `${clinic} filled the shift${when} with another assistant.` };
    case 'MATCH_CANCELLED':
      return { title: 'Shift cancelled', body: `${clinic} cancelled the shift${when}.` };
    case 'MATCH_WITHDRAWN':
      return { title: 'Application withdrawn', body: `An assistant withdrew from your posting${when}.` };
    case 'NO_SHOW':
      return { title: 'No-show recorded', body: `A no-show was recorded for the shift${when}. Contact support if this is wrong.` };
    case 'DISPUTED':
      return { title: 'Shift disputed', body: `The shift${when} was marked disputed and is under review.` };
    case 'PLACED':
      return { title: 'Placement confirmed', body: `${clinic} confirmed the permanent placement. Congratulations!` };
    case 'CLOCKED_IN':
      return { title: 'Assistant clocked in', body: `Your assistant clocked in for the shift${when}.` };
    case 'SHIFT_COMPLETED':
      return { title: 'Shift completed', body: `Your assistant clocked out${when}. Please leave a review.` };
    case 'ACCOUNT_ACTIVATED':
      return { title: 'Account activated', body: 'Your DentalMatch account is active. You can now apply to shifts.' };
    case 'CREDENTIAL_VERIFIED':
      return { title: 'Credentials verified', body: 'Your credentials were verified and your account is active.' };
  }
}

/** Who gets notified for a match transition, given the actor. */
export function notificationForTransition(
  to: string,
  actor: 'clinic' | 'assistant' | 'admin',
): { type: NotificationType; recipient: 'clinic' | 'assistant' } | null {
  switch (to) {
    case 'ACCEPTED': return { type: 'MATCH_ACCEPTED', recipient: 'assistant' };
    case 'DECLINED': return { type: 'MATCH_DECLINED', recipient: 'assistant' };
    case 'CANCELLED': return { type: 'MATCH_CANCELLED', recipient: actor === 'clinic' ? 'assistant' : 'clinic' };
    case 'WITHDRAWN': return { type: 'MATCH_WITHDRAWN', recipient: 'clinic' };
    case 'NO_SHOW': return { type: 'NO_SHOW', recipient: 'assistant' };
    case 'DISPUTED': return { type: 'DISPUTED', recipient: actor === 'clinic' ? 'assistant' : 'clinic' };
    case 'PLACED': return { type: 'PLACED', recipient: 'assistant' };
    default: return null;
  }
}
