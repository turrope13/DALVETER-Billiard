import type { Ball } from "./physics";

export type BallSnap = { id: number; x: number; z: number; potted: boolean };

export function snapshotBalls(balls: readonly Ball[]): BallSnap[] {
  return balls.map((b) => ({ id: b.id, x: b.x, z: b.z, potted: b.potted }));
}

export function restoreBalls(balls: Ball[], snap: readonly BallSnap[]): void {
  for (const s of snap) {
    const ball = balls.find((b) => b.id === s.id);
    if (!ball) continue;
    ball.x = s.x;
    ball.z = s.z;
    ball.potted = s.potted;
    ball.vx = 0;
    ball.vz = 0;
    ball.spin = 0;
    ball.follow = 0;
  }
}
