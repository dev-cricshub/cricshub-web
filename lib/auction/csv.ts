import type { AuctionPlayer, PlayerRole } from "./types";
import { PLAYER_ROLES } from "./types";

export interface CsvRowError {
  row: number;
  message: string;
}

export interface CsvPreview {
  players: Omit<AuctionPlayer, "id" | "status" | "soldToTeamId" | "soldPrice">[];
  errors: CsvRowError[];
}

const HEADER = ["name", "role", "nationality", "category", "basePrice", "matches", "battingAvg", "bowlingAvg", "phone"];

export function csvTemplate(): string {
  return [
    HEADER.join(","),
    "Arjun Mehta,BAT,India,A,100000,42,41.2,,9876543210",
    "Liam Hart,BOWL,England,A,100000,48,9.2,22.4,",
  ].join("\n");
}

/**
 * Same rule as the server: a 10-digit mobile number, allowing spaces, dashes and a +91 / 91 prefix.
 * Returns "" for blank input and null when the value is not a valid number.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return "";
  let digits = raw.replace(/[\s\-()]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  return /^\d{10}$/.test(digits) ? digits : null;
}

/**
 * Splits CSV text into records, honouring quotes (a quoted cell may hold commas, "" and line breaks).
 * Each record keeps the file line it starts on, so errors point at the line the user sees. Blank lines are skipped.
 */
function csvRecords(text: string): { line: number; cells: string[] }[] {
  const records: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let current = "";
  let quoted = false;
  let line = 1;
  let startLine = 1;
  const endRecord = () => {
    cells.push(current.trim());
    if (cells.some((c) => c !== "")) records.push({ line: startLine, cells });
    cells = [];
    current = "";
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else {
        if (ch === "\n") line += 1;
        current += ch;
      }
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      cells.push(current.trim());
      current = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      endRecord();
      line += 1;
      startLine = line;
    } else current += ch;
  }
  endRecord();
  return records;
}

function roleOf(value: string): PlayerRole | null {
  const key = value.trim().toUpperCase();
  if (PLAYER_ROLES.includes(key as PlayerRole)) return key as PlayerRole;
  const aliases: Record<string, PlayerRole> = {
    BATTER: "BAT",
    BATSMAN: "BAT",
    BOWLER: "BOWL",
    "ALL-ROUNDER": "AR",
    ALLROUNDER: "AR",
    "WICKETKEEPER": "WK",
    "WICKET-KEEPER": "WK",
    KEEPER: "WK",
  };
  return aliases[key] ?? null;
}

export function parsePlayerCsv(text: string, startOrder: number): CsvPreview {
  const records = csvRecords(text.replace(/^\uFEFF/, ""));
  const errors: CsvRowError[] = [];
  const players: CsvPreview["players"] = [];
  if (!records.length) return { players, errors: [{ row: 1, message: "The file is empty." }] };

  // With a header, columns are matched by name in any order (unknown ones ignored); without one, in HEADER order.
  let start = 0;
  let columns = HEADER;
  const head = records[0].cells.map((c) => c.toLowerCase());
  if (head.includes("name")) {
    start = 1;
    columns = head.map((h) => HEADER.find((k) => k.toLowerCase() === h) ?? "");
  }

  const seen = new Set<string>();
  const seenPhones = new Set<string>();
  for (let i = start; i < records.length; i += 1) {
    const { line: row, cells } = records[i];
    const cell = (key: string) => {
      const at = columns.indexOf(key);
      return at >= 0 ? (cells[at] ?? "") : "";
    };
    const name = cell("name");
    const roleRaw = cell("role");
    const nationality = cell("nationality");
    const category = cell("category");
    const baseRaw = cell("basePrice");
    const matchesRaw = cell("matches");
    const battingAvg = cell("battingAvg");
    const bowlingAvg = cell("bowlingAvg");
    const phoneRaw = cell("phone");
    if (!name) {
      errors.push({ row, message: "Name is required." });
      continue;
    }
    const role = roleOf(roleRaw);
    if (!role) {
      errors.push({ row, message: `${name}: role must be BAT, BOWL, AR, or WK.` });
      continue;
    }
    const basePrice = Number(baseRaw.replace(/[,₹\s]/g, ""));
    if (!Number.isSafeInteger(basePrice) || basePrice <= 0) {
      errors.push({ row, message: `${name}: base price must be a whole number above zero.` });
      continue;
    }
    const key = name.toLowerCase();
    if (seen.has(key)) {
      errors.push({ row, message: `${name} is duplicated in this file.` });
      continue;
    }
    const phone = normalizePhone(phoneRaw);
    if (phone === null) {
      errors.push({ row, message: `${name}: phone must be a 10-digit mobile number.` });
      continue;
    }
    if (phone && seenPhones.has(phone)) {
      errors.push({ row, message: `${name}: phone ${phone} is already used by another player in this file.` });
      continue;
    }
    const matches = Number(matchesRaw);
    if (matchesRaw && (!Number.isInteger(matches) || matches < 0)) {
      errors.push({ row, message: `${name}: matches must be a whole number, 0 or more.` });
      continue;
    }
    seen.add(key);
    if (phone) seenPhones.add(phone);
    players.push({
      name,
      role,
      nationality,
      category: category.toUpperCase(),
      basePrice,
      matches: matchesRaw ? matches : 0,
      battingAvg: battingAvg || "—",
      bowlingAvg: bowlingAvg || "—",
      phone: phone || null,
      queueOrder: startOrder + players.length + 1,
    });
  }
  return { players, errors };
}

/** One CSV cell: quoted when needed, and spreadsheet formulas (=, +, -, @) neutralised. */
export function csvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function squadsToCsv(rows: { team: string; player: string; role: string; price: number; base: number }[]): string {
  const lines = ["team,player,role,soldPrice,basePrice"];
  for (const row of rows) {
    lines.push([row.team, row.player, row.role, row.price, row.base].map(csvCell).join(","));
  }
  return lines.join("\n");
}
