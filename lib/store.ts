import fs from "fs";
import path from "path";
import { SEED_DATA } from "./seed";
import { WorkspaceData } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "db.json");

export function readWorkspaceData(): WorkspaceData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_PATH)) {
      fs.writeFileSync(DB_PATH, JSON.stringify(SEED_DATA, null, 2), "utf-8");
      return SEED_DATA;
    }
    const raw = fs.readFileSync(DB_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<WorkspaceData>;
    return {
      ...SEED_DATA,
      ...parsed,
      qaAudits: parsed.qaAudits || SEED_DATA.qaAudits,
    };
  } catch {
    return SEED_DATA;
  }
}

export function writeWorkspaceData(data: WorkspaceData): WorkspaceData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), "utf-8");
  } catch (err) {
    console.error("Failed to persist workspace data:", err);
  }
  return data;
}
