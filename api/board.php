<?php
declare(strict_types=1);
require_once __DIR__ . '/_bootstrap.php';

require_method('GET');

$pid = filter_var($_GET['product_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
if ($pid === false) {
    json_response(400, ['error' => 'bad_request', 'message' => 'Нужен числовой product_id']);
}

try {
    $pdo = db();
    $st = $pdo->prepare('SELECT id, name, model_3d FROM products WHERE id = ?');
    $st->execute([$pid]);
    $product = $st->fetch();
    if (!$product) {
        json_response(404, ['error' => 'not_found', 'message' => 'Товар не найден']);
    }

    $st = $pdo->prepare(
        'SELECT id, name, role, power, voltage, purpose, typical_use, x, y, z
         FROM board_components WHERE product_id = ? ORDER BY id'
    );
    $st->execute([$pid]);
    $components = array_map(fn(array $r) => [
        'id'          => (int)$r['id'],
        'name'        => $r['name'],
        'role'        => $r['role'],
        'power'       => $r['power'],
        'voltage'     => $r['voltage'],
        'purpose'     => $r['purpose'],
        'typical_use' => $r['typical_use'],
        'position'    => ['x' => (float)$r['x'], 'y' => (float)$r['y'], 'z' => (float)$r['z']],
    ], $st->fetchAll());

    // Пустой список — не ошибка: фронтенд покажет плату без хотспотов
    json_response(200, [
        'product_id' => (int)$product['id'],
        'name'       => $product['name'],
        'model_3d'   => $product['model_3d'],
        'components' => $components,
    ]);
} catch (PDOException $e) {
    error_log('[ec-shop] board: ' . $e->getMessage());
    json_response(500, ['error' => 'db_error', 'message' => 'Не удалось загрузить данные платы']);
}