import { type Ball, solidsLeft, stripesLeft } from "./physics";

export type Group = "solids" | "stripes";

export type Verdict = {
  foul: boolean;
  win: boolean;
  loss: boolean;
  continueTurn: boolean;
  assign: Group | null;
  spotEight: boolean;
  message: string;
  ballInHand: "anywhere" | "kitchen" | null;
};

function groupOf(id: number): Group | "eight" {
  if (id === 8) return "eight";
  return id < 8 ? "solids" : "stripes";
}

export function judge(input: {
  isBreak: boolean;
  open: boolean;
  group: Group | null;
  balls: Ball[];
  firstHit: number | null;
  potted: number[];
  cuePotted: boolean;
  railAfter: boolean;
}): Verdict {
  const objectPotted = input.potted.filter((id) => id !== 0);
  const eightPotted = objectPotted.includes(8);
  const solidsNow = solidsLeft(input.balls);
  const stripesNow = stripesLeft(input.balls);
  const solidsBefore = solidsNow + objectPotted.filter((id) => id >= 1 && id <= 7).length;
  const stripesBefore = stripesNow + objectPotted.filter((id) => id >= 9).length;

  const base: Verdict = {
    foul: false,
    win: false,
    loss: false,
    continueTurn: false,
    assign: null,
    spotEight: false,
    message: "",
    ballInHand: null,
  };

  let foul = false;
  let reason = "";

  if (input.firstHit === null) {
    foul = true;
    reason = "Биток не коснулся шара";
  } else if (!input.open && input.group) {
    const left = input.group === "solids" ? solidsBefore : stripesBefore;
    if (left <= 0) {
      if (input.firstHit !== 8) {
        foul = true;
        reason = "Нужно бить восьмёрку";
      }
    } else if (groupOf(input.firstHit) !== input.group) {
      foul = true;
      reason = input.firstHit === 8 ? "Рано бить восьмёрку" : "Чужой шар первым";
    }
  }

  if (!foul && objectPotted.length === 0 && !input.railAfter) {
    foul = true;
    reason = "Не было борта";
  }
  if (input.cuePotted) {
    foul = true;
    reason = reason || "Биток в лузе";
  }

  if (eightPotted) {
    if (input.isBreak && !input.cuePotted && !foul) {
      return { ...base, win: true, message: "Восьмёрка с разбоя" };
    }
    if (input.isBreak) {
      return {
        ...base,
        foul: true,
        spotEight: true,
        message: "Восьмёрка вернулась на стол",
        ballInHand: "kitchen",
      };
    }
    const left = input.group === "solids" ? solidsBefore : input.group === "stripes" ? stripesBefore : 1;
    // A series of scratches can clear every colored ball while the table
    // remains open. The sole remaining eight must still be a legal last ball.
    // Do not implicitly claim a group when any colored ball remains.
    const emptyOpen = input.open && input.group === null &&
      solidsBefore === 0 && stripesBefore === 0;
    const legalEight =
      ((!!input.group && left <= 0) || emptyOpen) &&
      !foul &&
      !input.cuePotted &&
      input.firstHit === 8;
    if (legalEight) return { ...base, win: true, message: "Восьмёрка" };
    return {
      ...base,
      foul,
      loss: true,
      message: foul || input.cuePotted ? "Восьмёрка и фол" : "Восьмёрка раньше времени",
    };
  }

  let assign: Group | null = null;
  if (input.open && !input.isBreak && !foul) {
    const colored = objectPotted.find((id) => id !== 8);
    if (colored) {
      const g = groupOf(colored);
      if (g !== "eight") assign = g;
    }
  }

  const myGroup = assign ?? input.group;
  let continueTurn = false;
  if (!foul && myGroup) {
    continueTurn = objectPotted.some((id) => groupOf(id) === myGroup);
  }
  if (input.isBreak && !foul && objectPotted.length > 0) continueTurn = true;
  if (foul) continueTurn = false;

  return {
    ...base,
    foul,
    continueTurn,
    assign,
    message: foul ? reason : continueTurn ? "Можно бить ещё" : "Переход хода",
    ballInHand: foul ? (input.isBreak ? "kitchen" : "anywhere") : null,
  };
}
