import {
  AlertRecipientStatus,
  canTransitionSosStatus,
  computeAggregateAlertStatus,
  SosAlertStatus,
} from '@safeher/shared';

describe('SOS State Machine & Honest Delivery Computation', () => {
  it('enforces valid state transitions and rejects skipping directly from ARMED to DELIVERED', () => {
    expect(canTransitionSosStatus(SosAlertStatus.ARMED, SosAlertStatus.CREATED)).toBe(true);
    expect(canTransitionSosStatus(SosAlertStatus.ARMED, SosAlertStatus.CANCELLED)).toBe(true);
    expect(canTransitionSosStatus(SosAlertStatus.ARMED, SosAlertStatus.DELIVERED)).toBe(false);
    expect(canTransitionSosStatus(SosAlertStatus.CREATED, SosAlertStatus.DELIVERED)).toBe(false);
    expect(canTransitionSosStatus(SosAlertStatus.CANCELLED, SosAlertStatus.DELIVERED)).toBe(false);
  });

  it('never reports DELIVERED when any active recipient is only PROVIDER_ACCEPTED or FAILED', () => {
    expect(
      computeAggregateAlertStatus([
        AlertRecipientStatus.DELIVERED,
        AlertRecipientStatus.PROVIDER_ACCEPTED,
      ]),
    ).toBe(SosAlertStatus.PROVIDER_ACCEPTED);

    expect(
      computeAggregateAlertStatus([
        AlertRecipientStatus.DELIVERED,
        AlertRecipientStatus.FAILED,
      ]),
    ).toBe(SosAlertStatus.PARTIALLY_DELIVERED);

    expect(
      computeAggregateAlertStatus([
        AlertRecipientStatus.DELIVERED,
        AlertRecipientStatus.DELIVERED,
        AlertRecipientStatus.OPTED_OUT,
      ]),
    ).toBe(SosAlertStatus.DELIVERED);

    expect(
      computeAggregateAlertStatus([
        AlertRecipientStatus.FAILED,
        AlertRecipientStatus.FAILED,
      ]),
    ).toBe(SosAlertStatus.FAILED);
  });
});
