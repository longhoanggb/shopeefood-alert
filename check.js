const fs = require('fs');

const WEBHOOK_URL = process.env.WEBHOOK_URL;
const STORE_URL = 'https://shopeefood.vn/now-food/shop/743406';
const API_URL = 'https://gappapi.deliverynow.vn/api/delivery/get_detail?id_type=2&request_id=743406';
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

async function checkStatusViaAPI() {
    const res = await fetch(API_URL, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'X-Foody-Client-Type': '1',
            'X-Foody-App-Type': '1004',
            'X-Foody-Api-Version': '1',
            'X-Foody-Client-Language': 'vi',
            'Origin': 'https://shopeefood.vn',
            'Referer': STORE_URL
        }
    });

    if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
    }

    const data = await res.json();
    // Kiểm tra trạng thái mở cửa từ API
    if (data && data.reply && data.reply.delivery_detail) {
        const detail = data.reply.delivery_detail;
        const isOpen = detail.is_open === true;
        console.log(`Quán: ${detail.name} | is_open: ${detail.is_open}`);
        return isOpen ? 'OPEN' : 'CLOSED';
    }

    console.log('--- DEBUG API:', JSON.stringify(data).slice(0, 300));
    return 'UNKNOWN';
}

async function run() {
    let lastStatus = fs.existsSync(STATUS_FILE)
        ? fs.readFileSync(STATUS_FILE, 'utf8').trim()
        : 'UNKNOWN';

    const startTime = Date.now();

    while (Date.now() - startTime < TOTAL_DURATION_MS) {
        try {
            const currentStatus = await checkStatusViaAPI();
            console.log(`[${new Date().toLocaleTimeString('vi-VN')}] Cũ: ${lastStatus} | Mới: ${currentStatus}`);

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
}

run().catch(err => {
    console.error(err);
    process.exit(1);
});
