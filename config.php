<?php
declare(strict_types=1);

// Параметры подключения. В проде значения берутся из переменных окружения,
// чтобы не хранить пароли в репозитории.
define('DB_HOST', getenv('EC_DB_HOST') ?: '127.0.0.1');
define('DB_NAME', getenv('EC_DB_NAME') ?: 'ec_shop');
define('DB_USER', getenv('EC_DB_USER') ?: 'root');
define('DB_PASS', getenv('EC_DB_PASS') ?: '');
define('DB_CHARSET', 'utf8mb4');

// Допустимые способы доставки (стоимость в рублях) и оплаты.
// Сервер сам считает итог по этим константам, браузеру не доверяем.
const DELIVERY_METHODS = ['pickup' => 0, 'courier' => 350, 'post' => 250];
const PAYMENT_METHODS  = ['demo_card', 'cash', 'invoice'];

const MAX_QTY_PER_ITEM = 99;
const MAX_ITEMS_PER_ORDER = 50;