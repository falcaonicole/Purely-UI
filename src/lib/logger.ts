import { env, IS_DEV } from './env';

type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

let currentLevel: LogLevel = IS_DEV ? 'debug' : env.VITE_LOG_LEVEL;

export function setLogLevel(level: LogLevel): void {
  currentLevel = level;
}

export function createLogger(scope: string) {
  const prefix = `[${env.VITE_APP_NAME}:${scope}]`;

  const shouldLog = (level: LogLevel) => LEVEL_WEIGHT[level] >= LEVEL_WEIGHT[currentLevel];

  return {
    debug: (...args: unknown[]) => {
      if (shouldLog('debug')) console.debug(prefix, ...args);
    },
    info: (...args: unknown[]) => {
      if (shouldLog('info')) console.info(prefix, ...args);
    },
    warn: (...args: unknown[]) => {
      if (shouldLog('warn')) console.warn(prefix, ...args);
    },
    error: (...args: unknown[]) => {
      if (shouldLog('error')) console.error(prefix, ...args);
    },
  };
}
