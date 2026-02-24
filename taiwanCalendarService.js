const axios = require('axios');
const fs = require('fs');
const path = require('path');
const moment = require('moment-timezone');

const CALENDAR_BASE_URL = 'https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data';
const DATA_DIR = path.resolve(__dirname, 'data');

class TaiwanCalendarService {
  constructor() {
    this.cache = new Map();
  }

  async loadCalendarData(year) {
    if (this.cache.has(year)) {
      return this.cache.get(year);
    }

    // 嘗試從本地檔案載入
    const localPath = path.join(DATA_DIR, `${year}.json`);
    try {
      if (fs.existsSync(localPath)) {
        const data = JSON.parse(fs.readFileSync(localPath, 'utf-8'));
        this.cache.set(year, data);
        console.log(`[Calendar] 已從本地載入 ${year} 年日曆資料`);
        return data;
      }
    } catch (err) {
      console.warn(`[Calendar] 本地檔案讀取失敗: ${err.message}`);
    }

    // 從網路下載
    try {
      const url = `${CALENDAR_BASE_URL}/${year}.json`;
      console.log(`[Calendar] 正在下載 ${year} 年日曆資料...`);
      const response = await axios.get(url);
      const data = response.data;

      // 儲存到本地
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(localPath, JSON.stringify(data, null, 2));
      console.log(`[Calendar] 已下載並儲存 ${year} 年日曆資料`);

      this.cache.set(year, data);
      return data;
    } catch (err) {
      console.warn(`[Calendar] 無法下載 ${year} 年日曆資料: ${err.message}`);
      return null;
    }
  }

  async isWorkday(date) {
    const m = moment.tz(date || new Date(), 'Asia/Taipei');
    const year = m.year();
    const dateStr = m.format('YYYYMMDD');
    const dayOfWeek = m.day(); // 0=Sunday, 6=Saturday

    const calendarData = await this.loadCalendarData(year);

    if (calendarData) {
      const dayInfo = calendarData.find((d) => d.date === dateStr);

      if (dayInfo) {
        const isHoliday = dayInfo.isHoliday === true || dayInfo.isHoliday === 1;
        console.log(
          `[Calendar] ${dateStr}: ${dayInfo.name || '一般日'} - ${isHoliday ? '假日' : '工作日'}`
        );
        return !isHoliday;
      }
    }

    // 無日曆資料時，以週末判斷
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    console.log(
      `[Calendar] ${dateStr}: ${isWeekend ? '週末 (非工作日)' : '平日 (工作日)'} (無日曆資料，預設判斷)`
    );
    return !isWeekend;
  }
}

module.exports = new TaiwanCalendarService();
