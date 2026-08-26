import fs from "node:fs";
import path from "node:path";
import type { ElementFingerprint } from "../types.js";

export interface FingerprintStore {
  get(id: string): ElementFingerprint | undefined;
  upsert(fingerprint: ElementFingerprint): void;
  all(): ElementFingerprint[];
}

/** JSON-file repository — swappable for a SQLite implementation later without touching callers. */
class FileFingerprintStore implements FingerprintStore {
  private records: Record<string, ElementFingerprint>;

  constructor(private readonly filePath: string) {
    this.records = this.load();
  }

  private load(): Record<string, ElementFingerprint> {
    if (!fs.existsSync(this.filePath)) return {};
    return JSON.parse(fs.readFileSync(this.filePath, "utf-8"));
  }

  private persist(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(this.records, null, 2));
  }

  get(id: string): ElementFingerprint | undefined {
    return this.records[id];
  }

  upsert(fingerprint: ElementFingerprint): void {
    this.records = { ...this.records, [fingerprint.id]: fingerprint };
    this.persist();
  }

  all(): ElementFingerprint[] {
    return Object.values(this.records);
  }
}

export function createFingerprintStore(filePath: string): FingerprintStore {
  return new FileFingerprintStore(filePath);
}
