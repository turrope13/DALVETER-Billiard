import {
  type Ball,
  BALL_R,
  HEAD_STRING,
  FOOT_X,
  spotObjectBall,
  createBall,
} from "./physics.ts";

const ROWS: readonly (readonly number[])[] = [[1], [2, 3], [4, 9, 5], [6, 7], [8]];

export function rackNine(): Ball[] {
  const gap = BALL_R * 2 + 0.0008;
  const rowGap = gap * Math.sin(Math.PI / 3);
  const balls: Ball[] = [createBall(0, HEAD_STRING, 0)];
  for (let r = 0; r < ROWS.length; r++) {
    const row = ROWS[r]!;
    const x = FOOT_X + r * rowGap;
    for (let i = 0; i < row.length; i++) {
      const z = (i - (row.length - 1) / 2) * gap;
      balls.push(createBall(row[i]!, x, z));
    }
  }
  return balls;
}

/** Smallest id among 1..9 still on the table. */
export function lowestUp(balls: Ball[]): number | null {
  let best: number | null = null;
  for (const b of balls) {
    if (b.potted || b.id < 1 || b.id > 9) continue;
    if (best === null || b.id < best) best = b.id;
  }
  return best;
}

/** Lowest ball that was up before this shot (table after the shot, plus anything just potted). */
function lowestBefore(balls: Ball[], potted: number[]): number | null {
  let best = lowestUp(balls);
  for (const id of potted) {
    if (id < 1 || id > 9) continue;
    if (best === null || id < best) best = id;
  }
  return best;
}

export function spotNine(balls: Ball[]): void {
  spotObjectBall(balls, 9, 9, BALL_R * 2.2);
}

export function judgeNine(input: {
  balls: Ball[];
  firstHit: number | null;
  potted: number[];
  cuePotted: boolean;
  railAfter: boolean;
}): {
  foul: boolean;
  win: boolean;
  continueTurn: boolean;
  spotNine: boolean;
  message: string;
  ballInHand: "anywhere" | null;
} {
  const lowest = lowestBefore(input.balls, input.potted);
  const objectPotted = input.potted.filter((id) => id >= 1 && id <= 9);

  let foul = false;
  let reason = "";

  if (input.firstHit === null) {
    foul = true;
    reason = "Биток не коснулся шара";
  } else if (lowest !== null && input.firstHit !== lowest) {
    foul = true;
    reason = `Нужен шар ${lowest}`;
  }

  if (!foul && objectPotted.length === 0 && !input.railAfter) {
    foul = true;
    reason = "После касания нет борта";
  }
  if (input.cuePotted) {
    foul = true;
    reason = reason || "Биток в лузе";
  }

  const base = {
    foul,
    win: false,
    continueTurn: false,
    spotNine: false,
    message: "",
    ballInHand: null as "anywhere" | null,
  };

  if (input.potted.includes(9)) {
    if (!foul && input.firstHit === lowest) {
      return { ...base, foul: false, win: true, message: "Девятка" };
    }
    if (foul) {
      return {
        ...base,
        foul: true,
        win: false,
        continueTurn: false,
        spotNine: true,
        message: reason,
        ballInHand: "anywhere",
      };
    }
  }

  const continueTurn = !foul && objectPotted.length > 0;
  return {
    ...base,
    foul,
    continueTurn,
    message: foul ? reason : continueTurn ? "Можно бить ещё" : "Переход хода",
    ballInHand: foul ? "anywhere" : null,
  };
}
