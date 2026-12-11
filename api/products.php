<?php
declare(strict_types=1);
require_once __DIR__ . '/_bootstrap.php';

require_method('GET');

$where  = [];
$params = [];

// category — числовой id категории
if (isset($_GET['category']) && $_GET['category'] !== '') {
    $cat = filter_var($_GET['category'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if ($cat === false) {
        json_response(400, ['error' => 'bad_request', 'message' => 'category должен быть положительным числом']);
    }
    $where[] = 'p.category_id = ?';
    $params[] = $cat;
}

foreach (['min_price' => '>=', 'max_price' => '<='] as $key => $op) {
    if (isset($_GET[$key]) && $_GET[$key] !== '') {
        if (!is_numeric($_GET[$key]) || (float)$_GET[$key] < 0) {
            json_response(400, ['error' => 'bad_request', 'message' => "$key должен быть числом ≥ 0"]);
        }
        $where[] = "p.price $op ?";
        $params[] = (float)$_GET[$key];
    }
}

if (!empty($_GET['in_stock']) && $_GET['in_stock'] !== '0') {
    $where[] = 'p.stock > 0';
}

if (isset($_GET['search']) && trim((string)$_GET['search']) !== '') {
    $q = mb_substr(trim((string)$_GET['search']), 0, 100);
    // Экранируем служебные символы LIKE, чтобы «%» и «_» искались буквально
    $like = '%' . addcslashes($q, '\\%_') . '%';
    $where[] = '(p.name LIKE ? OR p.short_desc LIKE ?)';
    array_push($params, $like, $like);
}

$sql = 'SELECT p.id, p.name, p.category_id, c.name AS category_name, p.price, p.currency,
               p.stock, p.short_desc, p.specs, p.model_3d
        FROM products p
        JOIN categories c ON c.id = p.category_id'
     . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
     . ' ORDER BY p.id';

try {
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    $items = [];
    foreach ($stmt as $row) {
        $items[] = [
            'id'            => (int)$row['id'],
            'name'          => $row['name'],
            'category_id'   => (int)$row['category_id'],
            'category_name' => $row['category_name'],
            'price'         => (float)$row['price'],
            'currency'      => $row['currency'],
            'stock'         => (int)$row['stock'],
            'short_desc'    => $row['short_desc'],
            'specs'         => $row['specs'] !== null ? json_decode($row['specs'], true) : null,
            'model_3d'      => $row['model_3d'],
        ];
    }
    $cats = db()->query('SELECT id, name, slug FROM categories ORDER BY id')->fetchAll();
    json_response(200, ['items' => $items, 'count' => count($items), 'categories' => $cats]);
} catch (PDOException $e) {
    error_log('[ec-shop] products: ' . $e->getMessage());
    json_response(500, ['error' => 'db_error', 'message' => 'Не удалось загрузить каталог']);
}