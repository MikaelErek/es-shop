// Локальная копия каталога. Используется, когда бэкенд недоступен
// (страницу открыли как статику или PHP не запущен). Данные совпадают с schema.sql.
window.EC_FALLBACK = {
  categories: [
    { id: 1, name: 'Arduino', slug: 'arduino' },
    { id: 2, name: 'ESP32 / ESP8266', slug: 'esp' },
    { id: 3, name: 'Raspberry Pi Pico', slug: 'pico' },
    { id: 4, name: 'STM32', slug: 'stm32' },
    { id: 5, name: 'Микросхемы', slug: 'ics' },
    { id: 6, name: 'Датчики', slug: 'sensors' },
    { id: 7, name: 'Модули', slug: 'modules' }
  ],
  products: [
    { id: 1, name: 'Arduino Uno R3', category_id: 1, price: 1490, stock: 25, short_desc: 'Классическая плата для обучения и прототипов.', specs: { mcu: 'ATmega328P', freq_mhz: 16, memory: '32 КБ Flash / 2 КБ SRAM', gpio: 14, interfaces: 'UART, SPI, I2C', voltage: '5 В', size_mm: '68.6×53.4' } },
    { id: 2, name: 'Arduino Nano', category_id: 1, price: 690, stock: 40, short_desc: 'Компактная плата для макетных плат.', specs: { mcu: 'ATmega328P', freq_mhz: 16, memory: '32 КБ Flash / 2 КБ SRAM', gpio: 14, interfaces: 'UART, SPI, I2C', voltage: '5 В', size_mm: '45×18' } },
    { id: 3, name: 'Arduino Mega 2560', category_id: 1, price: 2490, stock: 8, short_desc: 'Много портов для больших проектов.', specs: { mcu: 'ATmega2560', freq_mhz: 16, memory: '256 КБ Flash / 8 КБ SRAM', gpio: 54, interfaces: '4×UART, SPI, I2C', voltage: '5 В', size_mm: '101.5×53.3' } },
    { id: 4, name: 'ESP32 DevKit V1', category_id: 2, price: 690, stock: 60, short_desc: 'Wi-Fi + Bluetooth, двухъядерный контроллер.', specs: { mcu: 'ESP32-WROOM-32', freq_mhz: 240, memory: '4 МБ Flash / 520 КБ SRAM', gpio: 25, interfaces: 'UART, SPI, I2C, I2S, CAN, Wi-Fi, BLE', voltage: '3.3 В', size_mm: '51×28' } },
    { id: 5, name: 'ESP32-C3 SuperMini', category_id: 2, price: 590, stock: 35, short_desc: 'Крошечная плата на RISC-V с Wi-Fi и BLE.', specs: { mcu: 'ESP32-C3', freq_mhz: 160, memory: '4 МБ Flash / 400 КБ SRAM', gpio: 11, interfaces: 'UART, SPI, I2C, USB, Wi-Fi, BLE', voltage: '3.3 В', size_mm: '22.5×18' } },
    { id: 6, name: 'ESP8266 NodeMCU v3', category_id: 2, price: 520, stock: 0, short_desc: 'Бюджетная Wi-Fi плата (нет в наличии).', specs: { mcu: 'ESP8266EX', freq_mhz: 80, memory: '4 МБ Flash / 80 КБ SRAM', gpio: 11, interfaces: 'UART, SPI, I2C, Wi-Fi', voltage: '3.3 В', size_mm: '58×31' } },
    { id: 7, name: 'Raspberry Pi Pico', category_id: 3, price: 450, stock: 70, short_desc: 'Плата на RP2040 с PIO.', specs: { mcu: 'RP2040', freq_mhz: 133, memory: '2 МБ Flash / 264 КБ SRAM', gpio: 26, interfaces: 'UART, SPI, I2C, PIO, USB', voltage: '3.3 В', size_mm: '51×21' } },
    { id: 8, name: 'Raspberry Pi Pico W', category_id: 3, price: 790, stock: 45, short_desc: 'Pico со встроенным Wi-Fi.', specs: { mcu: 'RP2040', freq_mhz: 133, memory: '2 МБ Flash / 264 КБ SRAM', gpio: 26, interfaces: 'UART, SPI, I2C, PIO, USB, Wi-Fi', voltage: '3.3 В', size_mm: '51×21' } },
    { id: 9, name: 'STM32 Blue Pill', category_id: 4, price: 420, stock: 50, short_desc: 'Cortex-M3 на STM32F103C8T6.', specs: { mcu: 'STM32F103C8T6', freq_mhz: 72, memory: '64 КБ Flash / 20 КБ SRAM', gpio: 37, interfaces: 'UART, SPI, I2C, CAN, USB', voltage: '3.3 В', size_mm: '53×22' } },
    { id: 10, name: 'STM32 Black Pill F411CE', category_id: 4, price: 890, stock: 22, short_desc: 'Cortex-M4F с FPU, 100 МГц.', specs: { mcu: 'STM32F411CEU6', freq_mhz: 100, memory: '512 КБ Flash / 128 КБ SRAM', gpio: 35, interfaces: 'UART, SPI, I2C, USB OTG', voltage: '3.3 В', size_mm: '53×21' } },
    { id: 11, name: 'NE555 (DIP-8)', category_id: 5, price: 35, stock: 500, short_desc: 'Классический таймер.', specs: { type: 'Таймер', voltage: '4.5–16 В', package: 'DIP-8' } },
    { id: 12, name: 'L293D (DIP-16)', category_id: 5, price: 140, stock: 120, short_desc: 'Драйвер двигателей, 2 канала, 0.6 А.', specs: { type: 'Драйвер H-моста', voltage: '4.5–36 В', package: 'DIP-16' } },
    { id: 13, name: 'DHT22 (AM2302)', category_id: 6, price: 390, stock: 80, short_desc: 'Датчик температуры и влажности.', specs: { type: 'Температура/влажность', voltage: '3.3–5 В', interfaces: '1-Wire-подобный' } },
    { id: 14, name: 'BME280 модуль', category_id: 6, price: 450, stock: 55, short_desc: 'Температура, влажность, давление.', specs: { type: 'Окружающая среда', voltage: '1.8–3.6 В', interfaces: 'I2C, SPI' } },
    { id: 15, name: 'HC-SR04', category_id: 6, price: 150, stock: 200, short_desc: 'Ультразвуковой дальномер 2–400 см.', specs: { type: 'Расстояние', voltage: '5 В', interfaces: 'Trig/Echo' } },
    { id: 16, name: 'Реле 5 В, 1 канал', category_id: 7, price: 180, stock: 90, short_desc: 'Модуль реле с оптроном.', specs: { type: 'Реле', voltage: '5 В', interfaces: 'GPIO' } }
  ]
};