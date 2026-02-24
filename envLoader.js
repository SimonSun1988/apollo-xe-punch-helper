const path = require('path');
const dotenv = require('dotenv');

class EnvLoader {
  constructor() {
    this.requiredFields = ['EMPLOYEE_ID', 'PASSWORD'];
    this.sensitiveKeywords = ['PASSWORD', 'TOKEN', 'SECRET', 'KEY'];
  }

  load() {
    const nodeEnv = process.env.NODE_ENV || '';
    const envFile = nodeEnv ? `.env.${nodeEnv}` : '.env';
    const envPath = path.resolve(process.cwd(), envFile);

    const result = dotenv.config({ path: envPath });

    if (result.error) {
      console.error(`[EnvLoader] 無法載入 ${envFile}: ${result.error.message}`);
      console.error('[EnvLoader] 請複製 .env.example 為 .env 並填入帳號資訊');
      process.exit(1);
    }

    console.log(`[EnvLoader] 已載入環境變數: ${envFile}`);
    this.validate();
    this.printConfig();
  }

  validate() {
    const missing = this.requiredFields.filter((field) => !process.env[field]);

    if (missing.length > 0) {
      console.error(`[EnvLoader] 缺少必填環境變數: ${missing.join(', ')}`);
      process.exit(1);
    }
  }

  printConfig() {
    console.log('[EnvLoader] 目前設定:');
    const keys = Object.keys(process.env).filter(
      (key) =>
        this.requiredFields.includes(key) ||
        ['PUNCH_IN_START', 'PUNCH_IN_END', 'PUNCH_OUT_START', 'PUNCH_OUT_END', 'SHOW_BROWSER', 'CHROME_PATH'].includes(key)
    );

    keys.forEach((key) => {
      const isSensitive = this.sensitiveKeywords.some((keyword) => key.toUpperCase().includes(keyword));
      const value = isSensitive ? '***' : process.env[key];
      console.log(`  ${key}=${value}`);
    });
  }

  get(key, defaultValue = '') {
    return process.env[key] || defaultValue;
  }
}

module.exports = new EnvLoader();
