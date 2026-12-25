const puppeteer = require('puppeteer');
const fs = require('fs');

const WEBHOOK_URL = process.env.WEBHOOK_URL;
const STORE_URL = 'https://shopeefood.vn/u/9BFeuSd';
const STATUS_FILE = 'status.txt';

const INTERVAL_MS = 10 * 1000;
const TOTAL_DURATION_MS = 4.5 * 60 * 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function sendWebhook(message) {
    const res = await fetch(WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: message })
    });
    if (!res.ok) console.error('Lỗi gửi webhook:', res.status);
}

async function run() {
    let lastStatus = fs.existsSync(STATUS_FILE)
        ? fs.readFileSync(STATUS_FILE, 'utf8').trim()
        : 'UNKNOWN';

    const browser = await puppeteer.launch({
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    });
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

    await page.setRequestInterception(true);
    page.on('request', (req) => {
        if (['image', 'stylesheet', 'font'].includes(req.resourceType())) {
            req.abort();
        } else {
            req.continue();
        }
    });

    const startTime = Date.now();
    let loggedDebug = false; // Chỉ in log kiểm tra 1 lần để đỡ rối

    while (Date.now() - startTime < TOTAL_DURATION_MS) {
        try {
            await page.goto(STORE_URL, { waitUntil: 'networkidle2', timeout: 25000 });
            const pageText = await page.evaluate(() => document.body.innerText);

            let currentStatus = 'UNKNOWN';
            if (pageText.includes('Đóng cửa') || pageText.includes('Tạm nghỉ') || pageText.includes('Hết giờ nhận đơn')) {
                currentStatus = 'CLOSED';
            } else if (pageText.includes('Mở cửa') || pageText.includes('Đang mở')) {
                currentStatus = 'OPEN';
            }

            console.log(`[${new Date().toLocaleTimeString('vi-VN')}] Cũ: ${lastStatus} | Mới: ${currentStatus}`);

            if (currentStatus === 'UNKNOWN' && !loggedDebug) {
                loggedDebug = true;
                console.log('--- DEBUG URL:', page.url());
                console.log('--- DEBUG TITLE:', await page.title());
                console.log('--- DEBUG TEXT:', pageText.replace(/\s+/g, ' ').slice(0, 500));
            }

            if (currentStatus === 'OPEN' && lastStatus !== 'OPEN') {
                await sendWebhook(`🟢 **ShopeeFood đã MỞ NHẬN ĐƠN!**\nĐặt ngay: ${STORE_URL}`);
            }

            if (currentStatus !== 'UNKNOWN' && currentStatus !== lastStatus) {
                lastStatus = currentStatus;
                fs.writeFileSync(STATUS_FILE, currentStatus);
            }
        } catch (err) {
            console.error(`[${new Date().toLocaleTimeString('vi-VN')}] Lỗi kiểm tra:`, err.message);
        }

        await sleep(INTERVAL_MS);
    }

    await browser.close();
}

run().catch(err => {
    console.error(err);
    process.exit(1);
});
