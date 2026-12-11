<?php
declare(strict_types=1);

require_once __DIR__ . '/../config.php';

// Единая точка отправки JSON-ответа.
function json_response(int $code, array $data): never
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    exit;
}

// Одно соединение на запрос. Эмуляцию prepared statements отключаем:
// запросы реально подготавливаются на стороне MySQL.
function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $dsn = sprintf('mysql:host=%s;dbname=%s;charset=%s', DB_HOST, DB_NAME, DB_CHARSET);
        $pdo = new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
    }
    return $pdo;
}

function require_method(string $method): void
{
    if ($_SERVER['REQUEST_METHOD'] !== $method) {
        header('Allow: ' . $method);
        json_response(405, ['error' => 'method_not_allowed', 'message' => "Нужен метод $method"]);
    }
}

// Любое необработанное исключение — JSON 500 без утечки деталей наружу.
set_exception_handler(function (Throwable $e): void {
    error_log('[ec-shop] ' . $e::class . ': ' . $e->getMessage());
    json_response(500, ['error' => 'server_error', 'message' => 'Внутренняя ошибка сервера']);
});