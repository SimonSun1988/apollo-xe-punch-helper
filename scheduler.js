const { CronJob } = require('cron');
const moment = require('moment-timezone');
const punchService = require('./punchService');
const taiwanCalendarService = require('./taiwanCalendarService');
const envLoader = require('./envLoader');

class PunchScheduler {
  constructor() {
    this.jobs = [];
  }

  /**
   * 從 HHmm 格式解析時間
   */
  parseTime(timeStr) {
    const h = parseInt(timeStr.substring(0, 2), 10);
    const m = parseInt(timeStr.substring(2, 4), 10);
    return { hour: h, minute: m };
  }

  /**
   * 計算隨機延遲 (毫秒)
   */
  getRandomDelay(startTimeStr, endTimeStr) {
    const start = this.parseTime(startTimeStr);
    const end = this.parseTime(endTimeStr);

    const startMinutes = start.hour * 60 + start.minute;
    const endMinutes = end.hour * 60 + end.minute;
    const rangeMinutes = endMinutes - startMinutes;

    if (rangeMinutes <= 0) return 0;

    const randomMinutes = Math.random() * rangeMinutes;
    return Math.floor(randomMinutes * 60 * 1000);
  }

  /**
   * 啟動排程器
   */
  start() {
    const punchInStart = envLoader.get('PUNCH_IN_START', '0900');
    const punchInEnd = envLoader.get('PUNCH_IN_END', '0905');
    const punchOutStart = envLoader.get('PUNCH_OUT_START', '1505');
    const punchOutEnd = envLoader.get('PUNCH_OUT_END', '1510');

    const inTime = this.parseTime(punchInStart);
    const outTime = this.parseTime(punchOutStart);

    console.log('[Scheduler] 設定打卡排程:');
    console.log(`  上班: ${punchInStart} ~ ${punchInEnd} 隨機打卡`);
    console.log(`  下班: ${punchOutStart} ~ ${punchOutEnd} 隨機打卡`);

    // 上班打卡 Cron Job - 在時間範圍起點觸發
    const punchInJob = new CronJob(
      `0 ${inTime.minute} ${inTime.hour} * * *`,
      async () => {
        await this.handlePunch('上班', punchInStart, punchInEnd);
      },
      null,
      false,
      'Asia/Taipei'
    );

    // 下班打卡 Cron Job - 在時間範圍起點觸發
    const punchOutJob = new CronJob(
      `0 ${outTime.minute} ${outTime.hour} * * *`,
      async () => {
        await this.handlePunch('下班', punchOutStart, punchOutEnd);
      },
      null,
      false,
      'Asia/Taipei'
    );

    punchInJob.start();
    punchOutJob.start();

    this.jobs.push(punchInJob, punchOutJob);

    const now = moment().tz('Asia/Taipei');
    console.log(`[Scheduler] 排程已啟動 (目前時間: ${now.format('YYYY-MM-DD HH:mm:ss')})`);
    console.log('[Scheduler] 等待下次打卡時間...');
  }

  /**
   * 處理打卡邏輯
   */
  async handlePunch(type, startTime, endTime) {
    const now = moment().tz('Asia/Taipei');
    console.log(`\n${'='.repeat(50)}`);
    console.log(`[Scheduler] ${now.format('YYYY-MM-DD HH:mm:ss')} - ${type}打卡排程觸發`);

    // 檢查是否為工作日
    const isWorkday = await taiwanCalendarService.isWorkday();
    if (!isWorkday) {
      console.log(`[Scheduler] 今天不是工作日，跳過${type}打卡`);
      return;
    }

    // 計算隨機延遲
    const delayMs = this.getRandomDelay(startTime, endTime);
    const delayMinutes = (delayMs / 1000 / 60).toFixed(1);
    const executeTime = moment().tz('Asia/Taipei').add(delayMs, 'milliseconds');

    console.log(
      `[Scheduler] 隨機延遲 ${delayMinutes} 分鐘，預計 ${executeTime.format('HH:mm:ss')} 執行`
    );

    // 等待隨機延遲
    await new Promise((resolve) => setTimeout(resolve, delayMs));

    // 執行打卡
    console.log(`[Scheduler] 開始執行${type}打卡...`);
    try {
      if (type === '上班') {
        await punchService.punchIn();
      } else {
        await punchService.punchOut();
      }
      console.log(`[Scheduler] ${type}打卡完成！`);
    } catch (err) {
      console.error(`[Scheduler] ${type}打卡失敗: ${err.message}`);
    }

    console.log(`${'='.repeat(50)}\n`);
  }

  /**
   * 停止所有排程
   */
  stop() {
    this.jobs.forEach((job) => job.stop());
    this.jobs = [];
    console.log('[Scheduler] 所有排程已停止');
  }
}

module.exports = new PunchScheduler();
