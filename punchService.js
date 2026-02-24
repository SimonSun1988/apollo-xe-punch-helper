const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const envLoader = require('./envLoader');

const LOGIN_URL =
  'https://auth.mayohr.com/HRM/Account/Login?original_target=https%3A%2F%2Fapolloxe.mayohr.com%2Ftube&lang=undefined';

class PunchService {
  constructor() {
    this.browser = null;
    this.page = null;
  }

  /**
   * 取得 Chrome 執行檔路徑
   */
  getChromePath() {
    const customPath = envLoader.get('CHROME_PATH');
    if (customPath && fs.existsSync(customPath)) {
      return customPath;
    }

    const platform = process.platform;
    const paths = {
      darwin: [
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Chromium.app/Contents/MacOS/Chromium',
      ],
      linux: [
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/snap/bin/chromium',
      ],
      win32: [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      ],
    };

    const candidates = paths[platform] || [];
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        console.log(`[Punch] 偵測到 Chrome: ${p}`);
        return p;
      }
    }

    throw new Error(
      '找不到 Chrome 瀏覽器，請在 .env 中設定 CHROME_PATH'
    );
  }

  /**
   * 啟動瀏覽器
   */
  async launchBrowser() {
    const chromePath = this.getChromePath();
    const showBrowser = envLoader.get('SHOW_BROWSER', 'true') === 'true';

    console.log(`[Punch] 啟動瀏覽器 (headless: ${!showBrowser})...`);

    this.browser = await puppeteer.launch({
      executablePath: chromePath,
      headless: !showBrowser,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--window-size=1280,800',
      ],
      defaultViewport: { width: 1280, height: 800 },
    });

    this.page = await this.browser.newPage();
    this.page.setDefaultTimeout(30000);

    console.log('[Punch] 瀏覽器已啟動');
  }

  /**
   * 登入 Apollo XE
   */
  async login() {
    const employeeId = envLoader.get('EMPLOYEE_ID');
    const password = envLoader.get('PASSWORD');

    console.log('[Punch] 正在前往登入頁面...');
    await this.page.goto(LOGIN_URL, { waitUntil: 'networkidle0', timeout: 60000 });

    // 等待頁面載入完成
    await this.delay(2000);

    console.log('[Punch] 正在填入帳號密碼...');

    // 策略：使用多重 selector 定位輸入欄位
    const accountInput = await this.findElement([
      'input[name="LoginId"]',
      'input[name="loginId"]',
      'input[name="account"]',
      'input[name="Account"]',
      'input[name="username"]',
      'input[name="UserName"]',
      'input[id="LoginId"]',
      'input[id="loginId"]',
      'input[placeholder*="帳號"]',
      'input[placeholder*="員工"]',
      'input[placeholder*="email"]',
      'input[placeholder*="Email"]',
      'input[type="text"]:not([style*="display: none"])',
      'input[type="email"]:not([style*="display: none"])',
    ]);

    if (!accountInput) {
      await this.debugPageElements();
      throw new Error('找不到帳號輸入欄位');
    }

    // 清除欄位後輸入
    await accountInput.click({ clickCount: 3 });
    await accountInput.type(employeeId, { delay: 50 });
    console.log('[Punch] 已輸入帳號');

    const passwordInput = await this.findElement([
      'input[name="Password"]',
      'input[name="password"]',
      'input[id="Password"]',
      'input[id="password"]',
      'input[type="password"]',
    ]);

    if (!passwordInput) {
      await this.debugPageElements();
      throw new Error('找不到密碼輸入欄位');
    }

    await passwordInput.click({ clickCount: 3 });
    await passwordInput.type(password, { delay: 50 });
    console.log('[Punch] 已輸入密碼');

    // 點擊登入按鈕
    const loginButton = await this.findElement([
      'button[type="submit"]',
      'input[type="submit"]',
      'button.btn-login',
      'button.login-btn',
      '#loginBtn',
      '#login-btn',
    ]);

    if (!loginButton) {
      // 嘗試用文字內容找按鈕
      const btnByText = await this.findElementByText(['登入', '登錄', 'Login', 'Sign In']);
      if (btnByText) {
        await btnByText.click();
      } else {
        await this.debugPageElements();
        throw new Error('找不到登入按鈕');
      }
    } else {
      await loginButton.click();
    }

    console.log('[Punch] 已點擊登入，等待跳轉...');

    // 等待頁面跳轉到 Apollo XE
    await this.page.waitForNavigation({ waitUntil: 'networkidle0', timeout: 60000 }).catch(() => {
      console.log('[Punch] 等待跳轉超時，嘗試繼續...');
    });

    await this.delay(3000);

    const currentUrl = this.page.url();
    console.log(`[Punch] 目前頁面: ${currentUrl}`);

    if (currentUrl.includes('Login') || currentUrl.includes('login')) {
      throw new Error('登入失敗，請檢查帳號密碼是否正確');
    }

    console.log('[Punch] 登入成功！');
  }

  /**
   * 執行打卡 (上班)
   */
  async punchIn() {
    try {
      await this.launchBrowser();
      await this.login();
      await this.executePunch('上班');
    } catch (err) {
      console.error(`[Punch] 上班打卡失敗: ${err.message}`);
      await this.takeScreenshot('punch-in-error');
    } finally {
      await this.closeBrowser();
    }
  }

  /**
   * 執行打卡 (下班)
   */
  async punchOut() {
    try {
      await this.launchBrowser();
      await this.login();
      await this.executePunch('下班');
    } catch (err) {
      console.error(`[Punch] 下班打卡失敗: ${err.message}`);
      await this.takeScreenshot('punch-out-error');
    } finally {
      await this.closeBrowser();
    }
  }

  /**
   * 執行打卡動作
   */
  async executePunch(type) {
    console.log(`[Punch] 準備${type}打卡...`);

    // 確保在正確頁面
    const currentUrl = this.page.url();
    if (!currentUrl.includes('apolloxe.mayohr.com')) {
      console.log('[Punch] 正在前往 Apollo XE 首頁...');
      await this.page.goto('https://apolloxe.mayohr.com/tube', {
        waitUntil: 'networkidle0',
        timeout: 60000,
      });
      await this.delay(3000);
    }

    // 步驟 1: 找到並點擊「我要打卡」按鈕
    console.log('[Punch] 正在尋找「我要打卡」按鈕...');

    let punchButton = await this.findElementByText([
      '我要打卡',
      '打卡',
      'Punch',
    ]);

    if (!punchButton) {
      // 嘗試用 selector 找
      punchButton = await this.findElement([
        'button[class*="punch"]',
        'div[class*="punch"]',
        'a[class*="punch"]',
        '[data-target*="punch"]',
        '[onclick*="punch"]',
      ]);
    }

    if (!punchButton) {
      await this.debugPageElements();
      throw new Error('找不到「我要打卡」按鈕');
    }

    await punchButton.click();
    console.log('[Punch] 已點擊「我要打卡」');

    // 等待彈窗出現
    await this.delay(2000);

    // 步驟 2: 在彈窗中點擊「上班」或「下班」
    console.log(`[Punch] 正在尋找「${type}」按鈕...`);

    const punchTypeTexts =
      type === '上班'
        ? ['上班打卡', '上班', 'Clock In']
        : ['下班打卡', '下班', 'Clock Out'];

    let typeButton = await this.findElementByText(punchTypeTexts);

    if (!typeButton) {
      // 嘗試在 modal/dialog 中尋找
      typeButton = await this.findElement([
        `.modal button`,
        `.dialog button`,
        `[role="dialog"] button`,
        `.popup button`,
        `.overlay button`,
      ]);

      if (typeButton) {
        // 確認按鈕文字是否匹配
        const btnText = await this.page.evaluate((el) => el.textContent, typeButton);
        const matchKeyword = type === '上班' ? '上班' : '下班';
        if (!btnText.includes(matchKeyword)) {
          // 在 modal 中尋找所有按鈕並找到匹配的
          typeButton = await this.page.evaluate((keyword) => {
            const buttons = document.querySelectorAll(
              '.modal button, .dialog button, [role="dialog"] button, .popup button, .ant-modal button, .el-dialog button'
            );
            for (const btn of buttons) {
              if (btn.textContent.includes(keyword)) {
                return btn;
              }
            }
            return null;
          }, matchKeyword);

          if (typeButton) {
            typeButton = await this.page.$(
              `::-p-text(${matchKeyword})`
            ).catch(() => null);
          }
        }
      }
    }

    if (!typeButton) {
      await this.takeScreenshot(`punch-${type}-modal`);
      await this.debugPageElements();
      throw new Error(`找不到「${type}」按鈕`);
    }

    await typeButton.click();
    console.log(`[Punch] 已點擊「${type}」按鈕`);

    // 等待打卡結果
    await this.delay(3000);
    await this.takeScreenshot(`punch-${type}-result`);

    console.log(`[Punch] ${type}打卡完成！`);

    // 保持瀏覽器開啟一段時間供確認
    const showBrowser = envLoader.get('SHOW_BROWSER', 'true') === 'true';
    if (showBrowser) {
      console.log('[Punch] 瀏覽器將保持開啟 15 秒供確認...');
      await this.delay(15000);
    }
  }

  /**
   * 透過多重 selector 尋找元素
   */
  async findElement(selectors) {
    for (const selector of selectors) {
      try {
        const element = await this.page.$(selector);
        if (element) {
          const isVisible = await this.page.evaluate((el) => {
            const style = window.getComputedStyle(el);
            return (
              style.display !== 'none' &&
              style.visibility !== 'hidden' &&
              style.opacity !== '0'
            );
          }, element);

          if (isVisible) {
            console.log(`[Punch] 找到元素: ${selector}`);
            return element;
          }
        }
      } catch {
        // selector 無效，繼續嘗試下一個
      }
    }
    return null;
  }

  /**
   * 透過文字內容尋找按鈕或可點擊元素
   */
  async findElementByText(texts) {
    for (const text of texts) {
      try {
        const element = await this.page.evaluate((searchText) => {
          // 搜尋 button, a, div, span 等可點擊元素
          const tags = ['button', 'a', 'div', 'span', 'input'];
          for (const tag of tags) {
            const elements = document.querySelectorAll(tag);
            for (const el of elements) {
              if (
                el.textContent.trim().includes(searchText) ||
                el.value === searchText
              ) {
                const style = window.getComputedStyle(el);
                if (
                  style.display !== 'none' &&
                  style.visibility !== 'hidden'
                ) {
                  el.setAttribute('data-punch-found', 'true');
                  return true;
                }
              }
            }
          }
          return false;
        }, text);

        if (element) {
          const found = await this.page.$('[data-punch-found="true"]');
          if (found) {
            // 清除標記
            await this.page.evaluate((el) => {
              el.removeAttribute('data-punch-found');
            }, found);
            console.log(`[Punch] 找到文字元素: "${text}"`);
            return found;
          }
        }
      } catch {
        // 繼續嘗試
      }
    }
    return null;
  }

  /**
   * Debug: 列出頁面上的元素資訊
   */
  async debugPageElements() {
    try {
      const info = await this.page.evaluate(() => {
        const result = {
          url: window.location.href,
          title: document.title,
          inputs: [],
          buttons: [],
        };

        document.querySelectorAll('input').forEach((el) => {
          result.inputs.push({
            type: el.type,
            name: el.name,
            id: el.id,
            placeholder: el.placeholder,
            className: el.className.substring(0, 50),
          });
        });

        document
          .querySelectorAll('button, a[role="button"], [type="submit"]')
          .forEach((el) => {
            result.buttons.push({
              tag: el.tagName,
              text: el.textContent.trim().substring(0, 50),
              id: el.id,
              className: el.className.substring(0, 50),
            });
          });

        return result;
      });

      console.log('[Debug] 頁面資訊:');
      console.log(`  URL: ${info.url}`);
      console.log(`  Title: ${info.title}`);
      console.log(`  Inputs (${info.inputs.length}):`);
      info.inputs.forEach((input, i) => {
        console.log(
          `    [${i}] type=${input.type} name=${input.name} id=${input.id} placeholder=${input.placeholder}`
        );
      });
      console.log(`  Buttons (${info.buttons.length}):`);
      info.buttons.forEach((btn, i) => {
        console.log(
          `    [${i}] <${btn.tag}> text="${btn.text}" id=${btn.id}`
        );
      });
    } catch (err) {
      console.error(`[Debug] 無法取得頁面資訊: ${err.message}`);
    }
  }

  /**
   * 截圖儲存
   */
  async takeScreenshot(name) {
    try {
      const dir = path.resolve(__dirname, 'screenshots');
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const filename = `${name}-${Date.now()}.png`;
      const filepath = path.join(dir, filename);
      await this.page.screenshot({ path: filepath, fullPage: true });
      console.log(`[Punch] 截圖已儲存: ${filepath}`);
    } catch (err) {
      console.error(`[Punch] 截圖失敗: ${err.message}`);
    }
  }

  /**
   * 關閉瀏覽器
   */
  async closeBrowser() {
    if (this.browser) {
      try {
        await this.browser.close();
        console.log('[Punch] 瀏覽器已關閉');
      } catch (err) {
        console.error(`[Punch] 關閉瀏覽器失敗: ${err.message}`);
      }
      this.browser = null;
      this.page = null;
    }
  }

  /**
   * 延遲
   */
  delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

module.exports = new PunchService();
