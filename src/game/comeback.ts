export function comebackAvailable(
  lost: boolean,
  stakeWasOn: boolean,
  alreadyUsed: boolean,
): boolean {
  return lost && stakeWasOn && !alreadyUsed;
}

export function refundStake(coins: number, stake: number): number {
  return Math.max(0, coins + stake);
}
