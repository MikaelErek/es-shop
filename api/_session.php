<?php
require_once __DIR__ . '/_bootstrap.php';

session_start([
    'use_strict_mode' => 1, 'cookie_httponly' => true, 'cookie_samesite' => 'Lax',
    'cookie_secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
]);
if ($_SERVER['REQUEST_METHOD'] === 'POST' &&
    strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') {
    json_response(415, ['message'=>'Требуется JSON']);
}

function queryShop(string $sql, array $args = []): PDOStatement {
    $stmt = db()->prepare($sql);
    $stmt->execute($args);
    return $stmt;
}

$user = isset($_SESSION['uid']) ? queryShop('SELECT id,login,is_admin FROM users WHERE id=?',
    [$_SESSION['uid']])->fetch() : null;
if ($user) $user['is_admin'] = (bool)$user['is_admin'];
