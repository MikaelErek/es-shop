-- Интернет-магазин электронных компонентов: схема и демо-данные
-- Запуск: mysql -u root -p < schema.sql
CREATE DATABASE IF NOT EXISTS ec_shop
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ec_shop;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS board_components, order_items, orders, users, products, categories;
SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE categories (
  id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name  VARCHAR(100) NOT NULL,
  slug  VARCHAR(100) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE products (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name         VARCHAR(150) NOT NULL,
  category_id  INT UNSIGNED NOT NULL,
  price        DECIMAL(10,2) NOT NULL,
  currency     CHAR(3) NOT NULL DEFAULT 'RUB',
  stock        INT UNSIGNED NOT NULL DEFAULT 0,
  short_desc   VARCHAR(300) NOT NULL DEFAULT '',
  -- mcu, freq_mhz, memory, gpio, interfaces, voltage, size_mm
  specs        JSON NULL,
  -- путь к .glb; NULL => фронтенд строит процедурную плату
  model_3d     VARCHAR(255) NULL,
  PRIMARY KEY (id),
  KEY idx_products_category (category_id),
  CONSTRAINT fk_products_category FOREIGN KEY (category_id)
    REFERENCES categories (id) ON DELETE RESTRICT,
  CONSTRAINT chk_products_price CHECK (price >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE orders (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  -- вида EC-2026-000123; при вставке временный, затем обновляется по id
  public_number    VARCHAR(20) NOT NULL,
  customer_name    VARCHAR(100) NOT NULL,
  phone            VARCHAR(20)  NOT NULL,
  email            VARCHAR(150) NOT NULL,
  city             VARCHAR(100) NOT NULL,
  address          VARCHAR(255) NOT NULL,
  zip              VARCHAR(10)  NOT NULL,
  delivery_method  VARCHAR(20)  NOT NULL,
  payment_method   VARCHAR(20)  NOT NULL,
  total            DECIMAL(12,2) NOT NULL,
  status           ENUM('new','paid_demo','processing','shipped','done','cancelled')
                   NOT NULL DEFAULT 'new',
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_orders_public_number (public_number),
  KEY idx_orders_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE order_items (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id         INT UNSIGNED NOT NULL,
  product_id       INT UNSIGNED NOT NULL,
  qty              INT UNSIGNED NOT NULL,
  price_at_order   DECIMAL(10,2) NOT NULL,  -- цена на момент заказа
  PRIMARY KEY (id),
  KEY idx_items_order (order_id),
  KEY idx_items_product (product_id),
  CONSTRAINT fk_items_order FOREIGN KEY (order_id)
    REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_items_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON DELETE RESTRICT,
  CONSTRAINT chk_items_qty CHECK (qty > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Детали 3D-платы для хотспотов.
-- Единицы сцены ≈ 1 см, плата лежит в плоскости XZ, y — вверх, центр платы в (0,0,0).
-- Колонки voltage и typical_use добавлены сверх базового ТЗ: они нужны боковой панели вьюера.
CREATE TABLE board_components (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id   INT UNSIGNED NOT NULL,
  name         VARCHAR(100) NOT NULL,
  role         VARCHAR(150) NOT NULL,   -- что это
  power        VARCHAR(150) NOT NULL,   -- потребление / допустимый ток
  voltage      VARCHAR(80)  NOT NULL DEFAULT '',
  purpose      VARCHAR(400) NOT NULL,   -- назначение
  typical_use  VARCHAR(300) NOT NULL DEFAULT '',
  x DECIMAL(6,3) NOT NULL DEFAULT 0,
  y DECIMAL(6,3) NOT NULL DEFAULT 0,
  z DECIMAL(6,3) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_bc_product (product_id),
  CONSTRAINT fk_bc_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===== Демо-данные =====
INSERT INTO categories (id, name, slug) VALUES
 (1,'Arduino','arduino'),
 (2,'ESP32 / ESP8266','esp'),
 (3,'Raspberry Pi Pico','pico'),
 (4,'STM32','stm32'),
 (5,'Микросхемы','ics'),
 (6,'Датчики','sensors'),
 (7,'Модули','modules');

INSERT INTO products (id, name, category_id, price, stock, short_desc, specs) VALUES
 (1,'Arduino Uno R3',1,1490.00,25,'Классическая плата для обучения и прототипов.',
  '{"mcu":"ATmega328P","freq_mhz":16,"memory":"32 КБ Flash / 2 КБ SRAM","gpio":14,"interfaces":"UART, SPI, I2C","voltage":"5 В","size_mm":"68.6×53.4"}'),
 (2,'Arduino Nano',1,690.00,40,'Компактная плата для макетных плат.',
  '{"mcu":"ATmega328P","freq_mhz":16,"memory":"32 КБ Flash / 2 КБ SRAM","gpio":14,"interfaces":"UART, SPI, I2C","voltage":"5 В","size_mm":"45×18"}'),
 (3,'Arduino Mega 2560',1,2490.00,40,'Много портов для больших проектов.',
  '{"mcu":"ATmega2560","freq_mhz":16,"memory":"256 КБ Flash / 8 КБ SRAM","gpio":54,"interfaces":"4×UART, SPI, I2C","voltage":"5 В","size_mm":"101.5×53.3"}'),
 (4,'ESP32 DevKit V1',2,690.00,60,'Wi-Fi + Bluetooth, двухъядерный контроллер.',
  '{"mcu":"ESP32-WROOM-32","freq_mhz":240,"memory":"4 МБ Flash / 520 КБ SRAM","gpio":25,"interfaces":"UART, SPI, I2C, I2S, CAN, Wi-Fi, BLE","voltage":"3.3 В","size_mm":"51×28"}'),
 (5,'ESP32-C3 SuperMini',2,590.00,35,'Крошечная плата на RISC-V с Wi-Fi и BLE.',
  '{"mcu":"ESP32-C3","freq_mhz":160,"memory":"4 МБ Flash / 400 КБ SRAM","gpio":11,"interfaces":"UART, SPI, I2C, USB, Wi-Fi, BLE","voltage":"3.3 В","size_mm":"22.5×18"}'),
 (6,'ESP8266 NodeMCU v3',2,520.00,0,'Бюджетная Wi-Fi плата (нет в наличии).',
  '{"mcu":"ESP8266EX","freq_mhz":80,"memory":"4 МБ Flash / 80 КБ SRAM","gpio":11,"interfaces":"UART, SPI, I2C, Wi-Fi","voltage":"3.3 В","size_mm":"58×31"}'),
 (7,'Raspberry Pi Pico',3,450.00,70,'Плата на RP2040 с PIO.',
  '{"mcu":"RP2040","freq_mhz":133,"memory":"2 МБ Flash / 264 КБ SRAM","gpio":26,"interfaces":"UART, SPI, I2C, PIO, USB","voltage":"3.3 В","size_mm":"51×21"}'),
 (8,'Raspberry Pi Pico W',3,790.00,45,'Pico со встроенным Wi-Fi.',
  '{"mcu":"RP2040","freq_mhz":133,"memory":"2 МБ Flash / 264 КБ SRAM","gpio":26,"interfaces":"UART, SPI, I2C, PIO, USB, Wi-Fi","voltage":"3.3 В","size_mm":"51×21"}'),
 (9,'STM32 Blue Pill',4,420.00,50,'Cortex-M3 на STM32F103C8T6.',
  '{"mcu":"STM32F103C8T6","freq_mhz":72,"memory":"64 КБ Flash / 20 КБ SRAM","gpio":37,"interfaces":"UART, SPI, I2C, CAN, USB","voltage":"3.3 В","size_mm":"53×22"}'),
 (10,'STM32 Black Pill F411CE',4,890.00,22,'Cortex-M4F с FPU, 100 МГц.',
  '{"mcu":"STM32F411CEU6","freq_mhz":100,"memory":"512 КБ Flash / 128 КБ SRAM","gpio":35,"interfaces":"UART, SPI, I2C, USB OTG","voltage":"3.3 В","size_mm":"53×21"}'),
 (11,'NE555 (DIP-8)',5,35.00,500,'Классический таймер.',
  '{"type":"Таймер","voltage":"4.5–16 В","package":"DIP-8"}'),
 (12,'L293D (DIP-16)',5,140.00,120,'Драйвер двигателей, 2 канала, 0.6 А.',
  '{"type":"Драйвер H-моста","voltage":"4.5–36 В","package":"DIP-16"}'),
 (13,'DHT22 (AM2302)',6,390.00,80,'Датчик температуры и влажности.',
  '{"type":"Температура/влажность","voltage":"3.3–5 В","interfaces":"1-Wire-подобный"}'),
 (14,'BME280 модуль',6,450.00,55,'Температура, влажность, давление.',
  '{"type":"Окружающая среда","voltage":"1.8–3.6 В","interfaces":"I2C, SPI"}'),
 (15,'HC-SR04',6,150.00,200,'Ультразвуковой дальномер 2–400 см.',
  '{"type":"Расстояние","voltage":"5 В","interfaces":"Trig/Echo"}'),
 (16,'Реле 5 В, 1 канал',7,180.00,90,'Модуль реле с оптроном.',
  '{"type":"Реле","voltage":"5 В","interfaces":"GPIO"}');

-- Хотспоты: Arduino Uno R3 (1), ESP32 DevKit V1 (4), Raspberry Pi Pico (7)
INSERT INTO board_components
 (product_id,name,role,power,voltage,purpose,typical_use,x,y,z) VALUES
 (1,'ATmega328P','Микроконтроллер','≈ 15–20 мА на 16 МГц','5 В',
  'Выполняет прошивку, управляет портами и периферией.','Логика проекта, чтение датчиков, управление реле.',0.8,0.5,0.4),
 (1,'USB-B разъём','Интерфейс питания и программирования','до 500 мА от USB','5 В',
  'Подача питания и загрузка скетчей с компьютера.','Прошивка и отладка по Serial.',-3.0,0.9,-1.2),
 (1,'DC-разъём','Внешнее питание','до 1 А (по регулятору)','7–12 В',
  'Питание платы от адаптера или батареи.','Автономная работа без ПК.',-3.0,0.9,1.7),
 (1,'Кварц 16 МГц','Тактовый генератор','единицы мА','—',
  'Задаёт стабильную тактовую частоту МК.','Точные тайминги, UART.',-0.3,0.3,0.2),
 (1,'Кнопка Reset','Сброс','—','—',
  'Перезапускает микроконтроллер.','Перезапуск скетча.',-2.2,0.4,-0.4),
 (1,'Гребёнка цифровых выводов','Выводы D0–D13','до 20 мА на пин (макс. 40)','5 В',
  'Подключение цифровых датчиков и исполнителей.','Светодиоды, кнопки, реле.',0.5,0.7,-2.4),
 (4,'ESP32-WROOM-32','Модуль SoC с Wi-Fi/BLE','80–240 мА, пики до 500 мА при передаче','3.3 В',
  'Двухъядерный процессор, радиомодуль и флеш-память в одном экранированном корпусе.','IoT, веб-серверы, BLE-маячки.',0.6,0.5,0.0),
 (4,'CP2102','USB-UART мост','≈ 10 мА','3.3 В',
  'Преобразует USB в UART для прошивки и консоли.','Загрузка прошивки, лог в терминал.',-2.0,0.3,0.0),
 (4,'AMS1117-3.3','Стабилизатор напряжения','до 800 мА','5 В → 3.3 В',
  'Формирует 3.3 В для модуля из USB-питания.','Питание ESP32 и периферии.',-1.6,0.4,1.0),
 (4,'Micro-USB','Разъём','до 500 мА','5 В',
  'Питание и программирование.','Подключение к ПК.',-2.5,0.7,0.0),
 (4,'Кнопки EN / BOOT','Сброс и режим загрузки','—','—',
  'EN — перезапуск, BOOT — вход в режим прошивки.','Ручная прошивка.',-2.3,0.4,-1.0),
 (4,'Антенна','Печатная антенна Wi-Fi/BLE','—','—',
  'Излучает и принимает радиосигнал; зону под ней оставляют свободной от металла.','Связь по Wi-Fi и Bluetooth.',2.3,0.3,0.0),
 (7,'RP2040','Двухъядерный Cortex-M0+','≈ 25 мА на 133 МГц','1.1 В ядро / 3.3 В IO',
  'Выполняет код, имеет 8 блоков PIO для своих протоколов.','Лёгкие устройства, свои интерфейсы через PIO.',0.2,0.3,0.0),
 (7,'Флеш W25Q16','QSPI-память 2 МБ','≈ 10 мА','3.3 В',
  'Хранит прошивку, код исполняется напрямую (XIP).','Хранение программы и данных.',1.5,0.2,0.4),
 (7,'Micro-USB','Разъём','до 500 мА','5 В',
  'Питание и программирование через USB-накопитель.','Загрузка .uf2.',-2.4,0.6,0.0),
 (7,'Кнопка BOOTSEL','Режим загрузки','—','—',
  'Удержание при подключении включает режим флешки.','Прошивка без отладчика.',-1.6,0.3,0.7),
 (7,'Светодиод LED (GP25)','Индикатор','≈ 5 мА','3.3 В',
  'Встроенный светодиод на GP25.','Тест «Hello, world».',-0.6,0.2,-0.8);

CREATE TABLE users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  login VARCHAR(40) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE orders
  ADD user_id INT UNSIGNED NULL,
  ADD FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  MODIFY status ENUM('new','paid_demo','processing','shipped','done','cancelled','assembled') NOT NULL DEFAULT 'new';
