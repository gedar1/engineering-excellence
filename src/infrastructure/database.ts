import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export class Database {
  private readonly connection: DatabaseSync;

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.connection = new DatabaseSync(path);
    this.connection.exec(`
      CREATE TABLE IF NOT EXISTS questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        question TEXT NOT NULL,
        answer TEXT NOT NULL,
        model_name TEXT
      )
    `);
    const columns = this.connection
      .prepare('PRAGMA table_info(questions)')
      .all() as Array<{ name: string }>;
    if (!columns.some((column) => column.name === 'model_name')) {
      this.connection.exec('ALTER TABLE questions ADD COLUMN model_name TEXT');
    }
  }

  get db(): DatabaseSync {
    return this.connection;
  }

  close(): void {
    this.connection.close();
  }
}
