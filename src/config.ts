export interface AppConfig {
  databasePath: string;
  host: string;
  port: number;
}

const DEFAULT_DATABASE_PATH = 'data/questions.sqlite';
const DEFAULT_HOST = '0.0.0.0';
const DEFAULT_PORT = 3000;

function invalidConfiguration(name: string): never {
  throw new Error(`Invalid configuration: ${name}`);
}

export function loadConfig(
  environment: NodeJS.ProcessEnv = process.env,
): AppConfig {
  const databasePath = environment.DATABASE_PATH ?? DEFAULT_DATABASE_PATH;
  if (databasePath.trim().length === 0) {
    invalidConfiguration('DATABASE_PATH');
  }

  const host = environment.HOST ?? DEFAULT_HOST;
  if (host.trim().length === 0) {
    invalidConfiguration('HOST');
  }

  const rawPort = environment.PORT ?? String(DEFAULT_PORT);
  if (!/^[0-9]+$/.test(rawPort)) {
    invalidConfiguration('PORT');
  }

  const port = Number(rawPort);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
    invalidConfiguration('PORT');
  }

  return { databasePath, host, port };
}

export const config = loadConfig();
