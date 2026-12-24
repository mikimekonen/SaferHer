import { AlertRecipientStatus, SosAlertStatus } from './enums';

/**
 * Valid explicit state transitions for SafeHer SOS alerts.
 * Prevents skipping intermediate queueing/dispatch stages or falsely marking an alert delivered.
 */
export const ALLOWED_SOS_TRANSITIONS: Readonly<Record<SosAlertStatus, readonly SosAlertStatus[]>> = {
  [SosAlertStatus.ARMED]: [SosAlertStatus.CREATED, SosAlertStatus.CANCELLED],
  [SosAlertStatus.CREATED]: [SosAlertStatus.QUEUED, SosAlertStatus.CANCELLED, SosAlertStatus.FAILED],
  [SosAlertStatus.QUEUED]: [SosAlertStatus.DISPATCHING, SosAlertStatus.CANCELLED, SosAlertStatus.FAILED],
  [SosAlertStatus.DISPATCHING]: [
    SosAlertStatus.SUBMITTED,
    SosAlertStatus.PROVIDER_ACCEPTED,
    SosAlertStatus.DELIVERED,
    SosAlertStatus.PARTIALLY_DELIVERED,
    SosAlertStatus.FAILED,
  ],
  [SosAlertStatus.SUBMITTED]: [
    SosAlertStatus.PROVIDER_ACCEPTED,
    SosAlertStatus.DELIVERED,
    SosAlertStatus.PARTIALLY_DELIVERED,
    SosAlertStatus.FAILED,
    SosAlertStatus.CANCELLED,
  ],
  [SosAlertStatus.PROVIDER_ACCEPTED]: [
    SosAlertStatus.DELIVERED,
    SosAlertStatus.PARTIALLY_DELIVERED,
    SosAlertStatus.FAILED,
    SosAlertStatus.CANCELLED,
  ],
  [SosAlertStatus.DELIVERED]: [SosAlertStatus.RESOLVED],
  [SosAlertStatus.PARTIALLY_DELIVERED]: [SosAlertStatus.DELIVERED, SosAlertStatus.RESOLVED],
  [SosAlertStatus.FAILED]: [SosAlertStatus.QUEUED, SosAlertStatus.RESOLVED],
  [SosAlertStatus.CANCELLED]: [],
  [SosAlertStatus.RESOLVED]: [],
};

export function canTransitionSosStatus(from: SosAlertStatus, to: SosAlertStatus): boolean {
  const allowed = ALLOWED_SOS_TRANSITIONS[from];
  return allowed.includes(to);
}

/**
 * Computes honest alert-level delivery status from individual recipient statuses.
 * Never returns DELIVERED if any active recipient is still pending or failed.
 */
export function computeAggregateAlertStatus(
  recipientStatuses: readonly AlertRecipientStatus[],
): SosAlertStatus {
  const active = recipientStatuses.filter((s) => s !== AlertRecipientStatus.OPTED_OUT);
  if (active.length === 0) {
    return SosAlertStatus.FAILED;
  }

  const allDelivered = active.every((s) => s === AlertRecipientStatus.DELIVERED);
  if (allDelivered) {
    return SosAlertStatus.DELIVERED;
  }

  const anyDelivered = active.some((s) => s === AlertRecipientStatus.DELIVERED);
  const allTerminal = active.every(
    (s) => s === AlertRecipientStatus.DELIVERED || s === AlertRecipientStatus.FAILED,
  );

  if (anyDelivered && allTerminal) {
    return SosAlertStatus.PARTIALLY_DELIVERED;
  }

  if (active.every((s) => s === AlertRecipientStatus.FAILED)) {
    return SosAlertStatus.FAILED;
  }

  if (active.some((s) => s === AlertRecipientStatus.PROVIDER_ACCEPTED)) {
    return SosAlertStatus.PROVIDER_ACCEPTED;
  }

  if (active.some((s) => s === AlertRecipientStatus.SUBMITTED)) {
    return SosAlertStatus.SUBMITTED;
  }

  if (active.some((s) => s === AlertRecipientStatus.QUEUED)) {
    return SosAlertStatus.QUEUED;
  }

  return SosAlertStatus.DISPATCHING;
}
