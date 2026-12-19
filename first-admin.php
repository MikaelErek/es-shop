<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require_once __DIR__.'/api/_bootstrap.php';

$login = trim($argv[1] ?? '');
if ($login === '') {
    fwrite(STDERR, "Использование: php first-admin.php ЛОГИН\n");
    exit(1);
}
$pdo = db();
try {
    $pdo->beginTransaction();
    $users = $pdo->query('SELECT id,login,is_admin FROM users ORDER BY id FOR UPDATE');
    $target = null;
    foreach ($users as $account) {
        if ($account['is_admin']) throw new RuntimeException('Администратор уже есть. Используйте раздел «Пользователи».');
        if ($account['login'] === $login) $target = $account['id'];
    }
    if (!$target) throw new RuntimeException('Логин не найден. Сначала зарегистрируйтесь на сайте.');
    $pdo->prepare('UPDATE users SET is_admin=1 WHERE id=?')->execute([$target]);
    $pdo->prepare('INSERT INTO admin_log(actor,event,details) VALUES(?,?,?)')
        ->execute(['CLI','Первый администратор',$login]);
    $pdo->commit();
    echo "Права назначены. Откройте кабинет заново.\n";
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    fwrite(STDERR, ($e instanceof PDOException ? 'Ошибка базы. Проверьте установку admin.sql.' : $e->getMessage())."\n");
    exit(1);
}
