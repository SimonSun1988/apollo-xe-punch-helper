const moment = require('moment-timezone');
const envLoader = require('./envLoader');
const scheduler = require('./scheduler');
const punchService = require('./punchService');
const taiwanCalendarService = require('./taiwanCalendarService');

class MainApp {
  constructor() {
    this.setupGracefulShutdown();
  }

  /**
   * 設定 graceful shutdown
   */
  setupGracefulShutdown() {
    const shutdown = async (signal) => {
      console.log(`\n[App] 收到 ${signal} 訊號，正在關閉...`);
      scheduler.stop();
      await punchService.closeBrowser();
      process.exit(0);
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('uncaughtException', (err) => {
      console.error(`[App] 未捕獲的例外: ${err.message}`);
      console.error(err.stack);
      shutdown('uncaughtException');
    });
    process.on('unhandledRejection', (reason) => {
      console.error(`[App] 未處理的 Promise 拒絕: ${reason}`);
      shutdown('unhandledRejection');
    });
  }

  /**
   * 顯示啟動資訊
   */
  showBanner() {
    const now = moment().tz('Asia/Taipei');
    console.log('');
    console.log('╔══════════════════════════════════════╗');
    console.log('║   Apollo XE 自動打卡幫手 v1.0.0     ║');
    console.log('╚══════════════════════════════════════╝');
    console.log('');
    console.log(`[App] 目前時間: ${now.format('YYYY-MM-DD HH:mm:ss')} (Asia/Taipei)`);
    console.log('');
  }

  /**
   * 主程式入口
   */
  async run() {
    const command = process.argv[2];

    // 載入環境變數
    envLoader.load();
    this.showBanner();

    switch (command) {
      case 'punch-in':
        console.log('[App] 手動執行上班打卡');
        await punchService.punchIn();
        break;

      case 'punch-out':
        console.log('[App] 手動執行下班打卡');
        await punchService.punchOut();
        break;

      case 'check-workday':
        await this.checkWorkday();
        break;

      case 'help':
        this.showHelp();
        break;

      default:
        // 預設: 啟動自動打卡排程
        await this.startScheduler();
        break;
    }
  }

  /**
   * 啟動自動打卡排程
   */
  async startScheduler() {
    const isWorkday = await taiwanCalendarService.isWorkday();
    console.log(`[App] 今天${isWorkday ? '是' : '不是'}工作日`);

    scheduler.start();

    // 保持程式運行
    console.log('[App] 程式持續運行中，按 Ctrl+C 可停止');
  }

  /**
   * 檢查今天是否為工作日
   */
  async checkWorkday() {
    const isWorkday = await taiwanCalendarService.isWorkday();
    console.log(`[App] 今天${isWorkday ? '是工作日' : '不是工作日 (假日/週末)'}`);
  }

  /**
   * 顯示說明
   */
  showHelp() {
    console.log('使用方式:');
    console.log('  node index.js              啟動自動打卡排程');
    console.log('  node index.js punch-in     手動上班打卡');
    console.log('  node index.js punch-out    手動下班打卡');
    console.log('  node index.js check-workday 檢查今天是否為工作日');
    console.log('  node index.js help         顯示此說明');
  }
}

const app = new MainApp();
app.run().catch((err) => {
  console.error(`[App] 啟動失敗: ${err.message}`);
  process.exit(1);
});
