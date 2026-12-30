function info(category, message, data = {}) {
    const timestamp = new Date().toISOString();
    const logEntry = {
      timestamp,
      level: 'INFO',
      category,
      message,
      ...data
    };
    console.log(JSON.stringify(logEntry));
}
  
function warn(category, message, data = {}) {
    const timestamp = new Date().toISOString();
    const logEntry = {
      timestamp,
      level: 'WARN',
      category,
      message,
      ...data
    };
    console.warn(JSON.stringify(logEntry));
  }
  
  function error(category: string, message: string, err?: Error | unknown) {
    const timestamp = new Date().toISOString();
    const logEntry = {
      timestamp,
      level: 'ERROR',
      category,
      message,
      error: (err as Error | undefined)?.message || String(err),
      stack: (err as Error | undefined)?.stack
    };
    console.error(JSON.stringify(logEntry));
  }
  
  export = {
    info,
    warn,
    error
  };