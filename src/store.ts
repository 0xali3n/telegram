import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./config.js";

const DATA_DIR = path.join(ROOT, "data");
const INCOMING_FILE = path.join(DATA_DIR, "incoming.json");
const MAX_ITEMS = 100;

function ensure() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(INCOMING_FILE)) fs.writeFileSync(INCOMING_FILE, "[]", "utf8");
}

function read(): any[] {
  ensure();
  try {
    return JSON.parse(fs.readFileSync(INCOMING_FILE, "utf8"));
  } catch {
    return [];
  }
}

function write(items: any[]) {
  ensure();
  fs.writeFileSync(INCOMING_FILE, JSON.stringify(items, null, 2), "utf8");
}

export function listIncoming(limit = 50) {
  const items = read();
  return items.slice(0, Math.max(1, Math.min(limit, MAX_ITEMS)));
}

export function addIncoming(item: Record<string, unknown>) {
  const saved = { ...item, received_at: new Date().toISOString() };
  const items = read();
  items.unshift(saved);
  write(items.slice(0, MAX_ITEMS));
  return saved;
}

export function clearIncoming() {
  write([]);
}
