<?php
declare(strict_types=1);
require_once __DIR__ . '/_session.php';

require_method('POST');

// Исключение для бизнес-ошибок внутри транзакции (откат + нужный HTTP-код)
final class OrderException extends RuntimeException
{
    public function __construct(public int $httpCode, public string $errCode, string $msg, public array $extra = [])
    {
        parent::__construct($msg);
    }
}

// ---- 1. Чтение и разбор тела запроса ----
$raw = file_get_contents('php://input');
if ($raw === false || $raw === '' || strlen($raw) > 65536) {
    json_response(400, ['error' => 'bad_request', 'message' => 'Пустое или слишком большое тело запроса']);
}
try {
    $in = json_decode($raw, true, 8, JSON_THROW_ON_ERROR);
} catch (JsonException) {
    json_response(400, ['error' => 'bad_json', 'message' => 'Некорректный JSON']);
}
if (!is_array($in)) {
    json_response(400, ['error' => 'bad_json', 'message' => 'Ожидается JSON-объект']);
}

// ---- 2. Валидация на сервере ----
$errors = [];
$preview = ($_GET['preview'] ?? '') === '1';
if (!$preview) {
    if (!$user) json_response(401, ['message'=>'Войдите в аккаунт для оформления заказа']);
    $str = fn(string $k, int $min, int $max): string => trim((string)($in[$k] ?? ''));

    $name    = $str('customer_name', 2, 100);
    $phone   = $str('phone', 10, 20);
    $email   = $str('email', 5, 150);
    $city    = $str('city', 2, 100);
    $address = $str('address', 5, 255);
    $zip     = $str('zip', 5, 10);
    $delivery = (string)($in['delivery_method'] ?? '');
    $payment  = (string)($in['payment_method'] ?? '');

    if (mb_strlen($name) < 2 || mb_strlen($name) > 100)       $errors['customer_name'] = 'Укажите имя (2–100 символов)';
    // Телефон: допускаем +, пробелы, скобки, дефисы; цифр 10–15
    $digits = preg_replace('/\D/', '', $phone);
    if (!preg_match('/^\+?[0-9\s\-()]{10,20}$/', $phone) || strlen($digits) < 10 || strlen($digits) > 15) {
        $errors['phone'] = 'Некорректный телефон';
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 150) $errors['email'] = 'Некорректный email';
    if (mb_strlen($city) < 2 || mb_strlen($city) > 100)       $errors['city'] = 'Укажите город';
    if ($delivery === 'pickup') {
        $address = $zip = '';
    } else {
        if (mb_strlen($address) < 5 || mb_strlen($address) > 255) $errors['address'] = 'Укажите адрес (от 5 символов)';
        if (!preg_match('/^\d{5,6}$/', $zip))                     $errors['zip'] = 'Индекс — 5 или 6 цифр';
    }
    if (!array_key_exists($delivery, DELIVERY_METHODS))       $errors['delivery_method'] = 'Неизвестный способ доставки';
    if (!in_array($payment, PAYMENT_METHODS, true))           $errors['payment_method'] = 'Неизвестный способ оплаты';
}

// Позиции: цену из браузера игнорируем, берём только product_id и qty
$qtyById = [];
$items = $in['items'] ?? null;
if (!is_array($items) || count($items) === 0 || count($items) > MAX_ITEMS_PER_ORDER) {
    $errors['items'] = 'Корзина пуста или слишком большая';
} else {
    foreach ($items as $i => $it) {
        $pid = is_array($it) ? filter_var($it['product_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) : false;
        $qty = is_array($it) ? filter_var($it['qty'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => MAX_QTY_PER_ITEM]]) : false;
        if ($pid === false || $qty === false) {
            $errors["items.$i"] = 'Некорректные product_id или qty (1–' . MAX_QTY_PER_ITEM . ')';
            continue;
        }
        // Одинаковые товары объединяем
        $qtyById[$pid] = ($qtyById[$pid] ?? 0) + $qty;
        if ($qtyById[$pid] > MAX_QTY_PER_ITEM) {
            $errors["items.$i"] = 'Слишком большое количество';
        }
    }
}

if ($errors) {
    json_response(422, ['error' => 'validation_failed', 'message' => 'Проверьте поля формы', 'fields' => $errors]);
}

// ---- 3. Транзакция: блокировка товаров, пересчёт суммы, запись заказа ----
$pdo = db();
try {
    $pdo->beginTransaction();

    $ids = array_keys($qtyById);
    sort($ids); // единый порядок блокировок снижает риск deadlock
    $ph = implode(',', array_fill(0, count($ids), '?'));
    $st = $pdo->prepare("SELECT id, name, price, currency, stock FROM products WHERE id IN ($ph) ORDER BY id FOR UPDATE");
    $st->execute($ids);
    $products = [];
    foreach ($st as $row) {
        $products[(int)$row['id']] = $row;
    }

    $missing = array_values(array_diff($ids, array_keys($products)));
    if ($missing) {
        throw new OrderException(422, 'product_not_found', 'Некоторые товары не найдены', ['product_ids' => $missing]);
    }

    // Сумма считается в копейках (целые числа), чтобы не копить ошибки float
    $totalCents = 0;
    $currency = null;
    $lines = [];
    foreach ($qtyById as $pid => $qty) {
        $p = $products[$pid];
        if ($currency !== null && $currency !== $p['currency']) {
            throw new OrderException(422, 'mixed_currency', 'Товары в разных валютах нельзя заказать вместе');
        }
        $currency = $p['currency'];
        if ((int)$p['stock'] < $qty) {
            throw new OrderException(409, 'out_of_stock', "Недостаточно на складе: {$p['name']}",
                ['product_id' => $pid, 'available' => (int)$p['stock']]);
        }
        $priceCents = (int)round(((float)$p['price']) * 100);
        $totalCents += $priceCents * $qty;
        $lines[] = [$pid, $qty, $p['price']];
    }
    $code = $in['promo_code'] ?? '';
    if (!is_string($code) || mb_strlen($code) > 40) {
        throw new OrderException(422, 'invalid_promo', 'Некорректный промокод');
    }
    $code = trim($code);
    $discount = 0;
    if ($preview || $code !== '') {
        $query = $pdo->prepare('SELECT code, min_qty, discount_percent FROM promo_codes WHERE code = ? AND active = 1 LOCK IN SHARE MODE');
        $query->execute([$code]);
        $promo = $query->fetch();
        if (!$promo || $code === '' || $promo['discount_percent'] < 1 || $promo['discount_percent'] > 100) {
            throw new OrderException(422, 'invalid_promo', 'Промокод не найден или отключён');
        }
        $code = $promo['code'];
        $min = (int)$promo['min_qty'];
        $percent = (int)$promo['discount_percent'];
        if ($preview) {
            $pdo->rollBack();
            json_response(200, ['code' => $code, 'min_qty' => $min, 'percent' => $percent]);
        }
        if (array_sum($qtyById) < $min) {
            throw new OrderException(422, 'invalid_promo', "Промокод действует от $min шт.");
        }
        $discount = intdiv($totalCents * $percent + 50, 100);
        if (isset($in['expected_discount']) && $in['expected_discount'] !== $discount) {
            throw new OrderException(409, 'promo_changed', 'Скидка изменилась. Примените промокод заново.');
        }
    }
    if (($in['expected_subtotal'] ?? null) !== $totalCents) {
        throw new OrderException(409, 'price_changed', 'Стоимость изменилась. Проверьте корзину.');
    }
    $totalCents -= $discount;
    $totalCents += DELIVERY_METHODS[$delivery] * 100;
    $total = number_format($totalCents / 100, 2, '.', '');

    // Временный номер, настоящий присвоим после получения id
    $tmp = 'TMP-' . bin2hex(random_bytes(8));
    $ins = $pdo->prepare(
        'INSERT INTO orders (public_number, customer_name, phone, email, city, address, zip,
                             delivery_method, payment_method, total, status, user_id, promo_code, discount_amount)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
    );
    $ins->execute([$tmp, $name, $phone, $email, $city, $address, $zip, $delivery, $payment, $total,
                   $payment === 'demo_card' ? 'paid_demo' : 'new', $user['id'],
                   $code === '' ? null : $code, $discount / 100]);
    $orderId = (int)$pdo->lastInsertId();

    $publicNumber = sprintf('EC-%s-%06d', date('Y'), $orderId);
    $pdo->prepare('UPDATE orders SET public_number = ? WHERE id = ?')->execute([$publicNumber, $orderId]);

    $insItem = $pdo->prepare('INSERT INTO order_items (order_id, product_id, qty, price_at_order) VALUES (?,?,?,?)');
    $updStock = $pdo->prepare('UPDATE products SET stock = stock - ? WHERE id = ?');
    foreach ($lines as [$pid, $qty, $price]) {
        $insItem->execute([$orderId, $pid, $qty, $price]);
        $updStock->execute([$qty, $pid]);
    }

    $pdo->commit();

    json_response(201, [
        'public_number'  => $publicNumber,
        'total'          => (float)$total,
        'currency'       => $currency,
        'delivery_cost'  => DELIVERY_METHODS[$delivery],
        'demo_payment'   => true,
    ]);
} catch (OrderException $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_response($e->httpCode, ['error' => $e->errCode, 'message' => $e->getMessage()] + $e->extra);
} catch (PDOException $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('[ec-shop] order: ' . $e->getMessage());
    json_response(500, ['error' => 'db_error', 'message' => 'Не удалось создать заказ, попробуйте позже']);
}