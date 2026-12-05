document.addEventListener('DOMContentLoaded', function() {
    // Элементы DOM
    const tengeInput = document.getElementById('tenge-input');
    const convertBtn = document.getElementById('convert-btn');
    const resetBtn = document.getElementById('reset-btn');
    const resultSection = document.getElementById('result-section');
    const baseResult = document.getElementById('base-result');
    const withCommission = document.getElementById('with-commission');
    const finalResult = document.getElementById('final-result');
    const exchangeRateElement = document.getElementById('exchange-rate');
    const updateDateElement = document.getElementById('update-date');
    const updateRateBtn = document.getElementById('update-rate');

    // Переменные для данных
    const FALLBACK_RATE = 0.1523;
    let exchangeRate = FALLBACK_RATE;

    // Инициализация приложения
    initApp();

    // Функция инициализации
    function initApp() {
        // Установка даты обновления
        updateDateElement.textContent = getCurrentDate();

        // Загрузка курса валют
        loadExchangeRate();

        // Настройка обработчиков событий
        convertBtn.addEventListener('click', handleConvert);
        resetBtn.addEventListener('click', handleReset);
        tengeInput.addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                handleConvert();
            }
        });
        updateRateBtn.addEventListener('click', loadExchangeRate);
        // Установка обработчиков для подсказок
        initTooltips();

        // Установим начальный курс в интерфейсе
        exchangeRateElement.textContent = `1 ₸ = ${exchangeRate.toFixed(4)} ₽`;
    }

    // Функция загрузки курса валют
    async function loadExchangeRate() {
        const originalButtonText = updateRateBtn.textContent;
        try {
            exchangeRateElement.textContent = 'загружается...';
            updateRateBtn.disabled = true;
            updateRateBtn.textContent = 'Загрузка...';
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 10000);
            let response;
            try {
                response = await fetch('https://open.er-api.com/v6/latest/KZT', { cache: 'no-store', signal: controller.signal });
            } finally {
                clearTimeout(timeout);
            }
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            const currentRate = Number(data?.rates?.RUB);
            if (data?.result !== 'success' || !Number.isFinite(currentRate) || currentRate <= 0) {
                throw new Error('В ответе API нет корректного курса KZT/RUB');
            }
            exchangeRate = currentRate;
            const rateDate = data.time_last_update_utc ? new Date(data.time_last_update_utc) : new Date();
            try { localStorage.setItem('tengeRublesRate', JSON.stringify({ rate: currentRate, date: rateDate.toISOString() })); } catch {}
            exchangeRateElement.textContent = `1 ₸ = ${exchangeRate.toFixed(4)} ₽`;
            updateDateElement.textContent = rateDate.toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
            if (tengeInput.value) handleConvert();
            showNotification('Курс обновлён.', 'success');
        } catch (error) {
            console.error('Ошибка загрузки курса:', error);
            let cached = null;
            try { cached = JSON.parse(localStorage.getItem('tengeRublesRate') || 'null'); } catch {}
            if (Number.isFinite(Number(cached?.rate)) && Number(cached.rate) > 0) {
                exchangeRate = Number(cached.rate);
                exchangeRateElement.textContent = `1 ₸ = ${exchangeRate.toFixed(4)} ₽ (сохранённый курс)`;
                updateDateElement.textContent = cached.date ? new Date(cached.date).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }) : 'дата неизвестна';
                showNotification('Нет связи с источником. Используется сохранённый курс.', 'warning');
            } else {
                exchangeRate = FALLBACK_RATE;
                exchangeRateElement.textContent = `1 ₸ = ${exchangeRate.toFixed(4)} ₽ (оценочный курс)`;
                updateDateElement.textContent = 'нет данных';
                showNotification('Нет связи с источником. Показан оценочный курс; проверьте его перед использованием.', 'warning');
            }
        } finally {
            updateRateBtn.disabled = false;
            updateRateBtn.textContent = originalButtonText;
        }
    }

    // Функция конвертации
    function handleConvert() {
        const tengeValue = parseFloat(tengeInput.value);

        // Проверка ввода
        if (!Number.isFinite(tengeValue) || tengeValue <= 0) {
            showNotification('Введите корректную сумму в тенге', 'error');
            return;
        }

        if (!exchangeRate) {
            showNotification('Курс валют не загружен. Попробуйте обновить курс.', 'error');
            return;
        }

        // Расчеты
        const baseRubles = tengeValue * exchangeRate;
        const withCommissionValue = baseRubles * 1.08; // +8%
        const finalValue = withCommissionValue + 100; // +100 ₽

        // Отображение результатов
        baseResult.textContent = `${formatCurrency(baseRubles)} ₽`;
        withCommission.textContent = `${formatCurrency(withCommissionValue)} ₽`;
        finalResult.textContent = `${formatCurrency(finalValue)} ₽`;

        // Показываем секцию с результатами
        resultSection.classList.remove('hidden');

        // Прокручиваем к результатам
        resultSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

        // Покажем пример для понимания масштаба
        console.log(`Конвертация: ${tengeValue} KZT × ${exchangeRate} = ${baseRubles.toFixed(2)} RUB`);
    }

    // Функция сброса
    function handleReset() {
        tengeInput.value = '';
        resultSection.classList.add('hidden');
        tengeInput.focus();
    }

    // Функция форматирования валюты
    function formatCurrency(value) {
        return value.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    }

    // Функция получения текущей даты
    function getCurrentDate() {
        const now = new Date();
        const options = {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        };
        return now.toLocaleString('ru-RU', options);
    }

    // Общую тему страницы переключает /js/site.js.

    // Функция отображения уведомлений
    function showNotification(message, type = 'info') {
        // Определяем цвет в зависимости от типа
        let bgColor, textColor;
        switch(type) {
            case 'error':
                bgColor = '#e74c3c';
                textColor = '#ffffff';
                break;
            case 'success':
                bgColor = '#2ecc71';
                textColor = '#ffffff';
                break;
            case 'warning':
                bgColor = '#f39c12';
                textColor = '#000000';
                break;
            default:
                bgColor = '#3498db';
                textColor = '#ffffff';
        }

        // Создаем уведомление
        const notification = document.createElement('div');
        notification.className = 'notification';
        notification.textContent = message;
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: ${bgColor};
            color: ${textColor};
            padding: 15px 20px;
            border-radius: 8px;
            z-index: 1000;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            animation: slideIn 0.3s ease;
            max-width: 300px;
            font-weight: 500;
        `;

        document.body.appendChild(notification);

        // Удаляем уведомление через 4 секунды
        setTimeout(() => {
            notification.style.animation = 'slideOut 0.3s ease';
            setTimeout(() => document.body.removeChild(notification), 300);
        }, 4000);
    }

    // Инициализация подсказок
    function initTooltips() {
        const tooltips = document.querySelectorAll('.tooltip');

        tooltips.forEach(tooltip => {
            const tooltipText = tooltip.getAttribute('data-tooltip');

            tooltip.addEventListener('mouseenter', function(e) {
                const tooltipEl = document.createElement('div');
                tooltipEl.className = 'tooltip-content';
                tooltipEl.textContent = tooltipText;
                tooltipEl.style.cssText = `
                    position: absolute;
                    background: var(--text-primary);
                    color: var(--bg-primary);
                    padding: 8px 12px;
                    border-radius: 6px;
                    font-size: 0.9rem;
                    z-index: 100;
                    max-width: 250px;
                    white-space: normal;
                    box-shadow: 0 4px 12px rgba(0,0,0,0.15);
                    transform: translate(-50%, -100%);
                    top: -10px;
                    left: 50%;
                `;

                document.body.appendChild(tooltipEl);
                tooltip._tooltipEl = tooltipEl;
            });

            tooltip.addEventListener('mouseleave', function() {
                if (tooltip._tooltipEl) {
                    document.body.removeChild(tooltip._tooltipEl);
                    tooltip._tooltipEl = null;
                }
            });
        });
    }

    // Добавляем стили для анимации уведомлений
    const style = document.createElement('style');
    style.textContent = `
        @keyframes slideIn {
            from { transform: translateX(100%); opacity: 0; }
            to { transform: translateX(0); opacity: 1; }
        }
        @keyframes slideOut {
            from { transform: translateX(0); opacity: 1; }
            to { transform: translateX(100%); opacity: 0; }
        }
    `;
    document.head.appendChild(style);

    // Добавим пример расчета для наглядности
    console.log('Пример расчета:');
    console.log('1000 тенге = 1000 × 0.1523 = 152.30 руб');
    console.log('+8% комиссия = 152.30 × 1.08 = 164.48 руб');
    console.log('+100 руб комиссия Steam = 264.48 руб');
});
