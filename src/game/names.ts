const POCKET_NAMES = [
  "1 дом слева",
  "2 дальняя слева",
  "3 дом справа",
  "4 дальняя справа",
  "5 борт слева",
  "6 борт справа",
] as const;

const FOUL_MARKERS = ["лузе", "борта", "Чужой", "раньше", "коснулся", "Нужен", "восьмёр", "Восьмёр"] as const;

export function pocketName(id: number): string {
  return POCKET_NAMES[id] ?? "Луза";
}

export function foulTitle(message: string): string {
  if (message.length === 0) return "";
  if (!FOUL_MARKERS.some((marker) => message.includes(marker))) return "";
  return message.length < 42 ? message : message.slice(0, 42);
}
